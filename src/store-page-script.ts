// The store page script on Decky. It runs inside Steam's store pages, in a script world of its own
// (see store-pages.ts), and starts the shared page code (steam-ui/store-page.ts). Questions go out
// through the __fltAsk binding, which only this world has, and answers come back through
// __fltReply. rollup.config.js bundles this file on its own and gives it to store-pages.ts as text.
import { startStorePage, type BundleReply, type FamilyStatusReply, type OptionBar, type StoreItem } from './steam-ui/store-page';

const ASK_TIMEOUT_MS = 60_000; // the first question can wait for the whole family library to load
// On a newly loaded page this script can run before the client adds the binding to its world.
const BINDING_WAIT_MS = 5_000;
const BINDING_POLL_MS = 100;
const world = globalThis as any;
const LOG = '[Family Library Tools]';

const STARTED_MARK = 'data-flt-store'; // on the page itself, which every script world shares

function start() {
	// The plugin may run this script more than once on a page, each time in a world of its own.
	const root = document.documentElement;
	if (!root || root.hasAttribute(STARTED_MARK)) return;
	root.setAttribute(STARTED_MARK, '');
	const waiting = new Map<number, (answer: unknown) => void>();
	let nextId = 0;

	world.__fltReply = (id: number, json: string) => {
		const done = waiting.get(id);
		if (!done) return;
		waiting.delete(id);
		try {
			done(JSON.parse(json));
		} catch (_) {
			done(null);
		}
	};

	const bindingReady = (async () => {
		for (let waited = 0; typeof world.__fltAsk !== 'function'; waited += BINDING_POLL_MS) {
			if (waited >= BINDING_WAIT_MS) return false;
			await new Promise((r) => setTimeout(r, BINDING_POLL_MS));
		}
		return true;
	})();
	bindingReady.then((ready) => {
		if (!ready) console.warn(LOG, 'Store page script: no link to the plugin on this page');
	});

	const ask = async <T>(kind: string, arg: unknown): Promise<T | null> => {
		if (!(await bindingReady)) return null;
		return new Promise<T | null>((resolve) => {
			const id = ++nextId;
			waiting.set(id, resolve as (answer: unknown) => void);
			setTimeout(() => {
				if (waiting.delete(id)) resolve(null);
			}, ASK_TIMEOUT_MS);
			try {
				world.__fltAsk(JSON.stringify({ id, kind, arg }));
			} catch (_) {
				waiting.delete(id);
				resolve(null);
			}
		});
	};

	console.info(LOG, 'Store page script started');
	startStorePage({
		familyStatus: (appid: string) => ask<FamilyStatusReply>('family', appid),
		bundleStatus: (items: StoreItem[]) => ask<BundleReply>('bundle', items),
		optionsStatus: (options: StoreItem[][]) => ask<OptionBar[]>('options', options),
	});
}

if (!world.__fltStarted && window.top === window) {
	world.__fltStarted = true;
	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
	else start();
}
