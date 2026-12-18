// For lookups that scan all of Steam's modules (steam-classes.ts), which the dialogs and tiles ask
// for on every render. A found result is kept. A miss is only tried again after a few seconds:
// Steam may load a part's styles after our page first draws, and some Decky versions never list
// them, so trying on every render would scan dozens of times per draw.
export const RETRY_MS = 5000;

export function cachedLookup<T>(lookup: () => T | null, now: () => number = Date.now): () => T | null {
	let value: T | null = null;
	let triedAt = -Infinity;
	return () => {
		if (value !== null || now() - triedAt < RETRY_MS) return value;
		triedAt = now();
		value = lookup();
		return value;
	};
}
