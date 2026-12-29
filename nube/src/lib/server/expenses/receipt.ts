import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { desc, inArray, sql } from 'drizzle-orm';
import type { ExpenseDraft } from 'comun/expenses.ts';
import { expense } from '#lib/server/db/schema.ts';
import { openRouterKey } from '#lib/server/family-settings.ts';
import type { Kitchen } from '#lib/server/fridge.ts';
import { completeJson, VISION_MODEL } from '#lib/server/openrouter.ts';
import { today } from '#lib/server/fridge.ts';
import { removeFile } from '#lib/server/storage.ts';
import { keepDocument, MAX_DOCUMENT_BYTES } from './income.ts';
import { BILL_PROMPT, BILL_SCHEMA, billDraftFromAnswer, redact } from './bill-parse.ts';
import {
	currencyOf,
	draftFromAnswer,
	draftsFromAnswer,
	RECEIPT_SCHEMA,
	receiptPrompt,
	RECEIPTS_SCHEMA
} from './receipt-parse.ts';
import { eurosPerUnit, inEuros } from './fx.ts';
import { INCOME_PROMPT, INCOME_SCHEMA, incomeDraftFromAnswer } from './income-parse.ts';
import { OFFER_PROMPT, OFFER_SCHEMA } from '#lib/server/energy/offer-parse.ts';

const run = promisify(execFile);

/**
 * A receipt's photo read by a vision model (jellycartoon's #194), and a bill's PDF by its text
 * (#232), with the family's OpenRouter key (#253; no Ollama in the cloud). Nothing is kept on
 * reading: the page keeps the file and sends it again with the expense, as Ingresos does.
 */

/** In the family's storage. */
export const AREA = 'gastos';

/** At most, in the prompt: the most used, so it does not grow with every shop ever. */
const KNOWN_STORES = 50;

/**
 * The shops the family has bought at, most used first: from receipts and written by hand, not the
 * fixed ones' or voice's names («Alquiler», «Cena»).
 */
async function knownStores(k: Kitchen) {
	const rows = await k.run((tx) =>
		tx
			.select({ store: expense.store })
			.from(expense)
			.where(inArray(expense.source, ['ticket', 'mano']))
			.groupBy(expense.store)
			.orderBy(desc(sql`count(*)`), expense.store)
			.limit(KNOWN_STORES)
	);
	return rows.map((r) => r.store);
}

export async function readReceipt(k: Kitchen, image: Buffer): Promise<ExpenseDraft> {
	const prompt = receiptPrompt(await knownStores(k).catch(() => []));
	const answer = await read(k, {
		prompt,
		schema: RECEIPT_SCHEMA,
		image: image.toString('base64'),
		...TICKET
	});
	const draft = draftFromAnswer(answer, today());
	// In another currency: in euros, with that day's rate.
	const currency = currencyOf(answer);
	const rate = currency === 'EUR' ? null : await eurosPerUnit(currency, draft.date);
	return { ...inEuros(draft, currency, rate), readBy: 'openrouter', bill: null };
}

/** The receipts of a photo that may have several: each one's, in the order they are seen. */
export async function readReceipts(k: Kitchen, image: Buffer): Promise<ExpenseDraft[]> {
	const answer = await read(k, {
		prompt: receiptPrompt(await knownStores(k).catch(() => []), true),
		schema: RECEIPTS_SCHEMA,
		image: image.toString('base64'),
		...TICKET,
		// Several at once, with all their lines: with one's limit, the answer was cut short.
		maxTokens: 12_000
	});
	return Promise.all(
		draftsFromAnswer(answer, today()).map(async ({ draft, currency }) => {
			const rate = currency === 'EUR' ? null : await eurosPerUnit(currency, draft.date);
			return { ...inEuros(draft, currency, rate), readBy: 'openrouter' as const, bill: null };
		})
	);
}

/**
 * A bill (#232), as a PDF or a photo. A PDF is read by its text, as the power companies make
 * them: exact, without a vision model, and without what identifies the house (`redact`). Only
 * one without text (scanned) goes as its first page's image.
 */
export async function readBill(k: Kitchen, file: Buffer, isPdf: boolean): Promise<ExpenseDraft> {
	let text = '';
	let image: Buffer | null = isPdf ? null : file;
	if (isPdf)
		await withPdf(file, async (pdf) => {
			text = await pdfText(pdf);
			if (text.length < MIN_PDF_TEXT) {
				image = await pdfImage(pdf);
				text = '';
			}
		});
	const answer = await read(k, {
		prompt: text
			? `${BILL_PROMPT}\n\nEl texto de la factura:\n\n${redact(text)}`
			: `${BILL_PROMPT} Está en la imagen.`,
		schema: BILL_SCHEMA,
		image: (image as Buffer | null)?.toString('base64') ?? null,
		...BILL
	});
	const { bill, income, ...draft } = billDraftFromAnswer(answer, today());
	// In another currency (a service paid in dollars): in euros, with that day's rate.
	const currency = currencyOf(answer);
	const rate = currency === 'EUR' ? null : await eurosPerUnit(currency, draft.date);
	return { ...inEuros(draft, currency, rate), bill, income, readBy: 'openrouter' };
}

/** Less than this in a PDF: scanned, with no text to read. */
const MIN_PDF_TEXT = 100;

/** The PDF in a folder of its own for a moment: poppler's tools read files. */
async function withPdf(file: Buffer, work: (pdf: string) => Promise<void>) {
	const dir = await mkdtemp(path.join(tmpdir(), 'factura-'));
	try {
		const pdf = path.join(dir, 'factura.pdf');
		await writeFile(pdf, file);
		await work(pdf);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
}

/** A PDF's text, with its columns where they are (poppler's pdftotext); none, empty. */
async function pdfText(file: string) {
	try {
		const { stdout } = await run('pdftotext', ['-layout', '-l', '4', file, '-'], {
			timeout: 30_000,
			maxBuffer: 4 * 1024 * 1024
		});
		return stdout.trim();
	} catch (err) {
		console.warn('[gastos] No se pudo sacar el texto del PDF', err);
		return '';
	}
}

/** A PDF's first page as a JPEG, to read it as a photo (poppler's pdftoppm). */
async function pdfImage(file: string) {
	const { stdout } = await run(
		'pdftoppm',
		['-jpeg', '-r', '150', '-f', '1', '-l', '1', '-singlefile', file],
		{ timeout: 30_000, maxBuffer: 16 * 1024 * 1024, encoding: 'buffer' }
	);
	return stdout;
}

const TICKET = {
	label: 'Leer un ticket',
	system: 'Lees tickets de compra y devuelves lo que pone, sin inventar.',
	name: 'ticket'
};

const INCOME = {
	label: 'Leer la factura de un ingreso',
	system: 'Lees facturas y justificantes de cobros y devuelves lo que pone, sin inventar.',
	name: 'ingreso'
};

/**
 * An income's invoice (#384), as a PDF or a picture, read as the supplies' bills: a PDF by its
 * text, without what identifies the family (`redact`); a scanned one, or a picture, by the vision
 * model. Nothing is kept: the page sends the file again with the income.
 */
export async function readIncomeInvoice(k: Kitchen, file: Buffer, mime: string) {
	const answer = await readDocument(k, file, mime, INCOME_PROMPT, INCOME_SCHEMA, INCOME);
	return incomeDraftFromAnswer(answer, today());
}

const OFFER = {
	label: 'Leer una oferta de luz',
	system: 'Lees ofertas de luz y devuelves sus precios como vienen, sin inventar.',
	name: 'oferta'
};

/** A light offer (Energía → Simulación), read as an income's invoice: what it says, unchecked. */
export function readTariffOffer(k: Kitchen, file: Buffer, mime: string) {
	return readDocument(k, file, mime, OFFER_PROMPT, OFFER_SCHEMA, OFFER);
}

/** A light offer's web page, as the computer's bookmark took its text («📥 A Seilide»). */
export function readTariffOfferText(k: Kitchen, text: string) {
	return read(k, {
		prompt: `${OFFER_PROMPT}\n\nEl texto de la página de la oferta:\n\n${text}`,
		schema: OFFER_SCHEMA,
		image: null,
		...OFFER
	});
}

/** A PDF by its text, without what identifies the family; a scanned one or a picture, as an image. */
async function readDocument(
	k: Kitchen,
	file: Buffer,
	mime: string,
	prompt: string,
	schema: Record<string, unknown>,
	meta: { label: string; system: string; name: string }
) {
	let text = '';
	let image: Buffer | null = mime === 'application/pdf' ? null : file;
	let imageMime = mime;
	if (mime === 'application/pdf')
		await withPdf(file, async (pdf) => {
			text = await pdfText(pdf);
			if (text.length < MIN_PDF_TEXT) {
				image = await pdfImage(pdf);
				imageMime = 'image/jpeg';
				text = '';
			}
		});
	return read(k, {
		prompt: text
			? `${prompt}\n\nEl texto del documento:\n\n${redact(text)}`
			: `${prompt} Está en la imagen.`,
		schema,
		image: (image as Buffer | null)?.toString('base64') ?? null,
		mime: imageMime,
		...meta
	});
}

const BILL = {
	label: 'Leer una factura',
	system: 'Lees facturas de suministros de casa y devuelves lo que pone, sin inventar.',
	name: 'factura'
};

interface Reading {
	system: string;
	prompt: string;
	schema: Record<string, unknown>;
	/** The photo, in base64; without it, the prompt is all. */
	image: string | null;
	/** Its type: a JPEG unless said. */
	mime?: string;
	name: string;
	/** For the spending's line. */
	label: string;
	/** Of the answer: 8192 unless said. */
	maxTokens?: number;
}

/** A photo, by the vision model; a bill's text alone, by the usual one. */
async function read(k: Kitchen, reading: Reading) {
	const apiKey = await openRouterKey(k);
	if (!apiKey)
		throw new Error(
			'Para leer tickets y facturas hace falta la clave de OpenRouter (Ajustes → Conexiones → IA)'
		);
	return completeJson<unknown>({
		apiKey,
		label: reading.label,
		system: reading.system,
		prompt: reading.image
			? [
					{ type: 'text', text: reading.prompt },
					{
						type: 'image_url',
						image_url: { url: `data:${reading.mime ?? 'image/jpeg'};base64,${reading.image}` }
					}
				]
			: reading.prompt,
		name: reading.name,
		schema: reading.schema,
		model: reading.image ? VISION_MODEL : undefined,
		timeoutMs: 120_000,
		maxTokens: reading.maxTokens ?? 8_192
	});
}

/** The receipt or bill sent with an expense, if any; or why not. */
export async function receiptFrom(form: FormData) {
	const file = form.get('fichero');
	if (!(file instanceof File) || !file.size) return { file: null };
	if (file.size > MAX_DOCUMENT_BYTES) return { problem: 'El archivo pasa de 10 MB' };
	return { file: new Uint8Array(await file.arrayBuffer()) };
}

/** A receipt or bill kept: its name. Throws if it is not a PDF or a picture. */
export const keepReceipt = (k: Kitchen, file: Uint8Array) => keepDocument(k, file, AREA);

export async function removeReceipt(k: Kitchen, file: string | null) {
	if (file) await removeFile(k.familyId, AREA, path.basename(file)).catch(() => {});
}
