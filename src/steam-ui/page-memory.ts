// What the Family Library page was showing, so coming back to it (for example with Back from a
// game's store page, which closes the page in Big Picture and Game Mode) finds it as it was: the
// same search, filters and sort, and the game that was opened. Kept in memory only, so it is gone
// when Steam restarts. Opening the page anew (the library button, the Quick Access menu, a game's
// menu) starts fresh; Big Picture's library tab keeps its own, like Steam's own tabs do.
// seq: the number of the request the page was opened with (currentRequest() in navigation.ts).

/** The page's search, filters and sort, as the page keeps them in its state. */
export type PageFilters = Record<string, unknown>;

type Kept = { seq: number; filters: PageFilters; openedAppid: number | null };

const kept: { page: Kept | null; tab: Kept | null } = { page: null, tab: null };
const slot = (embedded: boolean) => (embedded ? 'tab' : 'page');

// The page's memory is for the request it was opened with; the tab's lasts while Steam runs.
function current(embedded: boolean, seq: number): Kept | null {
	const k = kept[slot(embedded)];
	return k && (embedded || k.seq === seq) ? k : null;
}

/** What to restore when the page opens, or null to start fresh. */
export function keptPage(embedded: boolean, seq: number): { filters: PageFilters; openedAppid: number | null } | null {
	const k = current(embedded, seq);
	return k ? { filters: k.filters, openedAppid: k.openedAppid } : null;
}

/** Remember the page's search, filters and sort. */
export function keepFilters(embedded: boolean, seq: number, filters: PageFilters) {
	kept[slot(embedded)] = { seq, filters, openedAppid: current(embedded, seq)?.openedAppid ?? null };
}

/** Remember the game opened from the page, to highlight it on the way back. */
export function keepOpened(embedded: boolean, seq: number, appid: number) {
	const k = current(embedded, seq);
	if (k) k.openedAppid = appid;
	else kept[slot(embedded)] = { seq, filters: {}, openedAppid: appid };
}

/** Forget everything (for tests). */
export function forgetPages() {
	kept.page = kept.tab = null;
}
