import type { Recipe } from 'comun/recipe.ts';
import type { Block } from '#lib/blocks.ts';
import type { Cita } from '#lib/cita.ts';
import type { ErrandChangeCard, PlanCard } from '#lib/encargos.ts';
import type { PlugPauseCard, PlugSkipCard } from '#lib/plug-pause.ts';
import type { OrderCard } from '#lib/order-said.ts';
import type { SourceCard } from '#lib/pizca/source.ts';
import type { TripCard } from '#lib/trip-card.ts';
import type { WishCard } from '#lib/wishes.ts';

/**
 * «Preguntar» (#470): what each answer of the chat brings besides its words, as the page shows
 * them. The AI only proposes; nothing is saved until the person taps it.
 */

/** Things to buy: each with its check; `added`, what went onto the list (null, not yet). */
export interface ShoppingCard {
	kind: 'compra';
	items: string[];
	added: string[] | null;
}

/** A recipe written for them: `savedId`, its number in the recipe book once saved. */
export interface RecipeCard {
	kind: 'receta';
	recipe: Recipe;
	savedId: number | null;
}

/**
 * A page of Seilide, already filtered (#504 phase 3): beside the panel, it opens by itself in the
 * main part; elsewhere, a tap opens it.
 */
export interface PageCard {
	kind: 'pagina';
	href: string;
	label: string;
}

/** A chart or other block (#504 phase 3), with the figures it had when it was made. */
export interface BlockCard {
	kind: 'bloque';
	block: Block;
}

/** A report made from the chat (#505), kept in Preguntar → Informes: a tap opens it. */
export interface ReportCard {
	kind: 'informe';
	id: number;
	title: string;
	from: string;
	to: string;
}

/** A plan to propose in Mensajes (#555): only made in its panel, to send. */
export interface EventCard extends Cita {
	kind: 'cita';
}

/** A place the person kept (#151), to send in Mensajes (#555): only made in its panel. */
export interface PlaceCard {
	kind: 'sitio';
	name: string;
	lat: number;
	lon: number;
	address: string | null;
}

/** A page found on the internet. */
export interface WebSource {
	url: string;
	title: string;
}

/** A search on the internet: what left Seilide, as it was asked, and where the answer came from. */
export interface WebCard {
	kind: 'busqueda';
	query: string;
	sources: WebSource[];
}

export type ChatCard =
	| ShoppingCard
	| RecipeCard
	| PageCard
	| BlockCard
	| ReportCard
	| EventCard
	| PlaceCard
	| PlanCard
	| ErrandChangeCard
	| PlugPauseCard
	| PlugSkipCard
	| WishCard
	| TripCard
	| OrderCard
	| SourceCard
	| WebCard
	| UsedCard
	| CancelledCard;

/**
 * What an answer looked at (the family's data, the order's sources), said under it in small: what
 * comes from data and what from the AI's memory. Not a card to act on.
 */
/** On a question stopped before its answer («Parar», #711): it has none. */
export interface CancelledCard {
	kind: 'cancelada';
}

export interface UsedCard {
	kind: 'consultas';
	items: string[];
	/** The Pizca of each order that only told something (#711): with no card, its code here. */
	code?: string[];
	/** What the answer cost in the AI, in dollars (OpenRouter's), all its calls together. */
	cost?: number;
	/** The model that answered (its last call): «anthropic/claude-haiku-5.5». */
	model?: string;
	/** It went up to a more able model on its way (by itself, or as asked by the quick one). */
	raised?: boolean;
	/** Answered by the quick model with a more able one there: «Pensar más» asks it again with it. */
	more?: boolean;
	/**
	 * Answered from the family's sources (an order), with searching on and nothing searched: «Buscar
	 * en la web» asks for it, in case the person wants more.
	 */
	web?: boolean;
}

/** A model's id as said under the box and the answer: «Haiku 5.5», «Sonnet 5.5», else its name. */
export function modelLabel(id: string) {
	const name = id.split('/').pop() ?? id;
	const m = /^claude-(haiku|sonnet|opus|fable)-(.+)$/.exec(name);
	return m ? `${m[1]![0]!.toUpperCase()}${m[1]!.slice(1)} ${m[2]}` : name;
}

export interface ChatMessage {
	id: number;
	role: 'user' | 'assistant';
	text: string;
	cards: ChatCard[];
	createdAt: Date;
}

/** The messages sent with each question: enough to follow the thread, not a whole month. */
export const CHAT_HISTORY = 20;
/**
 * Of those, only the last hours': one conversation for every page, and a question today is not
 * read in the light of yesterday's in another section. The person still sees the whole month.
 */
export const CHAT_CONTEXT_MS = 2 * 60 * 60_000;

/**
 * Where the AI starts reading the chat at `now`: the index of the first message it is sent with
 * the next question (the last CHAT_HISTORY, of the last CHAT_CONTEXT_MS). Its length, none.
 */
export function firstRead(messages: Pick<ChatMessage, 'createdAt'>[], now = Date.now()) {
	let i = Math.max(0, messages.length - CHAT_HISTORY);
	while (i < messages.length && now - new Date(messages[i]!.createdAt).getTime() >= CHAT_CONTEXT_MS)
		i++;
	return i;
}

/** A question, not a letter. */
export const MAX_CHAT_QUESTION = 2_000;
/** Searches on the internet for one question, at most. */
export const MAX_WEB_SEARCHES = 3;
/** What is searched, this long at most. */
export const MAX_WEB_QUERY = 300;
/** Items in a card: more than this is not a list to tick. */
export const MAX_CARD_ITEMS = 30;
