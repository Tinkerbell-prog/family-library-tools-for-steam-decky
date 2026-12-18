// Copy counts on Steam's store pages, like the Millennium plugin: a bar under each purchase option
// in Game Mode's Store, and Steam's own family markers on the desktop Store.
// Decky has no way to add a script to Steam's web pages, so this uses the client's local debug
// connection, the one Decky itself runs on and the login is read through. One connection to the
// client's browser hears about every page it opens. On each store page the shared page script
// (steam-ui/store-page.ts, bundled by rollup.config.js) runs in a script world of its own, which
// Steam's own scripts can't see, and its questions come back here through a binding only that
// world has. Answers go only to that world, while its tab shows store.steampowered.com.
// Anything unexpected and the store pages simply stay as Steam draws them. Each step that fails
// says so once in the console (Steam's SharedJSContext), without addresses.
import { callable } from '@decky/api';
import PAGE_SCRIPT from 'virtual:store-page-script';
import { createStoreStatus } from './steam-ui/store-status';
import { clientSteamId, findClientSession } from './steam-ui/session';
import { background, family } from './steam-ui/shared';

const LOG = '[Family Library Tools]';
const WORLD = 'FamilyLibraryTools';
const BINDING = '__fltAsk'; // the page script's side: src/store-page-script.ts
const STORE_ORIGIN = 'https://store.steampowered.com';
const MAX_PAYLOAD = 100_000;
const RETRY_MS = [2_000, 10_000, 60_000]; // then give up until the plugin reloads
const BACKEND_WAIT_MS = 15_000;

const devtoolsBrowser = callable<[], string>('devtools_browser');

// The same shared library as the Family Library page and the background load.
const storeStatus = createStoreStatus({
	steamId: clientSteamId,
	findSession: async () => (await findClientSession()).session,
	loadLibrary: (session) => family.loadLibrary(session) as Promise<any>,
	recent: (steamid, maxAgeMs) => background.recent(steamid, maxAgeMs) as any,
	remember: (steamid, lib) => background.remember(steamid, lib as any),
});

type Message = { id?: number; method?: string; params?: any; result?: any; error?: any; sessionId?: string };
type Context = { origin: string; name: string };

const isStorePage = (url: unknown) => {
	try {
		return new URL(String(url)).origin === STORE_ORIGIN;
	} catch (_) {
		return false;
	}
};

async function answer(kind: unknown, arg: unknown): Promise<unknown> {
	if (kind === 'family') return storeStatus.familyStatus(arg);
	if (kind === 'bundle') return storeStatus.bundleStatus(arg);
	if (kind === 'options') return storeStatus.optionsStatus(arg);
	return null;
}

/** Start adding counts to store pages. Returns a function that stops. */
export function startStorePages(): () => void {
	let ws: WebSocket | null = null;
	let stopped = false;
	let failures = 0;
	let retry: ReturnType<typeof setTimeout> | null = null;
	let nextId = 0;
	const replies = new Map<number, (msg: Message) => void>();
	const attaching = new Set<string>(); // target IDs
	const contexts = new Map<string, Map<number, Context>>(); // session ID -> its script contexts
	const sessionTargets = new Map<string, string>(); // session ID -> target ID
	const targetUrls = new Map<string, string>(); // target ID -> the address it shows
	const mainFrames = new Map<string, string>(); // session ID -> its tab's main frame ID
	const warned = new Set<string>();
	const warnOnce = (what: string, detail?: unknown) => {
		if (warned.has(what)) return;
		warned.add(what);
		console.warn(LOG, `Store page counts: ${what}`, detail ?? '');
	};

	const send = (method: string, params: object = {}, sessionId?: string): Promise<Message> =>
		new Promise((resolve) => {
			if (!ws || ws.readyState !== WebSocket.OPEN) return resolve({ error: 'closed' });
			const id = ++nextId;
			replies.set(id, resolve);
			ws.send(JSON.stringify(sessionId ? { id, method, params, sessionId } : { id, method, params }));
		}).then((msg: Message) => {
			if (msg.error && msg.error !== 'closed') warnOnce(`${method} failed`, msg.error?.message ?? msg.error);
			return msg;
		});

	async function attach(targetId: string) {
		if (attaching.has(targetId)) return;
		attaching.add(targetId);
		const attached = await send('Target.attachToTarget', { targetId, flatten: true });
		const sessionId: string | undefined = attached.result?.sessionId;
		if (!sessionId) {
			attaching.delete(targetId);
			return;
		}
		contexts.set(sessionId, new Map());
		sessionTargets.set(sessionId, targetId);
		const call = (method: string, params: object = {}) => send(method, params, sessionId);
		// The client runs scripts on new pages only while page events are on.
		await call('Page.enable');
		await call('Runtime.enable');
		await call('Runtime.addBinding', { name: BINDING, executionContextName: WORLD });
		await call('Page.addScriptToEvaluateOnNewDocument', { source: PAGE_SCRIPT, worldName: WORLD });
		const tree = await call('Page.getFrameTree');
		const frameId = tree.result?.frameTree?.frame?.id;
		if (!frameId) return;
		mainFrames.set(sessionId, frameId);
		await runOnPage(sessionId, frameId); // the page already open
		console.info(LOG, 'Store page counts: added to a store tab');
	}

	// Run the page script in its own world on the tab's current page. Each new page the tab loads
	// gets it this way too, in case the client skips the script added for new pages; the script
	// starts only once per page.
	async function runOnPage(sessionId: string, frameId: string) {
		const world = await send('Page.createIsolatedWorld', { frameId, worldName: WORLD }, sessionId);
		const contextId = world.result?.executionContextId;
		if (contextId) await send('Runtime.evaluate', { expression: PAGE_SCRIPT, contextId }, sessionId);
	}

	async function onBinding(sessionId: string, params: any) {
		if (params?.name !== BINDING) return;
		const contextId = params.executionContextId;
		const context = contexts.get(sessionId)?.get(contextId);
		const onStore = context?.origin === STORE_ORIGIN || isStorePage(targetUrls.get(sessionTargets.get(sessionId) ?? ''));
		if (context?.name !== WORLD || !onStore) {
			// Not our script on the Store.
			warnOnce('ignored a question from outside the Store', { world: context?.name ?? 'unknown', onStore });
			return;
		}
		if (typeof params.payload !== 'string' || params.payload.length > MAX_PAYLOAD) return;
		let ask: any;
		try {
			ask = JSON.parse(params.payload);
		} catch (_) {
			return;
		}
		if (!Number.isSafeInteger(ask?.id)) return;
		let reply: unknown = null;
		try {
			reply = await answer(ask.kind, ask.arg);
		} catch (_) {
			reply = null;
		}
		const json = JSON.stringify(JSON.stringify(reply ?? null));
		await send('Runtime.evaluate', { expression: `globalThis.__fltReply?.(${ask.id}, ${json})`, contextId }, sessionId);
	}

	function onEvent(msg: Message) {
		const { method, params, sessionId } = msg;
		if (method === 'Target.targetCreated' || method === 'Target.targetInfoChanged') {
			const info = params?.targetInfo;
			if (info?.targetId) targetUrls.set(info.targetId, String(info.url ?? ''));
			if (info?.targetId && !/worker/.test(info.type) && isStorePage(info.url)) attach(info.targetId);
		} else if (method === 'Target.targetDestroyed') {
			attaching.delete(params?.targetId);
			targetUrls.delete(params?.targetId);
		} else if (method === 'Target.detachedFromTarget') {
			contexts.delete(params?.sessionId);
			sessionTargets.delete(params?.sessionId);
			mainFrames.delete(params?.sessionId);
			if (params?.targetId) attaching.delete(params.targetId);
		} else if (sessionId && method === 'Runtime.executionContextCreated') {
			const c = params?.context;
			if (c?.id !== undefined) contexts.get(sessionId)?.set(c.id, { origin: String(c.origin ?? ''), name: String(c.name ?? '') });
			// A new page in the tab's main frame: its own scripts' world, not ours.
			const frameId = mainFrames.get(sessionId);
			if (frameId && c?.auxData?.isDefault && c.auxData.frameId === frameId && isStorePage(c.origin)) {
				runOnPage(sessionId, frameId).catch(() => {});
			}
		} else if (sessionId && method === 'Runtime.executionContextDestroyed') {
			contexts.get(sessionId)?.delete(params?.executionContextId);
		} else if (sessionId && method === 'Runtime.executionContextsCleared') {
			contexts.get(sessionId)?.clear();
		} else if (sessionId && method === 'Runtime.bindingCalled') {
			onBinding(sessionId, params).catch(() => {});
		}
	}

	function closed() {
		ws = null;
		for (const resolve of replies.values()) resolve({ error: 'closed' });
		replies.clear();
		attaching.clear();
		contexts.clear();
		sessionTargets.clear();
		targetUrls.clear();
		mainFrames.clear();
		if (stopped || failures >= RETRY_MS.length) return;
		retry = setTimeout(connect, RETRY_MS[failures++]);
	}

	async function connect() {
		retry = null;
		let url = '';
		try {
			url = await Promise.race([
				devtoolsBrowser(),
				new Promise<string>((_, reject) => setTimeout(() => reject(new Error('no answer')), BACKEND_WAIT_MS)),
			]);
		} catch (e) {
			warnOnce("the plugin's backend didn't give the browser's address", String(e));
		}
		if (stopped) return;
		if (!url) {
			console.warn(LOG, "Store page counts are off: the client's debug connection wasn't found");
			return closed();
		}
		let socket: WebSocket;
		try {
			socket = new WebSocket(url);
		} catch (e) {
			warnOnce("couldn't connect to the client's browser", String(e));
			return closed();
		}
		ws = socket;
		socket.onopen = () => {
			failures = 0;
			console.info(LOG, "Store page counts: connected to the client's browser");
			send('Target.setDiscoverTargets', { discover: true });
		};
		socket.onmessage = (e) => {
			let msg: Message;
			try {
				msg = JSON.parse(String(e.data));
			} catch (_) {
				return;
			}
			if (msg.id !== undefined && replies.has(msg.id)) {
				replies.get(msg.id)!(msg);
				replies.delete(msg.id);
			} else if (msg.method) {
				onEvent(msg);
			}
		};
		socket.onerror = () => warnOnce("couldn't connect to the client's browser");
		socket.onclose = () => {
			if (ws === socket) closed();
		};
	}

	console.info(LOG, 'Store page counts: starting');
	connect().catch((e) => warnOnce('stopped', String(e)));
	// Closing the connection also takes the script and binding off Steam's pages for new loads;
	// counts already shown stay until the page reloads.
	return () => {
		stopped = true;
		if (retry) clearTimeout(retry);
		const socket = ws;
		ws = null;
		socket?.close();
	};
}
