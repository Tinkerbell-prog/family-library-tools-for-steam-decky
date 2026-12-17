// Opens the Family Library page, optionally searching for one game (used by the game context menu).
import { Navigation } from '../host';

export const PAGE_ROUTE = '/family-library';

export interface PageRequest {
	query: string;
	seq: number;
}

let pending: PageRequest = { query: '', seq: 0 };
const listeners = new Set<(req: PageRequest) => void>();

export function openFamilyLibrary(query = '') {
	pending = { query, seq: pending.seq + 1 };
	listeners.forEach((fn) => fn(pending));
	Navigation.Navigate(PAGE_ROUTE);
}

export const currentRequest = () => pending;

// Lets an open page pick up a new request (for example a second right-click while it is showing).
export function onRequest(fn: (req: PageRequest) => void): () => void {
	listeners.add(fn);
	return () => {
		listeners.delete(fn);
	};
}

/** Open a game's page in the Steam library (desktop or Big Picture). */
export function openLibraryApp(appid: number) {
	Navigation.Navigate(`/library/app/${appid}`);
}

// The controller buttons of Big Picture's Family Library tab. The tab's header lives outside the
// page, so the page registers what X (filter), Y (sort) and the menu button (options) do here.
type ButtonHandler = (evt?: Event) => void;
export const tabActions: { filter?: ButtonHandler; sort?: ButtonHandler; menu?: ButtonHandler } = {};
