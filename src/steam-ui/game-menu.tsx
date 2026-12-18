// Adds "Show in Family Library" to a game's menu in the Steam library: the right-click menu on the
// desktop, and the menu on a game's page and tiles in Big Picture and Game Mode.
//
// Steam's menu is a MobX observer class, patched with patchObserverRender so the item is added on
// every draw, just before "Properties...". If Steam's internals change, this logs a warning and
// does nothing.
import { fakeRenderComponent, findInReactTree, findModule, findVar, MenuItem } from '../host';
import { openFamilyLibrary } from './navigation';
import { patchObserverRender } from './observer-render';

const ITEM_KEY = 'family-library-tools';
const LOG = '[Family Library Tools]';
const RETRY_MS = 1000;
const RETRY_LIMIT = 30;

const src = (v: unknown) => {
	try {
		return Function.prototype.toString.call(v);
	} catch {
		return '';
	}
};

// The menu class has these methods. Steam's newer builds no longer keep the component names that
// the older search below relies on, but its method names stay.
const isMenuClass = (v: any) =>
	typeof v === 'function' && !!v.prototype?.AddToFavorites && !!v.prototype?.AddToNewCollection && !!v.prototype?.BuildManageSubmenu;

function findMenuByMethods(): any {
	// Newer Steam builds often keep the class inside its module instead of exporting it; the host
	// can search module variables there (Decky 4.0).
	try {
		const inside = findVar?.(isMenuClass);
		if (inside) return inside;
	} catch {
		/* try the exports */
	}
	let found: any = null;
	findModule((m: any) => {
		if (!m || typeof m !== 'object') return false;
		try {
			found = Object.values(m).find(isMenuClass) ?? null;
		} catch {
			found = null;
		}
		return !!found;
	});
	return found;
}

function findMenuByName(): any {
	const mod = findModule(
		(m: any) =>
			m && typeof m === 'object' && Object.values(m).some((v) => typeof v === 'function' && src(v).includes('LibraryContextMenu')),
	);
	const outer = mod && Object.values(mod).find((v) => typeof v === 'function' && src(v).includes('navigator:'));
	return outer ? fakeRenderComponent(outer as Function)?.type : null;
}

const findMenuComponent = () => findMenuByMethods() ?? findMenuByName();

function gameName(appid: number): string {
	try {
		return (window as any).appStore?.GetAppOverviewByAppID(appid)?.display_name || '';
	} catch {
		return '';
	}
}

function addItem(children: unknown, appid: number | undefined) {
	if (!Array.isArray(children) || !appid) return;
	const existing = children.findIndex((c: any) => c?.key === ITEM_KEY);
	if (existing !== -1) children.splice(existing, 1);
	const item = (
		<MenuItem key={ITEM_KEY} onSelected={() => openFamilyLibrary(gameName(appid))}>
			Show in Family Library
		</MenuItem>
	);
	// Just before "Properties...", which opens the game's properties; at the end if there is none.
	const properties = children.findIndex((c: any) => {
		try {
			return !!findInReactTree(c, (x: any) => typeof x?.onSelected === 'function' && src(x.onSelected).includes('AppProperties'));
		} catch {
			return false;
		}
	});
	if (properties === -1) children.push(item);
	else children.splice(properties, 0, item);
}

// The game the menu is for. Newer Steam builds keep it on the menu's items instead of the menu.
function menuAppid(instance: any, children: unknown): number | undefined {
	const own = instance?.props?.overview?.appid;
	if (own) return own;
	try {
		return findInReactTree(children, (x: any) => !!x?.app?.appid)?.app?.appid;
	} catch {
		return undefined;
	}
}

// Adds our item to one rendered menu. Never throws: on any error Steam's menu is left unchanged.
function decorate(instance: any, ret: any) {
	try {
		addItem(ret?.props?.children, menuAppid(instance, ret?.props?.children));
	} catch (e) {
		console.warn(LOG, 'Context menu patch failed', e);
	}
	return ret;
}

export function patchGameContextMenu(): () => void {
	let stopped = false;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let attempts = 0;
	let unpatch: (() => void) | null = null;

	const tryPatch = () => {
		if (stopped) return;
		let menu: any;
		try {
			menu = findMenuComponent();
		} catch (e) {
			console.warn(LOG, 'Could not find the game context menu', e);
		}
		if (typeof menu?.prototype?.render !== 'function') {
			if (++attempts < RETRY_LIMIT) timer = setTimeout(tryPatch, RETRY_MS);
			else console.warn(LOG, 'Game context menu not found; skipping the menu item');
			return;
		}
		unpatch = patchObserverRender(menu, decorate);
	};

	tryPatch();
	return () => {
		stopped = true;
		clearTimeout(timer);
		unpatch?.();
	};
}
