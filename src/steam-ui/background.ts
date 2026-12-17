// Optional background loading, off unless turned on in the plugin's settings.
//
// - Library at startup: shortly after Steam starts, load the family library and keep it in
//   memory, so the Family Library page opens instantly. Never written to disk; it is gone
//   when Steam closes.
// - Background sizes: about a minute after Steam starts, look up missing install sizes for
//   that library, most copies first, at about 10 a minute. It uses the same size service as
//   the page, so both share one throttle, and it steps aside while the page is loading sizes
//   or picking a game. It stops once every game is cached.
//
// This module also holds the plugin's one in-memory copy of the family library, whichever part of
// the plugin loaded it (startup, the Family Library page or a store page), so the others can reuse
// it instead of loading their own. It is never written to disk.
//
// The plugin's frontend stays loaded for the whole Steam session, so this is a plain loop.
import { sizePrefetchOrder, RateLimitedError, NotInFamilyError } from '../core/index.js';
import type { Settings } from './settings';

type Session = { steamid: string; token: string };
type Library = { apps: Array<{ appid: number; name: string; copies: number }> } & Record<string, any>;
type SizeService = {
	known(appid: number): { gb: number | null; t: number } | undefined;
	lookup(appid: number): Promise<unknown>;
};

export const TIMING = {
	startupMs: 20_000, // wait before loading the library, so Steam can finish starting
	sizesStartMs: 60_000, // earliest start for size lookups, counted from plugin load
	libraryRetryMs: [30_000, 60_000, 120_000, 300_000], // then give up until the page loads it
	sizeGapMs: 6_000, // about 10 lookups a minute, a quarter of Steam's limit
	pageBusyCheckMs: 5_000,
	rateLimitPauseMs: 15 * 60_000,
	errorRetryMs: 60_000,
};

export function createBackground(deps: {
	loadLibrary(session: Session): Promise<Library>;
	findSession(): Promise<Session | null>;
	sizes(): SizeService; // a getter: the service is replaced when saved sizes are cleared
	settings(): Settings;
	wait?: (ms: number) => Promise<void>;
	now?: () => number;
	timing?: Partial<typeof TIMING>;
}) {
	const wait = deps.wait ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
	const now = deps.now ?? (() => Date.now());
	const t = { ...TIMING, ...deps.timing };
	const loadedAt = now();

	let held: { steamid: string; lib: Library; at: number } | null = null;
	let gen = 0; // bumped to stop the running loop
	let activeGen: number | null = null;
	let pageBusy = 0;
	const sizeListeners = new Set<() => void>();

	const stopped = (g: number) => g !== gen;

	async function loadLibraryWithRetries(g: number): Promise<boolean> {
		for (let attempt = 0; ; attempt++) {
			if (stopped(g)) return false;
			try {
				const session = await deps.findSession();
				if (session) {
					const lib = await deps.loadLibrary(session);
					if (stopped(g)) return false;
					held = { steamid: session.steamid, lib, at: now() };
					return true;
				}
			} catch (e) {
				// Not in a family: nothing to load. An expired login or a network blip may
				// clear up once Steam has finished starting, so those are retried.
				if (e instanceof NotInFamilyError) return false;
			}
			if (attempt >= t.libraryRetryMs.length) return false;
			await wait(t.libraryRetryMs[attempt]);
		}
	}

	async function lookUpSizes(g: number) {
		const untilStart = loadedAt + t.sizesStartMs - now();
		if (untilStart > 0) await wait(untilStart);
		while (!stopped(g) && deps.settings().backgroundSizes && held) {
			if (pageBusy > 0) {
				await wait(t.pageBusyCheckMs);
				continue;
			}
			const sizes = deps.sizes();
			const next = sizePrefetchOrder(held.lib.apps, (id: number) => sizes.known(id))[0];
			if (next === undefined) return; // every game is cached
			try {
				await sizes.lookup(next);
				sizeListeners.forEach((fn) => fn());
			} catch (e) {
				await wait(e instanceof RateLimitedError ? t.rateLimitPauseMs : t.errorRetryMs);
				continue;
			}
			await wait(t.sizeGapMs);
		}
	}

	async function run(g: number, delayMs: number) {
		try {
			if (!held) {
				if (delayMs > 0) await wait(delayMs);
				if (!(await loadLibraryWithRetries(g))) return;
			}
			await lookUpSizes(g);
		} finally {
			if (activeGen === g) activeGen = null;
		}
	}

	function stop() {
		gen++;
	}

	/** Start, continue or stop background work to match the settings. */
	function apply({ delayMs = 0 } = {}) {
		if (!deps.settings().backgroundLibrary) {
			// The library stays for store pages, which reuse it for an hour; the page won't open with it.
			stop();
			return;
		}
		if (activeGen === gen) return; // already running
		activeGen = gen;
		void run(gen, delayMs);
	}

	return {
		/** Called once when the plugin loads. */
		startup() {
			apply({ delayMs: t.startupMs });
		},
		apply,
		/** Stop everything and forget the library (plugin unloading). */
		dispose() {
			stop();
			held = null;
		},
		/** The library kept for the page to open with (the startup setting), if there is one. */
		library(steamid: string): Library | null {
			return deps.settings().backgroundLibrary && held?.steamid === steamid ? held.lib : null;
		},
		/** The library for this account if it was loaded within maxAgeMs, whatever the settings. */
		recent(steamid: string, maxAgeMs: number): Library | null {
			return held?.steamid === steamid && now() - held.at < maxAgeMs ? held.lib : null;
		},
		/** A library was loaded for this account: keep it for the others, and size it in the background. */
		remember(steamid: string, lib: Library) {
			held = { steamid, lib, at: now() };
			if (deps.settings().backgroundLibrary) apply();
		},
		/** Called after each size found in the background, so an open page can show it. */
		onSize(fn: () => void): () => void {
			sizeListeners.add(fn);
			return () => {
				sizeListeners.delete(fn);
			};
		},
		/** The page is looking sizes up itself: pause background lookups until it is done. */
		pageLookups(): () => void {
			pageBusy++;
			let done = false;
			return () => {
				if (!done) pageBusy--;
				done = true;
			};
		},
	};
}

export type Background = ReturnType<typeof createBackground>;
