// Persists the core size service's cache in the Steam client's localStorage.
// Only app IDs, listed sizes, store categories and lookup times are stored; never anything about the account.

const KEY = 'family-library-tools:size-cache';

export type SizeEntries = Record<string, { gb: number | null; cats?: number[] | null; t: number }>;

type Storage = { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void };

function storage(): Storage | null {
	try {
		return globalThis.localStorage ?? null;
	} catch (_) {
		return null;
	}
}

export function loadSizeCache(store: Storage | null = storage()): SizeEntries {
	try {
		const parsed = JSON.parse(store?.getItem(KEY) || '{}');
		return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
	} catch (_) {
		return {};
	}
}

/**
 * Returns a debounced saver to pass as the size service's onChange. Call close() on it
 * before clearing the cache, so a save that is still pending can't bring old sizes back.
 */
export function sizeCacheSaver(store: Storage | null = storage(), delayMs = 500) {
	let timer: ReturnType<typeof setTimeout> | undefined;
	let closed = false;
	const save = (entries: SizeEntries) => {
		if (closed) return;
		clearTimeout(timer);
		timer = setTimeout(() => {
			try {
				store?.setItem(KEY, JSON.stringify(entries));
			} catch (_) {
				/* storage full or unavailable: sizes just get looked up again later */
			}
		}, delayMs);
	};
	save.close = () => {
		closed = true;
		clearTimeout(timer);
	};
	return save;
}

/** Forget every saved size. */
export function clearSizeCache(store: Storage | null = storage()) {
	try {
		store?.removeItem(KEY);
	} catch (_) {
		/* nothing to clear */
	}
}

/**
 * Leave out sizes looked up before the last Clear saved sizes. Clearing localStorage can be
 * lost if Steam quits right after, so the time of the clear is saved elsewhere and applied here.
 */
export function dropClearedSizes(entries: SizeEntries, clearedAt: number): SizeEntries {
	if (!(clearedAt > 0)) return entries;
	const out: SizeEntries = {};
	for (const [id, e] of Object.entries(entries)) if (e && typeof e.t === 'number' && e.t > clearedAt) out[id] = e;
	return out;
}
