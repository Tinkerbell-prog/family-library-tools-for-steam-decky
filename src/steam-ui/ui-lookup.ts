// Waits for a part of Steam's UI to appear, then patches it. Finding it means walking the whole
// React tree, so the walks only happen on the pages where it can be: the page address is cheap to
// read and is checked often, and each visit to a matching page gets a limited number of walks,
// quick at first, then slower. If the address can't be read (for example after a Steam update),
// it falls back to looking at a slowing pace.
// Kept free of Steam and React imports so it can be unit tested.

// How often to look for a part of Steam's UI that isn't on screen yet. Each look walks the whole
// React tree, so it starts quick, slows down step by step, and after `slowAfter` misses (for
// example when a Steam update moved things) drops to one look every `slowMs`.
export interface RetryPlan {
	fastMs: number;
	fastTries: number;
	maxMs: number;
	slowAfter: number;
	slowMs: number;
}

// The wait after the `misses`th look that found nothing (counting from 1).
export function retryDelay(misses: number, plan: RetryPlan): number {
	if (misses >= plan.slowAfter) return plan.slowMs;
	if (misses <= plan.fastTries) return plan.fastMs;
	return Math.min(plan.maxMs, Math.round(plan.fastMs * 1.5 ** (misses - plan.fastTries)));
}

export interface LookupOptions {
	// The current page address, '' when the window isn't open, or null when it can't be read.
	where(): string | null;
	// Whether the UI being looked for can be on this page.
	wanted(path: string): boolean;
	// Looks for the UI and patches it. Returns true once done for good.
	scan(): boolean;
	// Without an address: whether looking makes sense right now (checked every pollMs).
	ready?(): boolean;
	pollMs: number;
	// Each visit: how many walks, and the wait after each one that finds nothing.
	visitTries: number;
	visit: RetryPlan;
	fallback: RetryPlan;
	// Called once, the first time a visit or the fallback runs out of tries.
	onMissing(): void;
	onError(e: unknown): void;
}

export interface Lookup {
	// Starts over at once, as if no page had been visited yet.
	reset(): void;
	stop(): void;
}

export function startLookup(o: LookupOptions): Lookup {
	let stopped = false;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let lastPath: string | null | undefined;
	let visitTries = 0;
	let nextWalk = 0;
	let misses = 0;
	let warned = false;
	const missing = () => {
		if (!warned) o.onMissing();
		warned = true;
	};
	const later = (ms: number) => {
		timer = setTimeout(tick, ms);
	};

	// Returns true when the UI is patched or the lookup has to stop.
	const attempt = (): boolean => {
		try {
			return o.scan();
		} catch (e) {
			o.onError(e);
			return true;
		}
	};

	function tick() {
		if (stopped) return;
		let path: string | null;
		try {
			path = o.where();
		} catch {
			path = null;
		}

		if (path === null) {
			lastPath = null;
			if (o.ready && !o.ready()) return later(o.pollMs);
			if (attempt()) return void (stopped = true);
			misses++;
			if (misses === o.fallback.slowAfter) missing();
			return later(retryDelay(misses, o.fallback));
		}

		if (path !== lastPath) {
			lastPath = path;
			visitTries = 0;
			nextWalk = 0;
		}
		if (o.wanted(path) && visitTries < o.visitTries && Date.now() >= nextWalk) {
			visitTries++;
			if (attempt()) return void (stopped = true);
			if (visitTries === o.visitTries) missing();
			nextWalk = Date.now() + retryDelay(visitTries, o.visit);
		}
		later(o.pollMs);
	}

	tick();
	return {
		reset() {
			if (stopped) return;
			lastPath = undefined;
			misses = 0;
			clearTimeout(timer);
			later(0);
		},
		stop() {
			stopped = true;
			clearTimeout(timer);
		},
	};
}

// The address of Steam's main window, from Steam's window store: the desktop window's, or with
// gamepad set, Big Picture's. '' when that window isn't open; null when it can't be read.
export function steamWindowPath(gamepad: boolean): string | null {
	const store = (globalThis as any).SteamUIStore?.WindowStore;
	if (!store) return null;
	const bpm = store.GamepadUIMainWindowInstance;
	// In Big Picture, Steam reports the Big Picture window as the main window too.
	const win = gamepad ? bpm : bpm ? null : store.MainWindowInstance;
	if (!win) return '';
	const path = win.m_history?.location?.pathname;
	return typeof path === 'string' ? path : null;
}

// Big Picture shows its library tabs at /library; Home (/library/home) and game pages
// (/library/app/...) are under the same address but have no tabs.
export const isGamepadLibraryPath = (path: string) =>
	path === '/library' || (path.startsWith('/library/') && !/^\/library\/(home|app)(\/|$)/.test(path));

// The desktop library sidebar is on every library page.
export const isDesktopLibraryPath = (path: string) => path === '/library' || path.startsWith('/library/');
