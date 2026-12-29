<script lang="ts">
	import GuideLink from '#lib/components/GuideLink.svelte';
	import { onDestroy, onMount, tick, untrack } from 'svelte';
	import { applyAction, deserialize, enhance, type SubmitFunction } from '$app/forms';
	import { refreshAll } from '$app/navigation';
	import { afterNavigate, beforeNavigate, goto, replaceState } from '$app/navigation';
	import { page } from '$app/state';
	import { aiReady } from '#lib/ai-state.ts';
	import { appUpdate } from '#lib/app-update.svelte.ts';
	import { openedInUrl } from '#lib/opened-in-url.ts';
	import {
		BILL_KINDS,
		BILL_UNITS,
		billDays,
		type BillDetails,
		type BillInput,
		type BillKind,
		type BillUnit
	} from 'comun/bills.ts';
	import {
		EXPENSE_CATEGORIES,
		LINE_TAGS,
		addMonths,
		byStore,
		byTag,
		euros,
		favoriteOf,
		foreignText,
		isFavorite,
		lineKey,
		linesSum,
		MONTH_NAMES,
		monthName,
		everyOf,
		EVERY,
		monthsOf,
		whenOf,
		type Every,
		NO_STORE,
		monthOf,
		ownTagOf,
		parseEuros,
		type Expense,
		type ExpenseCategory,
		type ExpenseDraft,
		type ExpenseFavorite,
		type FixedMatch,
		type ForeignAmount,
		type LineTag,
		type RecurringExpense
	} from 'comun/expenses.ts';
	import Espera from '#lib/components/Espera.svelte';
	import Juntar from './Juntar.svelte';
	import ReceiptQueue from './ReceiptQueue.svelte';
	import ChargesNotice from '#lib/components/ChargesNotice.svelte';
	import { MAX_ACCOUNT, NOTICE_DAYS } from '#lib/charges.ts';
	import ExpenseTabs from '#lib/components/ExpenseTabs.svelte';
	import { fileHash, smallerPhoto } from 'comun/receipt-photo.ts';
	import { mergeText, type MergeNotice, sameText, type LooksSame } from 'comun/page-notices.ts';
	import { filterExpenses, isFiltered, noFilter } from '#lib/expense-filter.ts';
	import { passSharedFile, takeSharedFile } from '#lib/shared-file.ts';
	import { pendingReceipt } from '#lib/pending-receipt.svelte.ts';
	import { showForm } from '#lib/show-form.ts';
	import {
		nextPending,
		pendingCount,
		withoutTaken,
		type QueuedReceipt
	} from '#lib/receipt-queue.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	/** Amounts as written in the boxes, «12,30»: turned into cents on saving. */
	const typed = (cents: number) => (cents / 100).toFixed(2).replace('.', ',');
	// The forms' actions keep the month shown (`?mes=…&/save`): with only `?/save`, the page came
	// back on this month, away from the one being corrected.
	/** A line's quantity in its box: «2», «0,85»; none, empty. */
	const quantityText = (q: number | null) =>
		q === null ? '' : q.toLocaleString('es-ES', { maximumFractionDigits: 3, useGrouping: false });
	/** A quantity as typed («2», «0,85» kg); empty or not one above 0, none (the receipt does not say). */
	function typedQuantity(text: string) {
		const value = Number(text.trim().replace(',', '.'));
		return text.trim() && Number.isFinite(value) && value > 0 && value <= 10_000 ? value : null;
	}

	interface Editing {
		id: number | null;
		/**
		 * Written by hand or said: with lines, the total is their sum, not typed. Not one read from a
		 * photo, whose printed total is right and its lines may be misread.
		 */
		fromLines: boolean;
		/** A receipt or bill read, as read: sent with the expense, as nothing is kept before. */
		receipt: Blob | null;
		readBy: ExpenseDraft['readBy'] | null;
		/** The photo, as taken: to compare with what was read. */
		photo: string | null;
		/** One of several photos that could not be read, and why: to fill in by hand. */
		unread?: string;
		/** The file's, as chosen (#440): to see it put in again. */
		fileHash?: string | null;
		/** The one it looks the same as (#440): asked before saving. */
		repeated?: LooksSame | null;
		/** The expenses it seems to gather: asked; `gathers`, said yes to. */
		merge?: MergeNotice | null;
		gathers?: boolean;
		/** The fixed one it may be the month's receipt of (#501): asked, «¿Es el recibo de…?». */
		fixed?: FixedMatch | null;
		/** The fixed one it is the month's receipt of (#501): said in the title. */
		receiptOf?: string | null;
		/** Read as money that came in (a pension's transfer): offered to take it to Ingresos. */
		income?: boolean;
		/**
		 * A favourite put in with a touch: a short card (what it is, «Guardar» with the amount), not
		 * the whole form; `askAmount`, a favourite without one, its only box. «Cambiar algo» clears it.
		 */
		quick?: { askAmount: boolean };
		date: string;
		store: string;
		category: ExpenseCategory;
		total: string;
		lines: { text: string; quantity: number | null; amount: string; tag: LineTag }[];
		/** Paid in another currency: the boxes already in euros, what the receipt said kept beside. */
		foreign: ForeignAmount | null;
		/** A bill's (#232): its supply, the consumption as written. */
		bill: {
			kind: BillKind;
			periodStart: string;
			periodEnd: string;
			consumption: string;
			unit: BillUnit;
			details: BillDetails;
		} | null;
	}

	/** A bill as the boxes have it. */
	const billBoxes = (b: BillInput | null): Editing['bill'] =>
		b && {
			...b,
			consumption: b.consumption === null ? '' : String(b.consumption).replace('.', ',')
		};

	let editing = $state<Editing | null>(null);
	/** The form, at the top of the page: brought into view when an expense down the list opens in it. */
	let editForm = $state<HTMLElement>();
	/** The short card of a favourite: brought into view when one is touched. */
	let quickCard = $state<HTMLElement>();
	/** The total on «Guardar», as it will be saved: « · 23,45 €», nothing while not valid. */
	function totalOnButton(text: string) {
		const cents = parseEuros(text);
		return cents === null ? '' : ` · ${euros(cents)}`;
	}
	let problem = $state<string | null>(null);
	/** What went wrong on one of the list (its id) or in the fixed one's form: said there. */
	let problemAt = $state<{ at: number | 'fijo'; text: string } | null>(null);
	/** Done, but not all (#501): a receipt kept without being read. Amber, neither error nor ok. */
	let notice = $state<string | null>(null);
	let reading = $state<'ticket' | 'factura' | null>(null);
	let saving = $state(false);
	/** What saving a purchase ticked off the shopping list (#451), to say so and undo it. */
	let ticked = $state<{ id: number; text: string }[]>([]);
	/** The one open in the list, with its lines: from Búsqueda, `?gasto=`. */
	let open = $state<number | null>(Number(page.url.searchParams.get('gasto')) || null);
	// Kept in the address, so Preguntar's panel beside it knows which one is open.
	$effect(() => {
		const id = open;
		untrack(() => openedInUrl('gasto', id));
	});
	/**
	 * The line of the open expense whose own tag (#459) is being chosen: `tag` as the form's select
	 * has it (an id, `nueva` or empty), `name` a new one's.
	 */
	let tagging = $state<{ i: number; tag: string; name: string } | null>(null);
	/** The category open in the month's totals, with its lines by tag. */
	let openCategory = $state<ExpenseCategory | null>(null);
	/** The month's summary by category, or by shop: Amazon apart from what it sold. */
	let summaryBy = $state<'categoria' | 'tienda'>('categoria');
	let deleting = $state<string | null>(null);
	let billInput = $state<HTMLInputElement>();

	/**
	 * The receipts of a photo with several, each to check and save: the form has one at a time. The
	 * same objects as in the form, so what is corrected in one stays on going to another, or on
	 * opening something else meanwhile. Empty with a single receipt.
	 */
	let queue = $state<QueuedReceipt<Editing>[]>([]);
	const queued = $derived(editing ? queue.findIndex((q) => q.draft === editing) : -1);
	const left = $derived(pendingCount(queue));

	/** Several photos chosen at once, read one after another while the first ones are checked. */
	const MAX_PHOTOS = 20;
	let batch = $state<{ at: number; of: number } | null>(null);
	/** Chosen beyond those: said, over the form. */
	let leftOut = $state(false);
	/** Which one is going on: thrown away meanwhile, what it reads is not wanted. */
	let batchRun = 0;
	/** Nothing in the form until the next one is read. */
	let waiting = false;
	let queueBox = $state<HTMLElement>();

	/** Nothing left to check: the queue goes, and its photos. */
	function endQueue() {
		batchRun++;
		batch = null;
		leftOut = false;
		waiting = false;
		for (const url of new Set(queue.map((q) => q.draft.photo))) if (url) URL.revokeObjectURL(url);
		queue = [];
		leaving = null;
	}

	/** One of the queue, in the form. */
	async function openQueued(i: number) {
		const entry = queue[i];
		if (!entry || entry.state === 'guardado') return;
		close();
		entry.state = 'pendiente';
		editing = entry.draft;
		await tick();
		showForm(editForm, 'end');
	}

	/** The one in the form, done with: on to the next. False, there is none left. */
	function advance(i: number, state: 'guardado' | 'saltado') {
		queue[i]!.state = state;
		close();
		const next = nextPending(queue, i);
		if (next < 0 && batch) {
			// The next comes when it is read.
			waiting = true;
			void tick().then(() => showForm(queueBox, 'start'));
			return true;
		}
		if (next < 0) {
			endQueue();
			return false;
		}
		void openQueued(next);
		return true;
	}

	/** Where they were going with receipts unsaved: asked first. */
	let leaving = $state<string | null>(null);
	let leave = false;
	beforeNavigate(({ to, willUnload, cancel }) => {
		// Another month is this same page: they stay.
		if ((!left && !batch) || leave || (!willUnload && to?.url.pathname === page.url.pathname))
			return;
		cancel();
		// Closing or reloading, the browser asks by itself.
		if (!willUnload && to) leaving = to.url.href;
	});

	// A new version of the app waits for them too.
	$effect(() => {
		appUpdate.unsaved = left > 0 || batch !== null;
		return () => (appUpdate.unsaved = false);
	});

	function leaveAnyway() {
		if (!leaving) return;
		const to = leaving;
		leave = true;
		if (queued >= 0) close();
		// Those not read yet, neither: each costs.
		endQueue();
		appUpdate.unsaved = false;
		void goto(to);
	}
	onDestroy(() => batchRun++);

	function close() {
		// One of the queue keeps its photo: the others have the same, and it may be opened again.
		if (editing?.photo && queued < 0) URL.revokeObjectURL(editing.photo);
		editing = null;
		problem = null;
		notice = null;
	}

	/** A new one by hand, brought into view by the forms' rule: below the favourites, on a phone it
	 * opened out of sight. Filled from the top. */
	async function byHand() {
		newByHand();
		await tick();
		showForm(editForm, 'start', 'smooth');
	}

	function newByHand() {
		close();
		editing = blankDraft();
	}

	/** Nothing written yet, of today. */
	const blankDraft = (): Editing => ({
		id: null,
		fromLines: true,
		receipt: null,
		readBy: null,
		photo: null,
		date: data.today,
		store: '',
		category: 'Supermercado',
		total: '',
		lines: [],
		foreign: null,
		bill: null
	});

	/**
	 * A favourite, as a new expense of today: on the short card, the whole form a touch away. The
	 * card brought into view, «Guardar» too: on a phone the favourites are above, and it opened out
	 * of sight.
	 */
	async function fromFavorite(f: ExpenseFavorite) {
		newByHand();
		editing = {
			...editing!,
			store: f.store,
			category: f.category,
			total: f.total === null ? '' : typed(f.total),
			lines: f.lines.map((l) => ({ ...l, amount: typed(l.amount) })),
			// With lines, the total is their sum; without lines nor amount, the one box to fill.
			quick: { askAmount: f.total === null && !f.lines.some((l) => l.text.trim()) }
		};
		await tick();
		showForm(quickCard, 'start', 'smooth');
	}

	/** A favourite's lines in one line: «2 × durum, bebida». */
	const linesText = (lines: Editing['lines']) =>
		lines
			.filter((l) => l.text.trim())
			.map((l) => `${l.quantity === null ? '' : `${quantityText(l.quantity)} × `}${l.text.trim()}`)
			.join(', ');

	/** The form as a favourite: no day; no amount if the box is empty. */
	const asFavorite = $derived(
		editing && {
			store: editing.store,
			category: editing.category,
			total: parseEuros(editing.total),
			lines: editing.lines
				.filter((l) => l.text.trim())
				.map((l) => ({ ...l, amount: parseEuros(l.amount) ?? 0 }))
		}
	);

	/** The favourite of the name in the form, if there is one: «★» only if it is this expense. */
	const favorite = $derived(editing && favoriteOf(data.favorites, editing.store));
	const formIsFavorite = $derived(!!favorite && !!asFavorite && isFavorite(asFavorite, favorite));

	/** Saving another one of the same place takes its favourite's place: said on the button. */
	const instead = (f: ExpenseFavorite | undefined) =>
		f ? ` · en lugar del ${f.total === null ? 'que hay' : `de ${euros(f.total)}`}` : '';

	/**
	 * One in the list, in the middle of the screen. A jump, not smooth: the form opening or closing
	 * up there moves the page meanwhile, and the browser's scroll anchoring cuts a smooth one short.
	 */
	async function showExpense(id: number) {
		// Out of the filter: without it, to be seen.
		if (
			filtered &&
			data.expenses.some((e) => e.id === id) &&
			!shownExpenses.some((e) => e.id === id)
		) {
			filter = noFilter();
			await tick();
		}
		document.getElementById(`gasto-${id}`)?.scrollIntoView({ block: 'center' });
	}

	/** Corrected in the form, up there; back to it in the list when done. */
	async function edit(e: Expense) {
		close();
		editing = {
			id: e.id,
			// One that did not add up already keeps its total: not changed by opening it.
			fromLines:
				(e.source === 'mano' || e.source === 'voz') &&
				!e.bill &&
				(!e.lines.length || linesSum(e.lines) === e.total),
			receipt: null,
			readBy: null,
			photo: null,
			date: e.date,
			store: e.store,
			category: e.category,
			total: typed(e.total),
			lines: e.lines.map((l) => ({ ...l, amount: typed(l.amount) })),
			foreign: e.foreign,
			bill: billBoxes(e.bill)
		};
		await tick();
		// Changing one: if it does not fit, its «Guardar» seen, the top cut off.
		showForm(editForm, 'end');
	}

	/** Cancelled: back to the one it was correcting, if it was one. */
	/** «Guardar», of the whole form and of a favourite's card alike. */
	const submitSave: SubmitFunction = ({ cancel, formData }) => {
		if (!asInput || 'error' in asInput) {
			problem = asInput?.error ?? null;
			return cancel();
		}
		if (editing?.receipt) formData.set('fichero', editing.receipt, 'ticket');
		const at = queued;
		const gathered = editing?.gathers ? (editing.merge ?? []).map((p) => p.id) : [];
		saving = true;
		return async ({ result, update }) => {
			saving = false;
			// More receipts to check: on to the next, not down to this one in the list.
			let more = false;
			if (result.type === 'success') {
				const items = (result.data?.ticked as typeof ticked | undefined) ?? [];
				ticked = at < 0 ? items : [...ticked, ...items];
				if (at < 0) close();
				else {
					withoutTaken(queue, at, { gathered });
					more = advance(at, 'guardado');
				}
				if (!more) open = Number(result.data?.saved) || null;
				if (result.data?.gathered === false)
					notice = 'Guardado, sin juntar: esos gastos han cambiado. Mira que no cuente dos veces.';
			} else if (result.type === 'failure' && result.data?.repeated && editing) {
				// Put in before (#440): asked, nothing saved.
				editing.repeated = result.data.repeated as LooksSame;
				problem = null;
			} else if (result.type === 'failure')
				problem = String(result.data?.message ?? 'No se pudo guardar');
			await update({ reset: false });
			// Saved: shown where it is now (a changed day moves it, or to another month).
			if (result.type === 'success' && !more && open) {
				await tick();
				showExpense(open);
			}
		};
	};

	function cancel() {
		if (queued >= 0) return void advance(queued, 'saltado');
		const id = editing?.id;
		close();
		if (id) void tick().then(() => showExpense(id));
	}

	/** The photo, smaller, to the model; what it read, to check. */
	async function readPhoto(file: File | undefined) {
		if (!file) return;
		close();
		reading = 'ticket';
		const { photo, hash, ok, body, tickets } = await sendPhoto(file);
		// One, as ever; unless others wait: it joins them.
		if (!ok || (tickets.length === 1 && !queue.length && !batch))
			return review(ok, tickets[0] ?? body, photo, photo, hash);
		reading = null;
		if (!tickets.length) return void (problem = 'No se ve ningún ticket en la foto');
		const first = queue.length;
		// What another purchase ticked off, before these.
		if (!first) ticked = [];
		enqueue(tickets, photo);
		await openQueued(first);
	}

	/** A photo, smaller, to the model: the receipts it has, or why not. */
	async function sendPhoto(file: File) {
		const [photo, hash] = await Promise.all([smallerPhoto(file), fileHash(file)]);
		const form = new FormData();
		form.set('foto', photo, 'ticket.jpg');
		form.set('varios', 'on');
		if (hash) form.set('huella', hash);
		const res = await fetch('/gastos/leer', { method: 'POST', body: form }).catch(() => null);
		const body = await res?.json().catch(() => null);
		const tickets = (body?.tickets ?? []) as (ReadDraft & { fileHash: string | null })[];
		return { photo, hash, ok: res?.ok ?? false, body, tickets };
	}

	/** Each receipt of a photo, to the queue: they share its address. */
	function enqueue(tickets: (ReadDraft & { fileHash: string | null })[], photo: Blob) {
		const url = URL.createObjectURL(photo);
		queue.push(
			...tickets.map((t) => ({
				draft: boxesOf(t, photo, url, t.fileHash),
				state: 'pendiente' as const
			}))
		);
	}

	/**
	 * Several photos from the gallery, one after another: the first receipt opens as soon as it is
	 * read, the others join the queue meanwhile. One that cannot be read joins it too, empty and with
	 * its photo, so none is lost among many.
	 */
	async function readPhotos(files: File[]) {
		if (files.length < 2) return readPhoto(files[0]);
		close();
		if (!queue.length) ticked = [];
		const run = ++batchRun;
		const chosen = files.slice(0, MAX_PHOTOS);
		leftOut = files.length > chosen.length;
		waiting = true;
		for (const [i, file] of chosen.entries()) {
			batch = { at: i + 1, of: chosen.length };
			const { photo, hash, ok, body, tickets } = await sendPhoto(file);
			// Thrown away, or left the page.
			if (run !== batchRun) return;
			if (ok && tickets.length) enqueue(tickets, photo);
			else
				queue.push({
					draft: {
						...blankDraft(),
						receipt: photo,
						photo: URL.createObjectURL(photo),
						fileHash: hash,
						unread: body?.message ?? 'Sin conexión'
					},
					state: 'pendiente'
				});
			if (waiting && !editing && !reading) {
				waiting = false;
				await openQueued(nextPending(queue, -1));
			}
		}
		batch = null;
		if (!left) endQueue();
	}

	/** What was read, with what is asked about it before saving. */
	type ReadDraft = ExpenseDraft & {
		repeated: LooksSame | null;
		fixed: FixedMatch | null;
		merge: MergeNotice | null;
	};

	/** What was read, as the form has it. `photo`: its address, to show it. */
	const boxesOf = (
		draft: ReadDraft,
		file: Blob,
		photo: string | null,
		hash: string | null
	): Editing => ({
		id: null,
		fromLines: false,
		receipt: file,
		readBy: draft.readBy,
		photo,
		fileHash: hash,
		repeated: draft.repeated,
		date: draft.date,
		store: draft.store,
		category: draft.category,
		total: draft.total ? typed(draft.total) : '',
		lines: draft.lines.map((l) => ({ ...l, amount: typed(l.amount) })),
		foreign: draft.foreign ?? null,
		bill: billBoxes(draft.bill),
		fixed: draft.fixed,
		merge: draft.merge,
		income: draft.income === true
	});

	/**
	 * A bill (#232): its PDF as it is, a photo smaller. `into`, a fixed one's of the month (#501):
	 * what it says on that expense, kept on it.
	 */
	async function readBill(file: File | undefined, into: Expense | null = null) {
		if (!file) return;
		close();
		if (into && !aiReady(page.data.ai)) return attachOnly(into, file);
		reading = 'factura';
		const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
		const [sent, hash] = await Promise.all([isPdf ? file : smallerPhoto(file), fileHash(file)]);
		const form = new FormData();
		form.set('factura', sent, isPdf ? 'factura.pdf' : 'factura.jpg');
		if (hash) form.set('huella', hash);
		const res = await fetch('/gastos/leer-factura', { method: 'POST', body: form }).catch(
			() => null
		);
		if (billInput) billInput.value = '';
		// Not read (no connection, nothing a bill): kept on the fixed one as it is, its amount as it was.
		if (into && !res?.ok) {
			reading = null;
			const why = (await res?.json().catch(() => null))?.message ?? 'sin conexión';
			return attachOnly(into, file, `Guardado el recibo, sin leer (${why}).`);
		}
		const body = await res?.json().catch(() => null);
		await review(res?.ok ?? false, body, sent, isPdf ? null : sent, hash, into);
	}

	/** «📎 Recibo» on a fixed one (#501), not read: kept on it as it is. */
	async function attachOnly(e: Expense, file: File, done: string | null = null) {
		reading = 'factura';
		const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
		const [sent, hash] = await Promise.all([isPdf ? file : smallerPhoto(file), fileHash(file)]);
		const form = new FormData();
		form.set('id', String(e.id));
		form.set('fichero', sent, isPdf ? 'recibo.pdf' : 'recibo.jpg');
		if (hash) form.set('huella', hash);
		const res = await fetch('?/attachReceipt', {
			method: 'POST',
			body: form,
			headers: { 'x-sveltejs-action': 'true' }
		}).catch(() => null);
		reading = null;
		const result = res ? deserialize(await res.text()) : null;
		if (result?.type === 'success') {
			notice = done;
			open = e.id;
			await refreshAll();
		} else if (result?.type === 'failure')
			problem = String(result.data?.message ?? 'No se pudo guardar el recibo');
		else if (result) await applyAction(result);
		else problem = 'Sin conexión';
	}

	/** What the model read, in the boxes to check; the photo beside it, if there was one. */
	async function review(
		ok: boolean,
		body: (ReadDraft & { message?: string }) | null,
		file: Blob,
		photo: Blob | null,
		hash: string | null,
		into: Expense | null = null
	) {
		reading = null;
		if (!ok || !body) return void (problem = body?.message ?? 'Sin conexión');
		editing = boxesOf(body, file, photo && URL.createObjectURL(photo), hash);
		if (into) Object.assign(editing, { fixed: null, merge: null, income: false });
		if (into) onFixed(into);
		// Everything filled in, to check and save: if it does not fit, its «Guardar» with the total
		// seen, as when changing one.
		await tick();
		// Unless it looks like an income: its question, at the top of the form, comes first.
		showForm(editForm, editing.income ? 'start' : 'end');
	}

	/**
	 * Read on a fixed one, or said it is its (#501): that expense's name, kind and day, what was read
	 * for the rest (the amount: a bill's changes every month). Not new: nothing to look the same as.
	 */
	function onFixed(f: Pick<Expense, 'id' | 'store' | 'category' | 'date' | 'total'>) {
		if (!editing) return;
		// Its receipt is this one: not asked about the photo's others.
		if (queued >= 0) withoutTaken(queue, queued, { fixed: f.id });
		editing.id = f.id;
		editing.store = f.store;
		editing.category = f.category;
		editing.date = f.date;
		if (!parseEuros(editing.total)) editing.total = typed(f.total);
		editing.repeated = null;
		editing.merge = null;
		editing.fixed = null;
		editing.receiptOf = f.store;
	}

	/**
	 * «Apuntarlo en Ingresos»: the file read here is money that came in (a pension's transfer shared
	 * from the bank's app). Taken to Ingresos as if shared there, where it is read as an income.
	 */
	async function toIncome() {
		const file = editing?.receipt;
		if (!file) return;
		const name = file.type === 'application/pdf' ? 'ingreso.pdf' : 'ingreso.jpg';
		if (!(await passSharedFile(file, name)))
			return void (problem = 'Este navegador no deja pasarlo: súbelo desde Ingresos.');
		close();
		await goto('/gastos/ingresos?compartido=archivo');
	}

	/** Its month's name, «noviembre»: of a fixed one asked about (#501). */
	const monthWord = (day: string) => MONTH_NAMES[Number(day.slice(5, 7)) - 1]!.toLowerCase();

	// Shared to the app from another (the manifest's share_target, #232): a PDF, as a bill; a
	// photo, as a ticket.
	// From Búsqueda (`?gasto=`): after the navigation, which leaves the page at the top once mounted.
	afterNavigate(() => {
		const id = Number(page.url.searchParams.get('gasto'));
		if (id) document.getElementById(`gasto-${id}`)?.scrollIntoView({ block: 'center' });
	});

	onMount(() => {
		if (page.url.searchParams.get('compartido') !== 'archivo') return;
		const url = new URL(page.url.href);
		url.searchParams.delete('compartido');
		replaceState(url, {});
		void takeSharedFile().then((file) => {
			if (!file)
				return void (problem = 'No ha llegado ningún archivo. Prueba a compartirlo otra vez.');
			if (file.type === 'application/pdf') void readBill(file);
			else void readPhoto(file);
		});
	});

	// Taken with the header's shortcut, from any page: read here.
	$effect(() => {
		if (!pendingReceipt.photo) return;
		const photo = pendingReceipt.take() ?? undefined;
		untrack(() => void readPhoto(photo));
	});

	/** The lines' sum, as the total of one written by hand with lines; null otherwise or not yet. */
	const fromLinesTotal = $derived.by(() => {
		if (!editing?.fromLines) return null;
		const lines = editing.lines.filter((l) => l.text.trim());
		if (!lines.length) return null;
		const amounts = lines.map((l) => parseEuros(l.amount));
		return amounts.every((a) => a !== null)
			? amounts.reduce<number>((sum, a) => sum + a!, 0)
			: null;
	});
	const totalFromLines = $derived(
		Boolean(editing?.fromLines && editing.lines.some((l) => l.text.trim()))
	);
	// In the box too: a favourite keeps it, and it stays there if the lines go.
	$effect(() => {
		if (fromLinesTotal !== null && editing) editing.total = typed(fromLinesTotal);
	});

	/** What the boxes say, as the server takes it; or why not yet. */
	const asInput = $derived.by(() => {
		if (!editing) return null;
		const total = parseEuros(editing.total);
		const lines = editing.lines.map((l) => ({
			text: l.text,
			quantity: l.quantity,
			amount: parseEuros(l.amount),
			tag: l.tag
		}));
		if (total === null) return { error: 'Falta el total, en euros: 12,30' };
		const bad = lines.findIndex((l) => l.text.trim() && l.amount === null);
		if (bad >= 0) return { error: `La línea ${bad + 1} no tiene un importe válido` };
		let bill: BillInput | null = null;
		if (editing.bill) {
			const b = editing.bill;
			const typedConsumption = b.consumption.trim().replace(/\./g, '').replace(',', '.');
			const consumption = typedConsumption ? Number(typedConsumption) : null;
			if (consumption !== null && !(consumption >= 0))
				return { error: `El consumo, en ${b.unit}: 280 o 12,5` };
			if (!b.periodStart || !b.periodEnd || b.periodEnd < b.periodStart)
				return { error: 'El periodo de la factura: del primer al último día' };
			bill = { ...b, consumption };
		}
		return {
			expense: {
				date: editing.date,
				store: editing.store,
				category: editing.category,
				total,
				lines: lines.filter((l) => l.text.trim()).map((l) => ({ ...l, amount: l.amount ?? 0 })),
				foreign: editing.foreign,
				bill
			}
		};
	});

	/**
	 * «Era en euros»: the currency misread, back to the receipt's amounts (the lines, undone by the
	 * rate, maybe a cent off).
	 */
	function inEurosAfterAll() {
		const f = editing?.foreign;
		if (!editing || !f) return;
		const back = (text: string) => {
			const cents = parseEuros(text);
			return cents === null || f.rate === null ? text : typed(Math.round(cents / f.rate));
		};
		// The same object: the queue has it too.
		Object.assign(editing, {
			total: f.rate === null ? editing.total : typed(f.total),
			lines: editing.lines.map((l) => ({ ...l, amount: back(l.amount) })),
			foreign: null
		});
	}

	/** The lines that do not add up to the total: something misread, or a discount missing. */
	const mismatch = $derived.by(() => {
		const input = asInput && 'expense' in asInput ? asInput.expense : null;
		if (!input?.lines.length) return null;
		const sum = linesSum(input.lines);
		return sum === input.total ? null : { sum, total: input.total };
	});

	// ——— The month's list, filtered ———

	/** «Juntar» on one already saved: those chosen by hand, sent with its form. */
	let byHandMerge = $state<{ id: number; parts: MergeNotice } | null>(null);
	const mergeForms = $state<Record<number, HTMLFormElement | null>>({});

	/** Few are seen at a glance. */
	const FILTER_FROM = 8;
	let filter = $state(noFilter());
	// Another month's days and shops are others.
	$effect(() => {
		void data.month;
		untrack(() => (filter = noFilter()));
	});
	const filtered = $derived(isFiltered(filter));
	const shownExpenses = $derived(
		filtered ? filterExpenses(data.expenses, filter, data.own) : data.expenses
	);
	const shownTotal = $derived(shownExpenses.reduce((sum, e) => sum + e.total, 0));
	const listDays = $derived([...new Set(data.expenses.map((e) => e.date))]);
	const listStores = $derived(
		byStore(data.expenses)
			.filter((s) => s.store !== NO_STORE)
			.map((s) => ({ key: lineKey(s.store), name: s.store }))
			.sort((a, b) => a.name.localeCompare(b.name, 'es'))
	);

	const total = $derived(data.expenses.reduce((sum, e) => sum + e.total, 0));
	const byCategory = $derived(
		EXPENSE_CATEGORIES.map((category) => {
			const expenses = data.expenses.filter((e) => e.category === category);
			return {
				category,
				total: expenses.reduce((sum, e) => sum + e.total, 0),
				// Only where its lines are of more than one kind: «Gasolina ▸ Combustible» says nothing.
				tags: expenses.some((e) => e.lines.length) ? byTag(expenses) : []
			};
		})
			.filter((c) => c.total > 0)
			.map((c) => (c.tags.length > 1 ? c : { ...c, tags: [] }))
			.sort((a, b) => b.total - a.total)
	);
	const largest = $derived(byCategory[0]?.total ?? 0);
	const stores = $derived(byStore(data.expenses));
	const largestStore = $derived(Math.max(0, ...stores.map((s) => s.total)));

	const dayText = (day: string) =>
		new Date(`${day}T12:00:00Z`).toLocaleDateString('es-ES', {
			weekday: 'short',
			day: 'numeric',
			timeZone: 'UTC'
		});

	const shortDay = (day: string) =>
		new Date(`${day}T12:00:00Z`).toLocaleDateString('es-ES', {
			day: 'numeric',
			month: 'short',
			timeZone: 'UTC'
		});

	const SOURCES: Record<Expense['source'], string> = {
		ticket: '📷',
		factura: '📄',
		voz: '🎙',
		mano: '✍',
		fijo: '🔁',
		// Brought in from the bank (#502).
		banco: '💳'
	};

	/** A fixed one being written: new, or which. */
	let fixed = $state<
		(Omit<RecurringExpense, 'id' | 'amount'> & { id: number | null; amount: string }) | null
	>(null);
	/** «feb, may, ago y nov». */
	const monthsText = (months: number[]) =>
		new Intl.ListFormat('es').format(months.map((m) => MONTH_NAMES[m - 1]!.slice(0, 3)));
	/** The accounts already said in others. */
	const accounts = $derived([
		...new Set(data.recurring.flatMap((r) => (r.paidFrom ? [r.paidFrom] : [])))
	]);
	let fixedForm = $state<HTMLFormElement>();
	/** Where the page was when it opened: back there on closing it. */
	let fixedFrom = 0;

	/** Its form goes under the list: brought into view, with many it would be out of sight. */
	async function openFixed(value: NonNullable<typeof fixed>) {
		problemAt = null;
		if (!fixed) fixedFrom = window.scrollY;
		fixed = value;
		await tick();
		// A new one filled from the top; one changed, its «Guardar» seen.
		showForm(fixedForm, value.id === null ? 'start' : 'end', 'smooth');
	}

	function closeFixed() {
		fixed = null;
		problemAt = null;
		window.scrollTo({ top: fixedFrom, behavior: 'smooth' });
	}

	/** «🔁 Hacer fijo» opened on this expense: every month or every year. */
	let making = $state<number | null>(null);

	const field =
		'rounded-md border-zinc-700 bg-zinc-950 py-1.5 text-sm focus:border-amber-500 focus:ring-amber-500';
	const button = 'rounded-md px-3 py-1.5 text-sm disabled:opacity-40';
</script>

<svelte:head>
	<title>Gastos · Dinero · Seilide</title>
</svelte:head>

<div class="mx-auto max-w-3xl">
	<h1 class="mb-3 text-2xl font-bold">Dinero<GuideLink page="dinero" label="los gastos" /></h1>
	<ExpenseTabs current="mes" />
	<ChargesNotice charges={data.charges} />
	<p class="mb-4 text-sm text-zinc-400">
		{#if aiReady(page.data.ai)}
			Los de la casa, para todos los adultos. Con una foto del ticket, a mano, por voz («he gastado
			40 euros en gasolina») o fijos, que se apuntan solos.
		{:else}
			Los de la casa, para todos los adultos. A mano o fijos, que se apuntan solos.
		{/if}
	</p>

	<div class="mb-6 flex flex-wrap gap-2">
		{#if aiReady(page.data.ai)}
			<label
				class={[
					'cursor-pointer rounded-md bg-amber-500 px-4 py-2 font-semibold text-zinc-950 hover:bg-amber-400',
					(reading || batch) && 'pointer-events-none opacity-60'
				]}
			>
				{reading === 'ticket' ? 'Leyendo el ticket…' : '📷 Ticket'}
				<input
					type="file"
					accept="image/*"
					capture="environment"
					class="hidden"
					onchange={(e) => {
						const photo = e.currentTarget.files?.[0];
						e.currentTarget.value = '';
						void readPhoto(photo);
					}}
				/>
			</label>
			<!-- From the gallery, several at once; the camera's button takes one. -->
			<label
				class={[
					'cursor-pointer rounded-md bg-zinc-800 px-4 py-2 hover:bg-zinc-700',
					(reading || batch) && 'pointer-events-none opacity-60'
				]}
			>
				🖼 Fotos
				<input
					type="file"
					accept="image/*"
					multiple
					class="hidden"
					aria-label="Fotos de tickets, de la galería"
					onchange={(e) => {
						const photos = [...(e.currentTarget.files ?? [])];
						e.currentTarget.value = '';
						void readPhotos(photos);
					}}
				/>
			</label>
			<label
				class={[
					'cursor-pointer rounded-md bg-zinc-800 px-4 py-2 hover:bg-zinc-700',
					(reading || batch) && 'pointer-events-none opacity-60'
				]}
			>
				{reading === 'factura' ? 'Leyendo la factura…' : '📄 Factura'}
				<input
					bind:this={billInput}
					type="file"
					accept="application/pdf,.pdf"
					class="hidden"
					onchange={(e) => readBill(e.currentTarget.files?.[0])}
				/>
			</label>
		{/if}
		<button class="rounded-md bg-zinc-800 px-4 py-2 hover:bg-zinc-700" onclick={byHand}
			>+ A mano</button
		>
	</div>
	{#if data.favorites.length}
		<div class="-mt-3 mb-6 flex flex-wrap gap-2" aria-label="Favoritos">
			{#each data.favorites as f (f.id)}
				<button
					class="rounded-full border border-zinc-700 px-3 py-1 text-sm hover:bg-zinc-800"
					onclick={() => fromFavorite(f)}
					><span class="text-amber-400">★</span>
					{f.store}{f.total === null ? '' : ` · ${euros(f.total)}`}</button
				>
			{/each}
		</div>
	{/if}
	{#if reading || (batch && !queue.length && !editing)}
		<!-- While the AI reads it: the screen veiled, the snail in the centre. -->
		<Espera>
			{#if reading === 'factura'}
				Leyendo la factura… Un PDF se lee por su texto, sin tu nombre, DNI, cuenta ni CUPS.
			{:else if batch}
				Leyendo la foto {batch.at} de {batch.of}…
			{:else}
				Leyendo el ticket…
			{/if}
		</Espera>
	{/if}
	{#if problem && !editing}
		<p class="mb-4 rounded-md bg-red-950 p-3 text-sm text-red-200">{problem}</p>
	{/if}
	{#if notice && (!editing || queued >= 0)}
		<p
			class="mb-4 flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-950/60 p-3 text-sm text-amber-200"
		>
			<span class="flex-1">{notice}</span>
			<button
				class="px-1 text-amber-300 hover:text-white"
				aria-label="Cerrar"
				onclick={() => (notice = null)}>✕</button
			>
		</p>
	{/if}
	{#if ticked.length}
		<form
			method="post"
			action="?mes={data.month}&/untick"
			class="mb-4 flex flex-wrap items-center gap-2 rounded-md bg-emerald-950 p-3 text-sm text-emerald-100"
			use:enhance={() =>
				async ({ update }) => {
					ticked = [];
					await update({ reset: false });
				}}
		>
			<span class="flex-1">
				✓ Tachado de la lista de la compra: {ticked.map((t) => t.text).join(', ')}.
			</span>
			{#each ticked as t (t.id)}<input type="hidden" name="item" value={t.id} />{/each}
			<button class="rounded-md bg-emerald-900 px-3 py-1 hover:bg-emerald-800">Deshacer</button>
			<button
				type="button"
				class="px-2 text-emerald-300 hover:text-white"
				aria-label="Cerrar"
				onclick={() => (ticked = [])}>✕</button
			>
		</form>
	{/if}

	{#if queue.length}
		<div bind:this={queueBox}>
			<ReceiptQueue
				receipts={queue}
				current={queued}
				busy={saving || reading !== null}
				{batch}
				{leftOut}
				onopen={openQueued}
				ondiscard={() => {
					if (queued >= 0) close();
					endQueue();
				}}
			/>
		</div>
	{/if}
	{#if leaving && (left || batch)}
		<div
			role="alertdialog"
			aria-label="Tickets sin guardar"
			class="fixed inset-x-4 bottom-4 z-40 mx-auto max-w-md rounded-lg border border-amber-500/40 bg-zinc-900 p-4 text-sm shadow-xl"
		>
			<p class="text-amber-200">
				{#if batch}
					Aún se están leyendo las fotos. Si sales, se pierden los tickets sin guardar.
				{:else if left === 1}
					Queda un ticket por guardar. Si sales, se pierde.
				{:else}
					Quedan {left} tickets por guardar. Si sales, se pierden.
				{/if}
			</p>
			<div class="mt-3 flex gap-2">
				<button
					class="{button} bg-amber-500 font-semibold text-zinc-950 hover:bg-amber-400"
					onclick={() => (leaving = null)}
					{@attach (el) => el.focus()}>Seguir aquí</button
				>
				<button class="{button} hover:bg-zinc-800" onclick={leaveAnyway}>Salir</button>
			</div>
		</div>
	{/if}

	{#if editing?.quick}
		{@const e = editing}
		<section
			bind:this={quickCard}
			class="mb-8 scroll-mt-[calc(var(--header-h,0px)+1rem)] rounded-lg border border-amber-500/40 bg-zinc-900 p-4"
			aria-label="Favorito"
		>
			<p class="font-semibold"><span class="text-amber-400">★</span> {e.store}</p>
			<p class="text-sm text-zinc-400">
				{e.category} · {e.date === data.today ? 'hoy' : e.date}{linesText(e.lines)
					? ` · ${linesText(e.lines)}`
					: ''}
			</p>
			{#if e.repeated}
				<div class="mt-3 rounded-md border border-amber-500/40 bg-amber-950/40 p-3 text-sm">
					<p class="text-amber-200">{sameText(e.repeated, data.today)} ¿Lo guardo igual?</p>
					<a
						href="/gastos?mes={monthOf(e.repeated.date)}&gasto={e.repeated.id}"
						target="_blank"
						class="mt-1 inline-block text-amber-400 hover:underline">Ver el otro</a
					>
				</div>
			{/if}
			<form
				method="post"
				action="?mes={data.month}&/save"
				enctype="multipart/form-data"
				class="mt-3 flex flex-wrap items-center gap-2"
				use:enhance={submitSave}
			>
				{#if e.repeated}<input type="hidden" name="igual" value="on" />{/if}
				<input
					type="hidden"
					name="expense"
					value={asInput && 'expense' in asInput ? JSON.stringify(asInput.expense) : ''}
				/>
				{#if e.quick?.askAmount}
					<label class="flex items-center gap-1">
						<span class="sr-only">Importe</span>
						<input
							bind:value={e.total}
							inputmode="decimal"
							placeholder="0,00"
							class="w-24 rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-right"
							{@attach (el) => el.focus()}
						/> €
					</label>
				{/if}
				<button
					class="{button} bg-amber-500 font-semibold text-zinc-950 hover:bg-amber-400"
					disabled={saving || !asInput || 'error' in asInput}
					>{saving
						? 'Guardando…'
						: `${e.repeated ? 'Guardar igual' : 'Guardar'}${totalOnButton(e.total)}`}</button
				>
				<button type="button" class="{button} hover:bg-zinc-800" onclick={cancel}>Cancelar</button>
				<button
					type="button"
					class="text-sm text-zinc-400 underline hover:text-white"
					onclick={async () => {
						// The whole form in the card's place: all filled, to check and save.
						e.quick = undefined;
						await tick();
						showForm(editForm, 'end', 'smooth');
					}}>Cambiar algo</button
				>
				{#if problem}<span class="text-sm text-red-400">{problem}</span>{/if}
			</form>
		</section>
	{:else if editing}
		{@const e = editing}
		<section
			bind:this={editForm}
			class="mb-8 scroll-mt-[calc(var(--header-h,0px)+1rem)] rounded-lg border border-zinc-700 bg-zinc-900 p-4"
		>
			<h2 class="mb-1 font-semibold">
				{e.receiptOf
					? `El recibo de ${e.receiptOf} de ${monthWord(e.date)}`
					: e.id
						? e.bill
							? 'Corregir la factura'
							: 'Corregir el gasto'
						: e.unread
							? 'Rellénalo a mano'
							: e.receipt
								? 'Revisa lo que se ha leído'
								: 'Nuevo gasto'}
				{#if queued >= 0}
					<span class="font-normal text-zinc-400">· ticket {queued + 1} de {queue.length}</span>
				{/if}
			</h2>
			{#if e.unread}
				<p class="mb-3 text-sm text-amber-300">
					No se ha podido leer esta foto ({e.unread}). Se guarda con el gasto; o sáltala.
				</p>
			{/if}
			{#if e.readBy}
				<p class="mb-3 text-xs text-zinc-500">
					Mira que esté bien, corrige lo que haga falta y guarda.
					{#if !e.id && !e.income && e.receipt && queued < 0}
						<button type="button" class="ml-1 underline hover:text-white" onclick={toIncome}
							>Es un ingreso</button
						>
					{/if}
				</p>
			{/if}
			{#if e.income && !e.id}
				<div class="mb-3 rounded-md border border-emerald-500/40 bg-emerald-950/40 p-3 text-sm">
					<p class="text-emerald-100">
						Esto parece un <strong>ingreso</strong>, no un gasto{e.store
							? `: ${e.store}`
							: ''}{e.total ? `, ${e.total} €` : ''}.
					</p>
					<div class="mt-2 flex flex-wrap gap-2">
						<button
							class="{button} bg-emerald-700 font-semibold text-claro hover:bg-emerald-600"
							onclick={toIncome}>Apuntarlo en Ingresos</button
						>
						<button
							class="{button} hover:bg-zinc-800"
							onclick={() => editing && (editing.income = false)}>No, es un gasto</button
						>
					</div>
				</div>
			{/if}
			{#if e.foreign}
				{@const f = e.foreign}
				<p
					class="mb-3 rounded-md border p-2 text-sm {f.rate === null
						? 'border-amber-500/40 bg-amber-950/40 text-amber-200'
						: 'border-zinc-700 text-zinc-300'}"
				>
					{#if f.rate === null}
						El ticket está en {f.currency} y no se ha podido pasar a euros: las cifras son las del ticket,
						en {f.currency}. Cámbialas a euros si quieres que sumen bien.
					{:else}
						Pagado en {f.currency}: {foreignText(f)}, ya en euros con el cambio del día (1 {f.currency}
						= {f.rate.toLocaleString('es-ES', { maximumFractionDigits: 4 })} €, del BCE). Tu banco puede
						cobrar algo distinto.
					{/if}
					<button type="button" class="ml-1 underline hover:text-white" onclick={inEurosAfterAll}
						>Era en euros</button
					>
				</p>
			{/if}
			<div class="flex flex-col gap-4 sm:flex-row">
				{#if e.photo}
					<a href={e.photo} target="_blank" class="shrink-0 self-start">
						<img
							src={e.photo}
							alt="El ticket"
							class="max-h-80 w-full rounded border border-zinc-700 object-contain sm:w-40"
						/>
					</a>
				{/if}
				<div class="min-w-0 flex-1">
					<div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
						<label class="col-span-2 flex flex-col gap-1 text-xs text-zinc-400">
							Dónde
							<input bind:value={e.store} maxlength="120" class={field} placeholder="Mercadona" />
						</label>
						<label class="flex flex-col gap-1 text-xs text-zinc-400">
							Día
							<input type="date" bind:value={e.date} max={data.today} class={field} />
						</label>
						<label class="flex flex-col gap-1 text-xs text-zinc-400">
							Total (€)
							<input
								bind:value={e.total}
								inputmode="decimal"
								readonly={totalFromLines}
								title={totalFromLines ? 'La suma de las líneas' : undefined}
								class={[`${field} text-right`, totalFromLines && 'text-zinc-400']}
								placeholder="0,00"
							/>
						</label>
						<label class="col-span-2 flex flex-col gap-1 text-xs text-zinc-400 sm:col-span-4">
							Categoría
							<select bind:value={e.category} class={field}>
								{#each EXPENSE_CATEGORIES as c (c)}
									<option value={c}>{c}</option>
								{/each}
							</select>
						</label>
					</div>

					{#if e.bill}
						{@const b = e.bill}
						<div class="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
							<label class="flex flex-col gap-1 text-xs text-zinc-400">
								Factura de
								<select bind:value={b.kind} class={field}>
									{#each BILL_KINDS as k (k)}
										<option value={k}>{k}</option>
									{/each}
								</select>
							</label>
							<label class="flex flex-col gap-1 text-xs text-zinc-400">
								Consumo
								<span class="flex gap-1">
									<input
										bind:value={b.consumption}
										data-no-money
										inputmode="decimal"
										class="{field} min-w-0 flex-1 text-right"
									/>
									<select bind:value={b.unit} class="{field} w-24 shrink-0" aria-label="Unidad">
										{#each BILL_UNITS as u (u)}
											<option value={u}>{u}</option>
										{/each}
									</select>
								</span>
							</label>
							<label class="flex flex-col gap-1 text-xs text-zinc-400">
								Desde
								<input type="date" bind:value={b.periodStart} class={field} />
							</label>
							<label class="flex flex-col gap-1 text-xs text-zinc-400">
								Hasta
								<input type="date" bind:value={b.periodEnd} class={field} />
							</label>
						</div>
						{#if b.details.consumption.length || b.details.power.length}
							<p class="mt-2 text-xs text-zinc-500">
								{#if b.details.consumption.length}
									{b.details.consumption.map((p) => `${p.name}: ${p.value} ${b.unit}`).join(' · ')}
								{/if}
								{#if b.details.power.length}
									<br />Potencia {b.details.power.map((p) => `${p.name} ${p.value} kW`).join(' · ')}
									{#if b.details.maxPower.length}
										(máxima usada {b.details.maxPower.map((p) => `${p.value}`).join(' y ')} kW)
									{/if}
								{/if}
							</p>
						{/if}
					{/if}

					<h3 class="mt-4 mb-1 text-sm text-zinc-300">
						{e.bill ? 'Desglose' : 'Líneas'}
						{#if e.lines.length}<span class="text-zinc-500">({e.lines.length})</span>{/if}
					</h3>
					<!-- On a phone, a line with a kind takes two rows: what and how much on top, its kind
					     (set by the AI, seldom changed) and quantity small below; one row from sm up. A bill's parts
					     have no kind: one row always. -->
					<ul class="flex flex-col divide-y divide-zinc-800 sm:gap-1 sm:divide-y-0">
						{#each e.lines as line, i (i)}
							<li
								class={[
									'grid items-center gap-x-1 py-1.5 sm:py-0',
									e.bill
										? 'grid-cols-[minmax(0,1fr)_5rem_auto]'
										: 'grid-cols-[minmax(0,1fr)_3.5rem_5rem] sm:grid-cols-[minmax(0,1fr)_7rem_4rem_5rem_auto]'
								]}
							>
								<input
									bind:value={line.text}
									aria-label="Línea {i + 1}"
									class={[`${field} min-w-0`, !e.bill && 'col-span-2 sm:col-span-1']}
								/>
								<!-- A bill's parts are all of one thing: no kind to choose. -->
								{#if !e.bill}
									<select
										bind:value={line.tag}
										aria-label="Qué es la línea {i + 1}"
										class="col-start-1 row-start-2 mt-0.5 justify-self-start truncate rounded-md border-transparent bg-transparent py-0.5 pl-0 text-xs text-zinc-400 focus:border-amber-500 focus:ring-amber-500 sm:col-start-2 sm:row-start-1 sm:mt-0 sm:w-full sm:justify-self-stretch sm:border-zinc-700 sm:bg-zinc-950 sm:py-1.5 sm:pl-3 sm:text-sm sm:text-inherit"
									>
										{#each LINE_TAGS as t (t)}
											<option value={t}>{t}</option>
										{/each}
									</select>
									<!-- How many, or kg by weight: the price by litre or kilo counts it (Búsqueda).
									     Read on leaving the box, so «0,» is not undone while typing. -->
									<input
										value={quantityText(line.quantity)}
										onchange={(event) => {
											line.quantity = typedQuantity(event.currentTarget.value);
											event.currentTarget.value = quantityText(line.quantity);
										}}
										inputmode="decimal"
										data-no-money
										placeholder="Cant."
										title="Cantidad: unidades, o kg si va al peso; vacía, 1"
										aria-label="Cantidad de la línea {i + 1}"
										class="col-start-2 row-start-2 mt-0.5 w-full rounded-md border-zinc-700 bg-zinc-950 py-0.5 text-right text-xs focus:border-amber-500 focus:ring-amber-500 sm:col-start-3 sm:row-start-1 sm:mt-0 sm:py-1.5 sm:text-sm"
									/>
								{/if}
								<input
									bind:value={line.amount}
									inputmode="decimal"
									aria-label="Importe de la línea {i + 1}"
									class={[
										`${field} w-full text-right`,
										!e.bill && 'col-start-3 row-start-1 sm:col-start-4'
									]}
								/>
								<button
									class={[
										'rounded px-2 py-1 text-zinc-500 hover:bg-zinc-800 hover:text-white',
										!e.bill &&
											'col-start-3 row-start-2 justify-self-end sm:col-start-5 sm:row-start-1'
									]}
									aria-label="Quitar la línea {i + 1}"
									onclick={() => e.lines.splice(i, 1)}>✕</button
								>
							</li>
						{/each}
					</ul>
					<button
						class="mt-1 text-sm text-amber-400 hover:underline"
						onclick={() => e.lines.push({ text: '', quantity: null, amount: '', tag: 'Otros' })}
						>+ Línea</button
					>
					{#if totalFromLines}
						<p class="mt-1 text-xs text-zinc-500">
							El total es la suma de las líneas. Un descuento, en negativo: -2,00.
						</p>
					{/if}
					{#if mismatch}
						<p class="mt-2 text-sm text-amber-300">
							{e.bill ? 'El desglose suma' : 'Las líneas suman'}
							{euros(mismatch.sum)}, y el total es {euros(mismatch.total)}: revisa si se ha leído
							mal alguna{e.bill
								? ' (a veces el resumen de la factura no coincide con su desglose)'
								: ', o falta un descuento'}.
						</p>
					{/if}

					{#if e.fixed && !e.id}
						{@const f = e.fixed}
						<div class="mt-4 rounded-md border border-sky-500/40 bg-sky-950/40 p-3 text-sm">
							<p class="text-sky-100">
								¿Es el recibo de <strong>{f.store}</strong> de {monthWord(f.date)}? Apuntado el
								{shortDay(f.date)} por {euros(f.total)}, 🔁 fijo y sin recibo.
							</p>
							<div class="mt-2 flex flex-wrap gap-2">
								<button
									class="{button} bg-sky-700 font-semibold text-claro hover:bg-sky-600"
									onclick={() => onFixed(f)}>Sí, ponerlo ahí</button
								>
								<button
									class="{button} hover:bg-zinc-800"
									onclick={() => editing && (editing.fixed = null)}>No, es otro gasto</button
								>
							</div>
						</div>
					{/if}
					{#if e.merge && !e.id && e.receipt && !(e.fixed && !e.gathers)}
						<div class="mt-4 rounded-md border border-sky-500/40 bg-sky-950/40 p-3 text-sm">
							<p class="text-sky-100">{mergeText(e.merge)}</p>
							{#if e.gathers}
								<p class="mt-1 text-sky-100">
									Al guardar {e.merge.length === 1 ? 'quedará' : 'quedarán'} en este gasto, sin contar
									dos veces.
								</p>
								<button
									class="{button} mt-2 hover:bg-zinc-800"
									onclick={() => editing && (editing.gathers = false)}>No juntar</button
								>
							{:else}
								<div class="mt-2 flex flex-wrap gap-2">
									<button
										class="{button} bg-sky-700 font-semibold text-claro hover:bg-sky-600"
										onclick={() => editing && (editing.gathers = true)}
										>{e.merge.length === 1 ? 'Juntarlo aquí' : 'Juntarlos aquí'}</button
									>
									<button
										class="{button} hover:bg-zinc-800"
										onclick={() => editing && (editing.merge = null)}>No, es otro gasto</button
									>
								</div>
							{/if}
						</div>
					{/if}
					{#if e.receipt && !e.id && !e.bill && !e.merge}
						<div class="mt-4">
							{#key e}<Juntar
									day={e.date}
									total={parseEuros(e.total)}
									onchosen={(parts) => {
										if (!editing) return;
										editing.merge = parts;
										editing.gathers = true;
										editing.fixed = null;
									}}
								/>{/key}
						</div>
					{/if}
					{#if e.repeated && !e.gathers}
						<div class="mt-4 rounded-md border border-amber-500/40 bg-amber-950/40 p-3 text-sm">
							<p class="text-amber-200">{sameText(e.repeated, data.today)} ¿Lo guardo igual?</p>
							<a
								href="/gastos?mes={monthOf(e.repeated.date)}&gasto={e.repeated.id}"
								target="_blank"
								class="mt-1 inline-block text-amber-400 hover:underline">Ver el otro</a
							>
						</div>
					{/if}

					<form
						method="post"
						action="?mes={data.month}&/save"
						enctype="multipart/form-data"
						class="mt-4 flex flex-wrap items-center gap-2"
						use:enhance={submitSave}
					>
						{#if e.id}<input type="hidden" name="id" value={e.id} />{/if}
						{#if e.fileHash && e.receipt}<input
								type="hidden"
								name="huella"
								value={e.fileHash}
							/>{/if}
						{#each e.gathers && e.merge ? e.merge : [] as p (p.id)}
							<input type="hidden" name="juntar" value={p.id} />
						{/each}
						{#if e.repeated && !e.gathers}<input type="hidden" name="igual" value="on" />{/if}
						<input
							type="hidden"
							name="expense"
							value={asInput && 'expense' in asInput ? JSON.stringify(asInput.expense) : ''}
						/>
						<button
							class="{button} bg-amber-500 font-semibold text-zinc-950 hover:bg-amber-400"
							disabled={saving}
							>{saving
								? 'Guardando…'
								: `${e.repeated && !e.gathers ? 'Guardar igual' : 'Guardar'}${queued >= 0 && (left > 1 || batch) ? ' y seguir' : ''}${totalOnButton(e.total)}`}</button
						>
						<button
							type="button"
							class="{button} hover:bg-zinc-800"
							disabled={saving}
							onclick={cancel}>{queued >= 0 ? 'Saltar' : 'Cancelar'}</button
						>
						{#if problem}<span class="text-sm text-red-400">{problem}</span>{/if}
					</form>
					<!-- To put it in again with a touch, or by voice («el café de siempre»). -->
					{#if !e.bill && e.store.trim()}
						<form
							method="post"
							action={`?mes=${data.month}&/${formIsFavorite ? 'deleteFavorite' : 'saveFavorite'}`}
							class="mt-2"
							use:enhance={() =>
								async ({ update }) =>
									update({ reset: false })}
						>
							{#if formIsFavorite}
								<input type="hidden" name="id" value={favorite!.id} />
							{:else}
								<input type="hidden" name="favorite" value={JSON.stringify(asFavorite)} />
							{/if}
							<button class="text-sm text-amber-400 hover:underline">
								{formIsFavorite
									? '★ Favorito · quitar'
									: `☆ Guardar como favorito${instead(favorite ?? undefined)}`}
							</button>
						</form>
					{/if}
				</div>
			</div>
		</section>
	{/if}

	<nav class="mb-4 flex items-center justify-between gap-2">
		<a
			href="?mes={addMonths(data.month, -1)}"
			class="rounded-md px-3 py-1 text-xl hover:bg-zinc-800"
			aria-label="Mes anterior">‹</a
		>
		<h2 class="text-lg font-semibold first-letter:uppercase">{monthName(data.month)}</h2>
		{#if data.month < data.current}
			<a
				href="?mes={addMonths(data.month, 1)}"
				class="rounded-md px-3 py-1 text-xl hover:bg-zinc-800"
				aria-label="Mes siguiente">›</a
			>
		{:else}
			<span class="w-10"></span>
		{/if}
	</nav>

	<section class="mb-6 rounded-lg bg-zinc-900 p-4">
		<p class="text-3xl font-bold tabular-nums" data-calc="Gastos de {monthName(data.month)}">
			{euros(total)}
		</p>
		<p class="mb-3 text-sm text-zinc-400" data-calc="Gastos del mes anterior">
			{data.previous
				? `El mes anterior, ${euros(data.previous)}`
				: 'Sin gastos apuntados el mes anterior'}
		</p>
		<!-- What came in this month (#384), and the difference: the rest in Ingresos. -->
		{#if data.income}
			<p class="-mt-2 mb-3 text-sm">
				<a href="/gastos/ingresos?mes={data.month}" class="text-zinc-400 hover:underline"
					>Ingresos, <span class="text-emerald-400" data-calc="Ingresos de {monthName(data.month)}"
						>{euros(data.income)}</span
					>; diferencia,
					<span
						data-calc="Diferencia de {monthName(data.month)}"
						class={data.income - total < 0 ? 'text-red-400' : 'text-emerald-400'}
						>{data.income - total > 0 ? '+' : ''}{euros(data.income - total)}</span
					></a
				>
			</p>
		{/if}
		{#if data.expenses.length}
			<div role="tablist" aria-label="Resumen del mes" class="mb-3 flex gap-1 text-sm">
				{#each [['categoria', 'Categorías'], ['tienda', 'Tiendas']] as const as [key, label] (key)}
					<button
						role="tab"
						aria-selected={summaryBy === key}
						class="rounded-md px-3 py-1 {summaryBy === key
							? 'bg-zinc-700 text-zinc-100'
							: 'text-zinc-400 hover:bg-zinc-800'}"
						onclick={() => (summaryBy = key)}>{label}</button
					>
				{/each}
			</div>
		{/if}
		{#if summaryBy === 'tienda'}
			<ul class="flex flex-col gap-1.5">
				{#each stores as s (s.store)}
					<li class="grid grid-cols-[8rem_1fr_auto] items-center gap-2 text-sm" data-calc={s.store}>
						<span class="truncate">{s.store}<span class="text-zinc-500"> · {s.count}</span></span>
						<span class="h-2 overflow-hidden rounded-full bg-zinc-800">
							<span
								class="block h-full rounded-full bg-amber-500"
								style:width="{(Math.max(s.total, 0) / largestStore) * 100}%"
							></span>
						</span>
						<span class="text-right tabular-nums">{euros(s.total)}</span>
					</li>
				{/each}
			</ul>
		{:else}
			<ul class="flex flex-col gap-1.5">
				{#each byCategory as c (c.category)}
					<li data-calc={c.category}>
						<svelte:element
							this={c.tags.length ? 'button' : 'div'}
							class="grid w-full grid-cols-[8rem_1fr_auto] items-center gap-2 text-left text-sm"
							aria-expanded={c.tags.length ? openCategory === c.category : undefined}
							onclick={c.tags.length
								? () => (openCategory = openCategory === c.category ? null : c.category)
								: undefined}
							role={c.tags.length ? undefined : 'presentation'}
						>
							<span class="truncate"
								>{c.category}{#if c.tags.length}<span class="text-zinc-500">
										{openCategory === c.category ? '▾' : '▸'}</span
									>{/if}</span
							>
							<span class="h-2 overflow-hidden rounded-full bg-zinc-800">
								<span
									class="block h-full rounded-full bg-amber-500"
									style:width="{(c.total / largest) * 100}%"
								></span>
							</span>
							<span class="text-right tabular-nums">{euros(c.total)}</span>
						</svelte:element>
						{#if openCategory === c.category}
							<ul class="mt-1 mb-2 flex flex-col gap-1 pl-3">
								{#each c.tags as t (t.tag)}
									<li
										data-calc={t.tag}
										class="grid grid-cols-[7.25rem_1fr_auto] items-center gap-2 text-xs text-zinc-300"
									>
										<span class="truncate">{t.tag}</span>
										<span class="h-1.5 overflow-hidden rounded-full bg-zinc-800">
											<span
												class="block h-full rounded-full bg-amber-500/60"
												style:width="{(Math.max(t.total, 0) / c.total) * 100}%"
											></span>
										</span>
										<span class="text-right tabular-nums">{euros(t.total)}</span>
									</li>
								{/each}
							</ul>
						{/if}
					</li>
				{/each}
			</ul>
		{/if}
	</section>

	{#if data.expenses.length >= FILTER_FROM}
		<div class="mb-3 flex flex-wrap items-center gap-2">
			<input
				type="search"
				bind:value={filter.text}
				placeholder="Filtrar los de este mes…"
				aria-label="Filtrar los gastos de este mes: tienda, producto, categoría o importe"
				class="{field} min-w-0 flex-1 basis-full sm:basis-48"
			/>
			<select bind:value={filter.store} aria-label="Tienda" class="{field} min-w-0 flex-1">
				<option value="">Todas las tiendas</option>
				{#each listStores as s (s.key)}<option value={s.key}>{s.name}</option>{/each}
			</select>
			<select bind:value={filter.day} aria-label="Día" class={field}>
				<option value="">Todos los días</option>
				{#each listDays as d (d)}<option value={d}>{dayText(d)}</option>{/each}
			</select>
		</div>
		{#if filtered}
			<p class="mb-2 flex flex-wrap items-center gap-x-3 text-sm text-zinc-400">
				<span>{shownExpenses.length} de {data.expenses.length} gastos</span>
				<button class="text-amber-400 hover:underline" onclick={() => (filter = noFilter())}
					>Quitar el filtro</button
				>
			</p>
		{/if}
	{/if}

	<ul class={['divide-y divide-zinc-800', !shownExpenses.length && 'mb-10']}>
		{#each shownExpenses as e (e.id)}
			<li id="gasto-{e.id}" data-calc="{e.store} · {dayText(e.date)}">
				<button
					class="flex w-full items-center gap-3 py-2 text-left hover:bg-zinc-900"
					aria-expanded={open === e.id}
					onclick={() => {
						open = open === e.id ? null : e.id;
						tagging = null;
					}}
				>
					<span class="w-14 shrink-0 text-sm text-zinc-400">{dayText(e.date)}</span>
					<span class="min-w-0 flex-1">
						<span class="block truncate">{e.store}</span>
						<span class="block truncate text-xs text-zinc-500"
							>{SOURCES[e.source]}
							{e.category}{e.by ? ` · ${e.by}` : ''}{e.lines.length
								? ` · ${e.lines.length} líneas`
								: ''}</span
						>
					</span>
					<span class="shrink-0 text-right tabular-nums"
						>{euros(e.total)}{#if e.foreign}<span
								class="block text-xs {e.foreign.rate === null ? 'text-amber-400' : 'text-zinc-500'}"
								>{foreignText(e.foreign)}</span
							>{/if}</span
					>
				</button>
				{#if problemAt?.at === e.id}
					<p class="mb-3 rounded-md bg-red-950 p-3 text-sm text-red-200" role="alert">
						{problemAt.text}
					</p>
				{/if}
				{#if data.merges[e.id]}
					{@const parts = data.merges[e.id]}
					<div
						class="mb-3 rounded-md border border-sky-500/40 bg-sky-950/40 p-3 text-sm text-sky-100"
					>
						<p>{mergeText(parts)}</p>
						<form
							method="post"
							action="?mes={data.month}&/merge"
							class="mt-2 flex flex-wrap items-center gap-2"
							use:enhance={() =>
								async ({ result, update }) => {
									problemAt =
										result.type === 'failure'
											? { at: e.id, text: String(result.data?.message ?? 'No se pudo juntar') }
											: null;
									await update({ reset: false });
									await tick();
									void showExpense(e.id);
								}}
						>
							<input type="hidden" name="id" value={e.id} />
							{#each parts as p (p.id)}<input type="hidden" name="juntar" value={p.id} />{/each}
							<button class="{button} bg-sky-700 font-semibold text-claro hover:bg-sky-600"
								>{parts.length === 1 ? 'Juntarlo aquí' : 'Juntarlos aquí'}</button
							>
							<button
								formaction="?mes={data.month}&/notMerge"
								class="{button} bg-zinc-800 text-zinc-100 hover:bg-zinc-700"
								>{parts.length === 1 ? 'No, es otro' : 'No, son otros'}</button
							>
							<button
								formaction="?mes={data.month}&/quietNotice"
								name="kind"
								value="junta"
								class="{button} text-zinc-400 hover:bg-zinc-800">No me lo vuelvas a decir</button
							>
						</form>
					</div>
				{:else if data.repeated[e.id]}
					{@const twin = data.repeated[e.id]}
					<div
						class="mb-3 rounded-md border border-amber-500/40 bg-amber-950/40 p-3 text-sm text-amber-200"
					>
						<p>{sameText(twin, data.today)}</p>
						<div class="mt-2 flex flex-wrap items-center gap-2">
							{#if monthOf(twin.date) === data.month}
								<button
									class="{button} bg-zinc-800 text-zinc-100 hover:bg-zinc-700"
									onclick={() => {
										open = twin.id;
										showExpense(twin.id);
									}}>Ver el otro</button
								>
							{:else}
								<a
									href="/gastos?mes={monthOf(twin.date)}&gasto={twin.id}"
									class="{button} bg-zinc-800 text-zinc-100 hover:bg-zinc-700">Ver el otro</a
								>
							{/if}
							{#if deleting === `repetido-${e.id}`}
								<form
									method="post"
									action="?mes={data.month}&/delete"
									use:enhance
									class="flex gap-2"
								>
									<input type="hidden" name="id" value={e.id} />
									<span class="py-1.5">¿Borrar este?</span>
									<button class="{button} bg-red-700 text-claro hover:bg-red-600">Sí</button>
									<button
										type="button"
										class="{button} hover:bg-zinc-800"
										onclick={() => (deleting = null)}>No</button
									>
								</form>
							{:else}
								<button
									class="{button} bg-zinc-800 text-zinc-100 hover:bg-zinc-700"
									onclick={() => (deleting = `repetido-${e.id}`)}>Borrar este</button
								>
							{/if}
							<form method="post" action="?mes={data.month}&/notRepeated" use:enhance>
								<input type="hidden" name="id" value={e.id} />
								<input type="hidden" name="other" value={twin.id} />
								<button class="{button} bg-zinc-800 text-zinc-100 hover:bg-zinc-700"
									>No es repetido</button
								>
							</form>
							<form method="post" action="?mes={data.month}&/quietNotice" use:enhance>
								<input type="hidden" name="kind" value="repetido" />
								<button class="{button} text-zinc-400 hover:bg-zinc-800"
									>No me lo vuelvas a decir</button
								>
							</form>
						</div>
					</div>
				{/if}
				{#if open === e.id}
					<div class="mb-3 rounded-md bg-zinc-900 p-3 text-sm">
						{#each data.merged.filter((m) => m.expenseId === e.id) as m (m.id)}
							<form
								method="post"
								action="?mes={data.month}&/split"
								use:enhance
								class="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-zinc-400"
							>
								<input type="hidden" name="id" value={m.id} />
								<span
									>Reúne {m.parts
										.map((p) => `«${p.text}» (${shortDay(p.date)}, ${euros(p.total)})`)
										.join(' y ')}.</span
								>
								<button class="text-amber-400 hover:underline"
									>{m.parts.length === 1 ? 'Separarlo' : 'Separarlos'}</button
								>
							</form>
						{/each}
						{#if e.bill}
							{@const b = e.bill}
							<p class="mb-2 text-zinc-300">
								{b.kind}, del {shortDay(b.periodStart)} al {shortDay(b.periodEnd)} ({billDays(b)} días){#if b.consumption}:
									<span class="font-semibold text-white tabular-nums"
										>{b.consumption.toLocaleString('es-ES')} {b.unit}</span
									>, {euros(Math.round(e.total / b.consumption))}/{b.unit} con todo{/if}
							</p>
						{/if}
						{#if e.lines.length}
							<ul class="mb-2">
								{#each e.lines as line, i (i)}
									{@const own = ownTagOf(data.own, line.text)}
									<li data-calc={line.text}>
										<!-- Its own tag (#459): for every line with this text, of any receipt. -->
										<button
											class="flex w-full justify-between gap-3 rounded text-left hover:bg-zinc-800"
											aria-expanded={tagging?.i === i}
											title="Etiqueta propia"
											onclick={() =>
												(tagging =
													tagging?.i === i
														? null
														: { i, tag: own ? String(own.id) : '', name: '' })}
										>
											<span class="min-w-0 truncate text-zinc-300"
												>{#if line.quantity !== null && line.quantity !== 1}<span
														class="text-zinc-500 tabular-nums"
														>{`${quantityText(line.quantity)} × `}</span
													>
												{/if}{line.text}
												{#if own}<span class="rounded bg-amber-900/60 px-1.5 text-xs text-amber-200"
														>{own.name}</span
													>{/if}
												<span class="text-xs text-zinc-500">· {line.tag}</span></span
											>
											<span class="shrink-0 tabular-nums">{euros(line.amount)}</span>
										</button>
										{#if tagging?.i === i}
											{@const t = tagging}
											<form
												method="post"
												action="?mes={data.month}&/tagLine"
												class="my-2 flex flex-wrap items-end gap-2 rounded-md bg-zinc-950 p-2"
												use:enhance={() =>
													async ({ result, update }) => {
														if (result.type === 'success') {
															tagging = null;
															problemAt = null;
														} else if (result.type === 'failure')
															problemAt = {
																at: e.id,
																text: String(result.data?.message ?? 'No se pudo guardar')
															};
														await update({ reset: false });
													}}
											>
												<input type="hidden" name="text" value={line.text} />
												<label class="flex flex-col gap-1 text-xs text-zinc-400">
													Etiqueta propia
													<select name="tag" bind:value={t.tag} class={field}>
														<option value="">Ninguna</option>
														{#each data.own.tags as tag (tag.id)}
															<option value={String(tag.id)}>{tag.name}</option>
														{/each}
														<option value="nueva">Nueva…</option>
													</select>
												</label>
												{#if t.tag === 'nueva'}
													<label class="flex min-w-40 flex-1 flex-col gap-1 text-xs text-zinc-400">
														Nombre
														<!-- svelte-ignore a11y_autofocus -->
														<input
															name="name"
															bind:value={t.name}
															maxlength="40"
															placeholder="Pan, Agua…"
															autofocus
															class="{field} w-full"
														/>
													</label>
												{/if}
												<button
													class="{button} bg-amber-600 font-semibold text-zinc-950 hover:bg-amber-500"
													>Guardar</button
												>
												<p class="w-full text-xs text-zinc-500">
													Para todas las líneas «{line.text}», de este ticket y de los demás.
												</p>
											</form>
										{/if}
									</li>
								{/each}
							</ul>
							{#if linesSum(e.lines) !== e.total}
								<p class="mb-2 text-xs text-amber-300">
									Las líneas suman {euros(linesSum(e.lines))}.
								</p>
							{/if}
						{/if}
						{#if (e.hasReceipt || e.source === 'banco') && !e.bill && !e.fixed && !data.merges[e.id]}
							<form
								method="post"
								action="?mes={data.month}&/merge"
								class="mb-2"
								bind:this={mergeForms[e.id]}
								use:enhance={() =>
									async ({ result, update }) => {
										problemAt =
											result.type === 'failure'
												? { at: e.id, text: String(result.data?.message ?? 'No se pudo juntar') }
												: null;
										byHandMerge = null;
										await update({ reset: false });
										await tick();
										void showExpense(e.id);
									}}
							>
								<input type="hidden" name="id" value={e.id} />
								{#each byHandMerge?.id === e.id ? byHandMerge.parts : [] as p (p.id)}
									<input type="hidden" name="juntar" value={p.id} />
								{/each}
								<Juntar
									day={e.date}
									total={e.total}
									except={e.id}
									onchosen={async (parts) => {
										byHandMerge = { id: e.id, parts };
										await tick();
										mergeForms[e.id]?.requestSubmit();
									}}
								/>
							</form>
						{/if}
						<div class="flex flex-wrap items-center gap-2">
							{#if e.hasReceipt}
								<a
									href="/gastos/ticket/{e.id}"
									target="_blank"
									class="{button} bg-zinc-800 hover:bg-zinc-700"
									>{e.bill ? 'Ver factura' : e.fixed ? 'Ver recibo' : 'Ver ticket'}</a
								>
							{/if}
							<!-- The month's receipt of a fixed one (#501): read, its amount and bill on it. -->
							{#if e.fixed}
								<label
									class={[
										`${button} cursor-pointer bg-zinc-800 hover:bg-zinc-700`,
										reading && 'pointer-events-none opacity-60'
									]}
								>
									{e.hasReceipt ? 'Cambiar el recibo' : '📎 Recibo'}
									<input
										type="file"
										accept="application/pdf,.pdf,image/*"
										class="hidden"
										onchange={(ev) => {
											const file = ev.currentTarget.files?.[0];
											ev.currentTarget.value = '';
											void readBill(file, e);
										}}
									/>
								</label>
								{#if e.hasReceipt}
									{#if deleting === `recibo-${e.id}`}
										<form
											method="post"
											action="?mes={data.month}&/dropReceipt"
											use:enhance={() =>
												async ({ update }) => {
													deleting = null;
													await update({ reset: false });
												}}
											class="flex gap-2"
										>
											<input type="hidden" name="id" value={e.id} />
											<span class="py-1.5">¿Quitar el recibo?</span>
											<button class="{button} bg-red-700 text-claro hover:bg-red-600">Sí</button>
											<button
												type="button"
												class="{button} hover:bg-zinc-800"
												onclick={() => (deleting = null)}>No</button
											>
										</form>
									{:else}
										<button
											class="{button} text-zinc-400 hover:bg-zinc-800"
											onclick={() => (deleting = `recibo-${e.id}`)}>Quitar el recibo</button
										>
									{/if}
								{/if}
							{/if}
							<button class="{button} bg-zinc-800 hover:bg-zinc-700" onclick={() => edit(e)}
								>Corregir</button
							>
							<!-- As in the form, without opening it to correct: «♥» only if it is this expense. -->
							{#if !e.bill}
								{@const placeFav = favoriteOf(data.favorites, e.store)}
								{@const fav = placeFav && isFavorite(e, placeFav) ? placeFav : null}
								<form
									method="post"
									action={`?mes=${data.month}&/${fav ? 'deleteFavorite' : 'saveFavorite'}`}
									use:enhance={() =>
										async ({ update }) =>
											update({ reset: false })}
								>
									{#if fav}
										<input type="hidden" name="id" value={fav.id} />
									{:else}
										<input
											type="hidden"
											name="favorite"
											value={JSON.stringify({
												store: e.store,
												category: e.category,
												total: e.total,
												lines: e.lines
											})}
										/>
									{/if}
									<button
										class="{button} flex items-center gap-1.5 bg-zinc-800 hover:bg-zinc-700"
										aria-pressed={!!fav}
									>
										<svg
											viewBox="0 0 24 24"
											class="h-4 w-4 {fav ? 'text-amber-400' : 'text-zinc-400'}"
											aria-hidden="true"
										>
											<path
												d="M12 20.5s-7.5-4.6-9.2-9.4C1.6 7.6 3.9 4.5 7.2 4.5c2 0 3.6 1.1 4.8 2.8 1.2-1.7 2.8-2.8 4.8-2.8 3.3 0 5.6 3.1 4.4 6.6-1.7 4.8-9.2 9.4-9.2 9.4Z"
												fill={fav ? 'currentColor' : 'none'}
												stroke="currentColor"
												stroke-width="2"
												stroke-linejoin="round"
											/>
										</svg>
										{fav ? 'Quitar de favoritos' : `Favorito${instead(placeFav)}`}
									</button>
								</form>
							{/if}
							{#if e.fixed}
								<span class="py-1.5 text-zinc-400">🔁 Fijo</span>
							{:else if making === e.id}
								<form
									method="post"
									action="?mes={data.month}&/makeRecurring"
									class="flex flex-wrap items-center gap-2"
									use:enhance={() =>
										async ({ result, update }) => {
											if (result.type === 'failure')
												problemAt = {
													at: e.id,
													text: String(result.data?.message ?? 'No se pudo hacer fijo')
												};
											else {
												making = null;
												problemAt = null;
											}
											await update({ reset: false });
										}}
								>
									<input type="hidden" name="id" value={e.id} />
									<span class="py-1.5"
										>🔁 Fijo, el día {Math.min(28, Number(e.date.slice(8, 10)))}:</span
									>
									{#each Object.entries(EVERY) as [value, { label }] (value)}
										<button name="every" {value} class="{button} bg-zinc-800 hover:bg-zinc-700"
											>Cada {label}</button
										>
									{/each}
									<button
										type="button"
										class="{button} hover:bg-zinc-800"
										onclick={() => (making = null)}>No</button
									>
								</form>
							{:else}
								<button
									class="{button} bg-zinc-800 hover:bg-zinc-700"
									onclick={() => (making = e.id)}>🔁 Hacer fijo</button
								>
							{/if}
							{#if deleting === `gasto-${e.id}`}
								<form
									method="post"
									action="?mes={data.month}&/delete"
									use:enhance
									class="flex gap-2"
								>
									<input type="hidden" name="id" value={e.id} />
									<span class="py-1.5">¿Borrarlo?</span>
									<button class="{button} bg-red-700 text-claro hover:bg-red-600">Sí</button>
									<button
										type="button"
										class="{button} hover:bg-zinc-800"
										onclick={() => (deleting = null)}>No</button
									>
								</form>
							{:else}
								<button
									class="{button} text-zinc-400 hover:bg-zinc-800"
									onclick={() => (deleting = `gasto-${e.id}`)}>Borrar</button
								>
							{/if}
						</div>
					</div>
				{/if}
			</li>
		{:else}
			<li class="py-4 text-zinc-400">Nada apuntado este mes.</li>
		{/each}
	</ul>
	{#if shownExpenses.length}
		<!-- What the ones in the list add up to, filtered or not, in the amounts' column. -->
		<p
			class="mb-10 flex items-baseline gap-3 border-t border-zinc-600 py-2"
			role="status"
			aria-live="polite"
		>
			<span class="min-w-0 flex-1 text-sm text-zinc-400"
				>{filtered ? `Total de los ${shownExpenses.length} filtrados` : 'Total'}</span
			>
			<span class="shrink-0 text-right text-lg font-semibold tabular-nums">{euros(shownTotal)}</span
			>
		</p>
	{/if}

	<section class="mb-10">
		<h2 class="mb-1 font-semibold">Fijos</h2>
		<p class="mb-3 text-sm text-zinc-400">
			De cada mes, de cada varios meses o de cada año: se apuntan solos el día que toca. Uno nuevo
			empieza la próxima vez que llegue su día. Uno ya apuntado se hace fijo con «🔁 Hacer fijo», al
			abrirlo.
		</p>
		<ul class="mb-3 divide-y divide-zinc-800">
			{#each data.recurring as r (r.id)}
				<li class="flex items-center gap-2 py-2 sm:gap-3" data-calc="{r.name} (fijo)">
					<!-- The day, and under it its month (or «al mes»): narrow, the phone needs the room. -->
					<span class="w-10 shrink-0 text-center leading-tight text-zinc-400">
						<span class="block text-base tabular-nums">{r.day}</span>
						<span class="block text-xs"
							>{EVERY[everyOf(r)].short || MONTH_NAMES[(r.month ?? 1) - 1]!.slice(0, 3)}</span
						>
					</span>
					<span class="min-w-0 flex-1">
						<span class="block truncate">{r.name}</span>
						<span class="block text-xs text-zinc-500"
							>{r.category}{r.every ? ` · ${monthsText(monthsOf(r))}` : ''}{r.paidFrom
								? ` · ${r.paidFrom}`
								: ''}</span
						>
					</span>
					<span class="shrink-0 text-right tabular-nums"
						>{euros(r.amount)}<span class="block text-xs text-zinc-500">{EVERY[everyOf(r)].by}</span
						></span
					>
					<button
						class="{button} shrink-0 px-2 text-zinc-400 hover:bg-zinc-800"
						aria-label="Cambiar {r.name}"
						title="Cambiar"
						onclick={() => openFixed({ ...r, amount: typed(r.amount) })}
					>
						<svg
							viewBox="0 0 24 24"
							class="h-5 w-5"
							fill="none"
							stroke="currentColor"
							stroke-width="2"
							stroke-linecap="round"
							stroke-linejoin="round"
							aria-hidden="true"
						>
							<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4Z" />
							<path d="m13.5 6.5 4 4" />
						</svg>
					</button>
					{#if deleting === `fijo-${r.id}`}
						<form
							method="post"
							action="?mes={data.month}&/deleteRecurring"
							use:enhance
							class="flex gap-1"
						>
							<input type="hidden" name="id" value={r.id} />
							<button class="{button} bg-red-700 text-claro hover:bg-red-600">Quitar</button>
							<button
								type="button"
								class="{button} hover:bg-zinc-800"
								onclick={() => (deleting = null)}>No</button
							>
						</form>
					{:else}
						<button
							class="{button} shrink-0 px-2 text-zinc-400 hover:bg-zinc-800"
							aria-label="Quitar {r.name}"
							onclick={() => (deleting = `fijo-${r.id}`)}>✕</button
						>
					{/if}
				</li>
			{/each}
		</ul>
		{#if fixed}
			{@const f = fixed}
			<form
				method="post"
				action="?mes={data.month}&/saveRecurring"
				bind:this={fixedForm}
				class="flex flex-wrap items-end gap-2 rounded-lg bg-zinc-900 p-3"
				use:enhance={({ cancel }) => {
					const missing = !f.name.trim()
						? 'Falta qué es'
						: !((parseEuros(f.amount) ?? 0) > 0)
							? 'Falta el importe, en euros: 12,30'
							: null;
					problemAt = missing ? { at: 'fijo', text: missing } : null;
					if (missing) return cancel();
					return async ({ result, update }) => {
						if (result.type === 'failure')
							problemAt = {
								at: 'fijo',
								text: String(result.data?.message ?? 'No se pudo guardar')
							};
						await update({ reset: false });
						if (result.type === 'success') closeFixed();
					};
				}}
			>
				{#if f.id}<input type="hidden" name="id" value={f.id} />{/if}
				<input type="hidden" name="amount" value={parseEuros(f.amount) ?? ''} />
				<label class="flex min-w-40 flex-1 flex-col gap-1 text-xs text-zinc-400">
					Qué
					<input
						name="name"
						bind:value={f.name}
						maxlength="120"
						class={field}
						placeholder="Alquiler"
					/>
				</label>
				<label class="flex flex-col gap-1 text-xs text-zinc-400">
					Categoría
					<select name="category" bind:value={f.category} class={field}>
						{#each EXPENSE_CATEGORIES as c (c)}
							<option value={c}>{c}</option>
						{/each}
					</select>
				</label>
				<label class="flex w-24 flex-col gap-1 text-xs text-zinc-400">
					Importe (€)
					<input bind:value={f.amount} inputmode="decimal" class="{field} text-right" />
				</label>
				<label class="flex w-20 flex-col gap-1 text-xs text-zinc-400">
					Día
					<input
						name="day"
						type="number"
						min="1"
						max="28"
						bind:value={f.day}
						class="{field} text-right"
					/>
				</label>
				<label class="flex flex-col gap-1 text-xs text-zinc-400">
					Cada
					<select
						name="every"
						value={everyOf(f)}
						onchange={(e) => {
							const often = e.currentTarget.value as Every;
							Object.assign(f, whenOf(often, f.month ?? Number(data.today.slice(5, 7))));
						}}
						class={field}
					>
						{#each Object.entries(EVERY) as [value, { label }] (value)}
							<option {value}>{label}</option>
						{/each}
					</select>
				</label>
				{#if f.month !== null}
					<label class="flex flex-col gap-1 text-xs text-zinc-400">
						{everyOf(f) === 'año' ? 'Mes' : 'Meses'}
						<select name="month" bind:value={f.month} class={field}>
							{#each MONTH_NAMES.slice(0, EVERY[everyOf(f)].months) as name, i (i)}
								<option value={i + 1}
									>{everyOf(f) === 'año'
										? name
										: monthsText(monthsOf({ month: i + 1, every: f.every }))}</option
								>
							{/each}
						</select>
					</label>
				{/if}
				<label class="flex min-w-40 flex-1 flex-col gap-1 text-xs text-zinc-400">
					Se paga desde (si quieres)
					<input
						name="paidFrom"
						bind:value={f.paidFrom}
						maxlength={MAX_ACCOUNT}
						list="cuentas"
						placeholder="Santander"
						class={field}
					/>
				</label>
				<datalist id="cuentas">
					{#each accounts as a (a)}<option value={a}></option>{/each}
				</datalist>
				<label class="flex flex-col gap-1 text-xs text-zinc-400">
					Avisar
					<select name="notice" value={f.notice ?? ''} class={field}>
						<option value="">Lo de siempre (Ajustes)</option>
						<option value={0}>No</option>
						{#each NOTICE_DAYS as n (n)}
							<option value={n}>{n === 1 ? 'El día antes' : `${n} días antes`}</option>
						{/each}
					</select>
				</label>
				<label class="flex items-center gap-2 py-1.5 text-xs text-zinc-400">
					<input
						type="checkbox"
						name="noticeAll"
						checked={f.noticeAll}
						class="rounded border-zinc-700 bg-zinc-950 text-amber-500"
					/>
					Avisar a los demás adultos
				</label>
				<button class="{button} bg-amber-500 font-semibold text-zinc-950 hover:bg-amber-400"
					>Guardar</button
				>
				<button type="button" class="{button} hover:bg-zinc-800" onclick={closeFixed}
					>Cancelar</button
				>
				{#if problemAt?.at === 'fijo'}
					<p
						class="w-full text-sm text-red-400"
						role="alert"
						{@attach (el) => el.scrollIntoView({ block: 'nearest', behavior: 'smooth' })}
					>
						{problemAt.text}
					</p>
				{/if}
			</form>
		{:else}
			<button
				class="text-sm text-amber-400 hover:underline"
				onclick={() =>
					openFixed({
						id: null,
						name: '',
						category: 'Facturas',
						amount: '',
						day: 1,
						month: null,
						every: null
					})}>+ Fijo</button
			>
		{/if}
	</section>
</div>
