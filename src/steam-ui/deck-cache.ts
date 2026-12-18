// Persists Steam Deck ratings in the Steam client's localStorage: app IDs, ratings and lookup
// times only. They are public store data, kept a week (see deck-compat.ts).
import type { DeckEntries } from './deck-compat';

const KEY = 'family-library-tools:deck-compat';

function storage(): Storage | null {
	try {
		return globalThis.localStorage ?? null;
	} catch (_) {
		return null;
	}
}

export function loadDeckCache(): DeckEntries {
	try {
		const parsed = JSON.parse(storage()?.getItem(KEY) || '{}');
		return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
	} catch (_) {
		return {};
	}
}

export function saveDeckCache(entries: DeckEntries) {
	try {
		storage()?.setItem(KEY, JSON.stringify(entries));
	} catch (_) {
		/* storage full or unavailable: ratings just get looked up again later */
	}
}
