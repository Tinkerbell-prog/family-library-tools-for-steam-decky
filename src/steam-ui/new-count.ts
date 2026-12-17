// The count of new family games on the library's Family Library button and Big Picture tab.
// Off unless turned on in the plugin's settings. When on, it reads the family's game list (two
// small requests to Steam) as soon as Steam starts and every 6 hours after that, and counts the
// games that joined since the page last showed them. Opening the page clears it. While Steam is
// still signing in, it tries again a few seconds later.
//
// The count starts from the later of two saved dates per family group: the "since your last
// visit" date, and the newest date the page has shown. Before the first visit it only saves the
// starting date, so nobody gets "400 new games".
import { newSince, seenMark, NotInFamilyError } from '../core/index.js';
import type { FamilyApp } from '../core/family-api.js';
import type { Settings } from './settings';

type Session = { steamid: string; token: string };

export const COUNT_TIMING = {
	startupMs: 2_000, // a moment for the plugin to finish loading
	periodMs: 6 * 60 * 60_000,
	// Signed out, login not ready yet, or a network blip: try again soon a few times, since
	// Steam may still be signing in, then every 30 minutes.
	quickRetryMs: [3_000, 5_000, 10_000, 20_000, 40_000],
	retryMs: 30 * 60_000,
};

export function createNewCount(deps: {
	findSession(): Promise<Session | null>;
	loadApps(session: Session): Promise<{ groupId: string; apps: FamilyApp[] }>;
	readCountFrom(groupId: string): number | null; // null before the first visit
	startCounting(groupId: string, mark: number): void;
	settings(): Settings;
	wait?: (ms: number) => Promise<void>;
	now?: () => number;
	timing?: Partial<typeof COUNT_TIMING>;
}) {
	const wait = deps.wait ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
	const now = deps.now ?? (() => Date.now());
	const t = { ...COUNT_TIMING, ...deps.timing };

	let count = 0;
	let gen = 0; // bumped to stop the running loop
	let activeGen: number | null = null;
	const listeners = new Set<(n: number) => void>();

	const set = (n: number) => {
		if (n === count) return;
		count = n;
		listeners.forEach((fn) => fn(n));
	};
	const stopped = (g: number) => g !== gen;

	let failures = 0; // in a row
	const retry = () => t.quickRetryMs[failures++] ?? t.retryMs;

	/** One check. Returns how long to wait before the next one. */
	async function check(g: number): Promise<number> {
		try {
			const session = await deps.findSession();
			if (!session) return retry();
			const { groupId, apps } = await deps.loadApps(session);
			if (stopped(g)) return 0;
			const from = deps.readCountFrom(groupId);
			if (from === null) {
				deps.startCounting(groupId, seenMark(apps) ?? now());
				set(0);
			} else {
				set(newSince(apps, from).length);
			}
			failures = 0;
			return t.periodMs;
		} catch (e) {
			if (e instanceof NotInFamilyError) {
				set(0);
				failures = 0;
				return t.periodMs;
			}
			return retry();
		}
	}

	async function run(g: number, delayMs: number) {
		try {
			if (delayMs > 0) await wait(delayMs);
			while (!stopped(g)) {
				const next = await check(g);
				if (stopped(g)) return;
				await wait(next);
			}
		} finally {
			if (activeGen === g) activeGen = null;
		}
	}

	/** Start or stop checking to match the settings. */
	function apply({ delayMs = 0 } = {}) {
		if (!deps.settings().newCount) {
			gen++;
			set(0);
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
		/** Stop checking (plugin unloading). */
		dispose() {
			gen++;
			set(0);
		},
		/** The page showed the family's games: they no longer count as new. */
		pageShowed() {
			set(0);
		},
		count: () => count,
		/** Called with the new count whenever it changes. */
		subscribe(fn: (n: number) => void): () => void {
			listeners.add(fn);
			return () => {
				listeners.delete(fn);
			};
		},
	};
}

export type NewCount = ReturnType<typeof createNewCount>;

/** The count as shown: blank for none, "99+" past 99. */
export const countText = (n: number) => (n <= 0 ? '' : n > 99 ? '99+' : String(n));
