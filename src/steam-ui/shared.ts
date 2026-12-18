// Services shared by the Family Library page and the background loader, for the whole
// Steam session: one HTTP adapter, one family client and one size service, so every size
// lookup goes through the same throttle.
import { config, libraryTabHost, steamGet } from '../host';
import { createFamilyClient, createSizeService, mapSharedApp } from '../core/index.js';
import { createBackendAdapter } from './steam-http';
import { findClientSession } from './session';
import { loadSizeCache, sizeCacheSaver, clearSizeCache, dropClearedSizes } from './size-cache';
import { loadDeckCache, saveDeckCache } from './deck-cache';
import { createDeckCompatService } from './deck-compat';
import { createBackground } from './background';
import { createNewCount } from './new-count';
import { withMark } from './marks';
import { getSettings, loadSettings, setSettingDefaults, type SavedSettings, type SettingDefaults } from './settings';

// Saved through the host's plugin config, which reaches disk right away, unlike the client's
// localStorage.
const SETTINGS_KEY = 'settings';
const SIZES_CLEARED_KEY = 'sizesClearedAt';

export const http = createBackendAdapter(steamGet);
export const family = createFamilyClient(http);

let sizesClearedAt = 0;
let saveSizes = sizeCacheSaver();
let sizeService: ReturnType<typeof createSizeService> | null = null;

/** The current size service. Read it each time; clearing saved sizes replaces it. */
export const sizes = () =>
	(sizeService ??= createSizeService({ http, initial: dropClearedSizes(loadSizeCache(), sizesClearedAt), onChange: saveSizes }));

/** Forget every saved size and start over. Returns how many were saved. */
export function clearSavedSizes(): number {
	const count = Object.keys(sizes().entries()).length;
	saveSizes.close();
	clearSizeCache();
	sizesClearedAt = Date.now();
	const warn = (e: unknown) => console.warn('[Family Library Tools] Could not save when sizes were cleared', e);
	try {
		config.set(SIZES_CLEARED_KEY, sizesClearedAt).catch(warn);
	} catch (e) {
		warn(e);
	}
	saveSizes = sizeCacheSaver();
	sizeService = createSizeService({ http, onChange: saveSizes });
	return count;
}

let deckService: ReturnType<typeof createDeckCompatService> | null = null;

/** Steam Deck ratings, looked up many games at a time and saved for a week. */
export const deckCompat = () => (deckService ??= createDeckCompatService({ http, initial: loadDeckCache(), onChange: saveDeckCache }));

// "Since your last visit" and the new games count: dates per family group (Steam's newest
// latest-copy date seen), never a list of games. lastVisit moves on when the "since your last
// visit" line is dismissed; lastOpened whenever the page shows the games.
const LAST_VISIT_KEY = 'lastVisit';
const LAST_OPENED_KEY = 'lastOpened';
const marks: Record<string, Record<string, number>> = { [LAST_VISIT_KEY]: {}, [LAST_OPENED_KEY]: {} };

const readMark = (key: string, groupId: string): number => Number(marks[key][groupId]) || 0;

function writeMark(key: string, groupId: string, mark: number | null) {
	const next = withMark(marks[key], groupId, mark);
	if (!next) return;
	marks[key] = next;
	const warn = (e: unknown) => console.warn('[Family Library Tools] Could not save the last visit', e);
	try {
		config.set(key, marks[key]).catch(warn);
	} catch (e) {
		warn(e);
	}
}

/** When the family library was last seen, or 0 for the first visit. */
export const readLastVisit = (groupId: string): number => readMark(LAST_VISIT_KEY, groupId);

/** Remember what has been seen. Saving finishes in the background. Never throws. */
export const writeLastVisit = (groupId: string, mark: number | null) => writeMark(LAST_VISIT_KEY, groupId, mark);

/** The page showed the games up to this mark, so the new games count starts after it. */
export const writeLastOpened = (groupId: string, mark: number | null) => writeMark(LAST_OPENED_KEY, groupId, mark);

/** Where the new games count starts: the later of the two marks, or null before the first visit. */
export function readCountFrom(groupId: string): number | null {
	const visit = readMark(LAST_VISIT_KEY, groupId);
	return visit > 0 ? Math.max(visit, readMark(LAST_OPENED_KEY, groupId)) : null;
}

/**
 * Read the saved settings and when sizes were last cleared. Call once when the plugin loads,
 * before anything uses the settings or the size service.
 */
export async function init() {
	try {
		sizesClearedAt = Number(await config.get(SIZES_CLEARED_KEY)) || 0;
	} catch (_) {
		/* never cleared */
	}
	for (const key of [LAST_VISIT_KEY, LAST_OPENED_KEY]) {
		try {
			const saved = await config.get(key);
			if (saved && typeof saved === 'object' && !Array.isArray(saved)) marks[key] = { ...(saved as Record<string, number>) };
		} catch (_) {
			/* first visit */
		}
	}
	let defaults: SettingDefaults = { libraryTab: false };
	try {
		defaults = await libraryTabHost();
	} catch (_) {
		/* left off */
	}
	await loadSettings(
		{
			load: () => config.get(SETTINGS_KEY),
			save: (value: SavedSettings) => config.set(SETTINGS_KEY, value),
		},
		defaults,
	);
}

/** Asks the host again for its setting defaults, for example when the settings open. Never throws. */
export async function refreshSettingDefaults() {
	try {
		setSettingDefaults(await libraryTabHost());
	} catch (_) {
		/* keep the ones we have */
	}
}

export const background = createBackground({
	loadLibrary: (session) => family.loadLibrary(session),
	findSession: async () => (await findClientSession()).session,
	sizes,
	settings: () => getSettings(),
});

// A library loaded within the hour (startup, the page or a store page) will do, like the
// extension. Otherwise only the family group and its game list: no member names are needed.
const COUNT_LIBRARY_MAX_AGE_MS = 60 * 60_000;
export const newCount = createNewCount({
	findSession: async () => (await findClientSession()).session,
	loadApps: async (session) => {
		const lib = background.recent(session.steamid, COUNT_LIBRARY_MAX_AGE_MS) as any;
		if (lib?.groupId && Array.isArray(lib.apps)) return { groupId: String(lib.groupId), apps: lib.apps };
		const { groupId } = await family.getFamilyGroup(session);
		const apps = (await family.getSharedApps(session, groupId)).map((a: any) => mapSharedApp(a));
		return { groupId, apps };
	},
	readCountFrom,
	startCounting: writeLastVisit,
	settings: () => getSettings(),
});
