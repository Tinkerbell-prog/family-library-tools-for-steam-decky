// Steam Deck compatibility, as the store rates it, for the Big Picture / Game Mode filter.
// Read from the store's item API (IStoreBrowseService/GetItems), which takes many games per
// request and needs no login. Ratings are public store data.
import { ApiError, RateLimitedError } from '../core/index.js';

/** 0 unknown (untested), 1 unsupported, 2 playable, 3 verified: Steam's own numbering. */
export type DeckCategory = 0 | 1 | 2 | 3;
export type DeckEntry = { c: DeckCategory; t: number };
export type DeckEntries = Record<string, DeckEntry>;
/**
 * Like Steam's Library Filters: Verified Only; Verified and Playable; Verified, Playable, and
 * Untested (everything except Unsupported); All Games.
 */
export type DeckLevel = 'all' | 'untested' | 'playable' | 'verified';

export const DECK_UNKNOWN = 0;
export const DECK_UNSUPPORTED = 1;
export const DECK_PLAYABLE = 2;
export const DECK_VERIFIED = 3;

export const DECK_TTL_MS = 7 * 24 * 60 * 60 * 1000; // ratings change now and then; re-check weekly
export const DECK_BATCH = 100; // games per request
export const DECK_REQUEST_GAP_MS = 1000;

const ITEMS_API = 'https://api.steampowered.com/IStoreBrowseService/GetItems/v1/';

/** The ratings each level keeps. 'all' keeps everything, rated or not. */
export const DECK_LEVELS: Record<Exclude<DeckLevel, 'all'>, DeckCategory[]> = {
	verified: [DECK_VERIFIED],
	playable: [DECK_VERIFIED, DECK_PLAYABLE],
	untested: [DECK_VERIFIED, DECK_PLAYABLE, DECK_UNKNOWN],
};

/** True if a rating passes a level. 'all' passes everything; otherwise a game not looked up yet never does. */
export function matchesDeck(cat: DeckCategory | undefined, level: DeckLevel = 'all'): boolean {
	if (level === 'all') return true;
	return cat !== undefined && DECK_LEVELS[level].includes(cat);
}

/** The GetItems URL for a list of appids. */
export function deckCompatUrl(appids: number[]): string {
	const input = {
		ids: appids.map((appid) => ({ appid: Number(appid) })),
		context: { language: 'english', country_code: 'US' },
		data_request: { include_platforms: true },
	};
	return `${ITEMS_API}?input_json=${encodeURIComponent(JSON.stringify(input))}`;
}

/**
 * Ratings from a GetItems response. Every asked-for game gets one; games the store doesn't know
 * (success 15) or hasn't rated count as unknown, as they do in Steam's library.
 */
export function parseDeckCompat(json: any, appids: number[]): Record<string, DeckCategory> {
	const out: Record<string, DeckCategory> = {};
	for (const id of appids) out[String(id)] = DECK_UNKNOWN;
	for (const item of json?.response?.store_items ?? []) {
		const id = String(item?.appid ?? item?.id ?? '');
		const c = Number(item?.platforms?.steam_deck_compat_category);
		if (id in out && item?.success === 1 && c >= 0 && c <= 3) out[id] = c as DeckCategory;
	}
	return out;
}

type Http = { fetchJson: (url: string) => Promise<any> };

/** Cached rating lookups, many games per request, one request at a time. */
export function createDeckCompatService({
	http,
	initial = {},
	onChange,
	batch = DECK_BATCH,
	gapMs = DECK_REQUEST_GAP_MS,
	ttlMs = DECK_TTL_MS,
	now = () => Date.now(),
	sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms)),
}: {
	http: Http;
	initial?: DeckEntries;
	onChange?: (entries: DeckEntries) => void;
	batch?: number;
	gapMs?: number;
	ttlMs?: number;
	now?: () => number;
	sleep?: (ms: number) => Promise<void>;
}) {
	const entries: DeckEntries = {};
	for (const [id, e] of Object.entries(initial || {})) {
		if (e && typeof e.t === 'number' && typeof e.c === 'number' && now() - e.t < ttlMs) entries[id] = e;
	}
	let last = 0;
	let queue: Promise<unknown> = Promise.resolve();

	/** The game's rating, or undefined if not looked up yet. */
	const categoryOf = (appid: number): DeckCategory | undefined => entries[String(appid)]?.c;

	/** The games among `appids` not looked up yet. */
	const missing = (appids: number[]): number[] => [...new Set(appids.map(Number))].filter((id) => categoryOf(id) === undefined);

	/** Look up every game not cached yet, a batch at a time. */
	function lookupMany(
		appids: number[],
		{ onProgress, cancelled }: { onProgress?: (done: number, total: number) => void; cancelled?: () => boolean } = {},
	): Promise<void> {
		const run = queue.then(async () => {
			const todo = missing(appids); // checked again here: an earlier call may have found some
			for (let i = 0; i < todo.length; i += batch) {
				if (cancelled?.()) return;
				const wait = last + gapMs - now();
				if (wait > 0) await sleep(wait);
				last = now();
				const ids = todo.slice(i, i + batch);
				let json;
				try {
					json = await http.fetchJson(deckCompatUrl(ids));
				} catch (e) {
					if (e instanceof ApiError && (e as any).status === 429) throw new RateLimitedError();
					throw e;
				}
				const t = now();
				for (const [id, c] of Object.entries(parseDeckCompat(json, ids))) entries[id] = { c, t };
				onChange?.({ ...entries });
				onProgress?.(Math.min(i + batch, todo.length), todo.length);
			}
		});
		queue = run.catch(() => {});
		return run;
	}

	return { categoryOf, missing, lookupMany, entries: () => ({ ...entries }) };
}
