// Copy counts for Steam's own family markers on store pages, answered for the store page script
// (store-page.ts). Like the browser extension: they use the plugin's one in-memory library
// (see background.ts) when it was loaded within the hour, by startup, the Family Library page or
// an earlier store page. Otherwise it is loaded and shared again, so browsing the store loads it at
// most once an hour, and pages asking at once share one load. Signed out, an expired login, not in a family or offline: the answer is null, and the
// store page adds nothing.
import { familyStatusFor, familyBadgeText, bundleBadge } from '../core/index.js';
import type { FamilyLibrary } from '../core/family-api.js';
import type { Session } from './session';

export const STORE_LIBRARY_MAX_AGE_MS = 60 * 60_000;
const MAX_ITEMS = 50;
const MAX_ARG_LENGTH = 50_000;
const MAX_OPTIONS = 30;

export type FamilyStatusReply = { text: string; copies: number; owners: string[]; excluded: boolean } | null;
export type BundleReply = { tag: string; lines: string[] } | null;
/**
 * Per purchase option: the lines for its bar and how many of its items the family library
 * doesn't list (DLC, or games nobody in the family has), or null for no bar.
 */
export type OptionBar = { lines: string[]; missing: number };
export type OptionsReply = Array<OptionBar | null>;

const cleanItems = (items: unknown[]) =>
	items
		.filter((i: any) => /^\d+$/.test(String(i?.appid)))
		.slice(0, MAX_ITEMS)
		.map((i: any) => ({ appid: Number(i.appid), name: String(i?.name ?? '').slice(0, 200) }));

export function createStoreStatus(deps: {
	/** The signed-in account's SteamID, or null. Cheap: read before any cookie. */
	steamId(): string | null;
	/** The full session (reads the login cookie). Only called when the library has to load. */
	findSession(): Promise<Session | null>;
	loadLibrary(session: Session): Promise<FamilyLibrary>;
	/** The shared library for this account if loaded within maxAgeMs, else null. */
	recent(steamid: string, maxAgeMs: number): FamilyLibrary | null;
	/** Share a library just loaded. */
	remember(steamid: string, lib: FamilyLibrary): void;
}) {
	let loading: { steamid: string; promise: Promise<FamilyLibrary | null> } | null = null;

	// The shared library is checked by SteamID first, so a store page reads the login cookie only
	// when the library has to load, and pages asking at once share that one read and load.
	async function library(): Promise<FamilyLibrary | null> {
		const steamid = deps.steamId();
		if (!steamid) return null;
		const recent = deps.recent(steamid, STORE_LIBRARY_MAX_AGE_MS);
		if (recent) return recent;
		if (loading?.steamid !== steamid) {
			const promise = (async () => {
				const session = await deps.findSession();
				if (!session) return null;
				const lib = await deps.loadLibrary(session);
				deps.remember(session.steamid, lib);
				return lib;
			})();
			const entry = { steamid, promise };
			loading = entry;
			const done = () => {
				if (loading === entry) loading = null;
			};
			promise.then(done, done);
		}
		return loading!.promise;
	}

	const api = {
		/** What to add to Steam's family banner for this game, or null for nothing. */
		async familyStatus(appid: unknown): Promise<FamilyStatusReply> {
			if (!/^\d+$/.test(String(appid))) return null;
			try {
				const status = familyStatusFor(await library(), String(appid));
				const text = familyBadgeText(status);
				return status && text ? { text, copies: status.copies, owners: status.owners, excluded: status.excluded } : null;
			} catch (_) {
				return null;
			}
		},
		/** The copy range and one tooltip line per item for a purchase box's family tag, or null. */
		async bundleStatus(items: unknown): Promise<BundleReply> {
			if (!Array.isArray(items)) return null;
			const clean = cleanItems(items);
			if (clean.length < 2) return null;
			try {
				return bundleBadge(await library(), clean);
			} catch (_) {
				return null;
			}
		},
		/**
		 * Big Picture's purchase options, all in one answer (one library lookup, one call). Each
		 * option is the list of items it shows, one entry per item: Big Picture gives a DLC its
		 * game's app ID, so an ID can repeat, and each repeat is an item the family library doesn't
		 * list. A single item gets its copy count and owners; several get one line per family game
		 * ("Name: 2 copies (Ana, Ben)") and a count of the rest. Null where the family has none.
		 */
		async optionsStatus(options: unknown): Promise<OptionsReply> {
			if (!Array.isArray(options)) return [];
			const list = options.slice(0, MAX_OPTIONS).map((o) => (Array.isArray(o) ? cleanItems(o) : []));
			let lib: FamilyLibrary | null;
			try {
				lib = await library();
			} catch (_) {
				return list.map((): null => null);
			}
			return list.map((items): OptionBar | null => {
				if (items.length === 1) {
					const text = familyBadgeText(familyStatusFor(lib, items[0].appid));
					return text ? { lines: [text], missing: 0 } : null;
				}
				const lines: string[] = [];
				const seen = new Set<number>();
				for (const item of items) {
					if (seen.has(item.appid)) continue;
					seen.add(item.appid);
					const status = familyStatusFor(lib, item.appid);
					const text = familyBadgeText(status);
					if (text) lines.push(`${status!.name || item.name || `App ${item.appid}`}: ${text}`);
				}
				return lines.length ? { lines, missing: items.length - lines.length } : null;
			});
		},
	};

	const decodeArg = (encoded: string): unknown => {
		try {
			if (typeof encoded === 'string' && encoded.length <= MAX_ARG_LENGTH) return JSON.parse(decodeURIComponent(encoded));
		} catch (_) {
			/* not a list: nothing */
		}
		return null;
	};

	// The store page calls these through Millennium, which passes only plain values both ways and
	// garbles non-ASCII text in both directions. So the items come in, and the answers go back, as
	// URL-encoded JSON ("null" for nothing).
	return {
		...api,
		async familyStatusJson(appid: string): Promise<string> {
			return encodeURIComponent(JSON.stringify(await api.familyStatus(appid)));
		},
		async bundleStatusJson(encodedItems: string): Promise<string> {
			return encodeURIComponent(JSON.stringify(await api.bundleStatus(decodeArg(encodedItems))));
		},
		async optionsStatusJson(encodedOptions: string): Promise<string> {
			return encodeURIComponent(JSON.stringify(await api.optionsStatus(decodeArg(encodedOptions))));
		},
	};
}
