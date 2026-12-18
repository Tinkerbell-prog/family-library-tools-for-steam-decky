// Steam's own library filters in Big Picture / Game Mode, which every library tab shares. The
// Family Library page and tab follow the ones that mean something for family games (Steam Deck
// compatibility, play state and players) and change them when they are changed here, so the
// filters stay the same everywhere in the library. Other library filters are left alone.
import type { DeckLevel } from './deck-compat';

export type PlayState = 'installed' | 'ready' | 'played' | 'never';
export type PlayerMode = 'single' | 'multi' | 'coop' | 'onecopy';
export type SteamFilters = { deck: DeckLevel; play: Set<PlayState>; players: Set<PlayerMode> };

/** Play states that rule each other out; any others can be combined, as in Steam's filters. */
export const PLAY_OPPOSITE: Record<PlayState, PlayState> = { installed: 'ready', ready: 'installed', played: 'never', never: 'played' };

// Steam's filter groups and option numbers (seen in the client, 2026-12).
const PLAY_GROUP = 1;
const FEATURE_GROUP = 2; // players and Steam Deck compatibility; a game must match every choice
const PLAY_OPTIONS: Record<PlayState, number> = { installed: 1, ready: 2, played: 3, never: 4 };
const PLAYER_OPTIONS: Record<PlayerMode, number> = { single: 7, multi: 8, coop: 9, onecopy: 27 };
const DECK_OPTIONS: Record<DeckLevel, number> = { verified: 12, playable: 13, untested: 14, all: 15 };

const keyOf = <K extends string>(map: Record<K, number>, value: number) =>
	(Object.keys(map) as K[]).find((k) => map[k] === value);

type SteamFilter = {
	m_filterSpec: { filterGroups: { rgOptions: number[] }[] };
	SelectOption(group: number, option: number, selected: boolean): void;
};

function steamFilter(): SteamFilter | null {
	try {
		const f = (globalThis as any).uiStore?.m_collectionsAppFilterGamepad;
		return f && Array.isArray(f.m_filterSpec?.filterGroups) && typeof f.SelectOption === 'function' ? f : null;
	} catch (_) {
		return null;
	}
}

/** Steam's current choices, or null where the client doesn't have its library filters. */
export function readSteamFilters(): SteamFilters | null {
	const f = steamFilter();
	if (!f) return null;
	try {
		const groups = f.m_filterSpec.filterGroups;
		const play = groups[PLAY_GROUP]?.rgOptions ?? [];
		const features = groups[FEATURE_GROUP]?.rgOptions ?? [];
		let deck: DeckLevel = 'all';
		const players = new Set<PlayerMode>();
		for (const o of features) {
			const level = keyOf(DECK_OPTIONS, o);
			if (level) deck = level;
			const mode = keyOf(PLAYER_OPTIONS, o);
			if (mode) players.add(mode);
		}
		return { deck, play: new Set(play.map((o) => keyOf(PLAY_OPTIONS, o)).filter((k): k is PlayState => !!k)), players };
	} catch (_) {
		return null;
	}
}

function select(group: number, option: number, selected: boolean) {
	try {
		steamFilter()?.SelectOption(group, option, selected);
	} catch (e) {
		console.warn('[Family Library Tools] Could not change the library filter', e);
	}
}

// Picks one option in a one-choice set. In case the client doesn't clear the others itself,
// whatever is still on afterwards is turned off here.
function selectOnly(group: number, option: number, all: Record<string, number>) {
	select(group, option, true);
	const others = new Set(Object.values(all).filter((o) => o !== option));
	const left = steamFilter()?.m_filterSpec.filterGroups[group]?.rgOptions ?? [];
	for (const o of [...left]) if (others.has(o)) select(group, o, false);
}

export function setSteamDeck(level: DeckLevel) {
	selectOnly(FEATURE_GROUP, DECK_OPTIONS[level], DECK_OPTIONS);
}

/** Check or uncheck a play state, unchecking the one it rules out. */
export function setSteamPlay(play: PlayState, on: boolean) {
	select(PLAY_GROUP, PLAY_OPTIONS[play], on);
	if (on && readSteamFilters()?.play.has(PLAY_OPPOSITE[play])) select(PLAY_GROUP, PLAY_OPTIONS[PLAY_OPPOSITE[play]], false);
}

export function setSteamPlayer(mode: PlayerMode, on: boolean) {
	select(FEATURE_GROUP, PLAYER_OPTIONS[mode], on);
}

const sameSet = <T,>(a: Set<T>, b: Set<T>) => a.size === b.size && [...a].every((v) => b.has(v));

/** True if both hold the same choices. */
export const sameFilters = (a: SteamFilters | null, b: SteamFilters | null) =>
	a === b ||
	(!!a && !!b && a.deck === b.deck && sameSet(a.play, b.play) && sameSet(a.players, b.players));

/**
 * Whether a game is installed on this device, or ready to play here (installed, or able to
 * stream from another of your computers), from the client's own app details.
 */
export function installState(appid: number): { installed: boolean; ready: boolean } {
	try {
		const o = (globalThis as any).appStore?.GetAppOverviewByAppID?.(appid);
		const installed = !!(o?.local_per_client_data?.installed ?? o?.installed);
		const ready = installed || !!o?.per_client_data?.some?.((c: any) => c?.installed);
		return { installed, ready };
	} catch (_) {
		return { installed: false, ready: false };
	}
}
