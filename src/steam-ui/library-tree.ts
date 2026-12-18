// Helpers for finding parts of Steam's library in the React tree (the desktop sidebar and Big
// Picture's library tabs) and adding our entries to them. Kept free of Steam and React imports so
// they can be unit tested.

export const ENTRY_KEY = 'family-library-tools';
export const TAB_ID = 'FamilyLibraryTools';

// Text only the sidebar's source contains: its "Show all collections" link and the call that
// focuses its search box.
const SIDEBAR_NEEDLES = ['#GameList_View_ShowAllCollections', 'FocusOnSearch'];

// Text only the source of Big Picture's library tabs contains: it remembers the last tab and
// passes the tab list to Steam's tab bar.
const TABS_NEEDLES = ['SetLastLibraryTab', 'belowHeaderTabsContent', 'canBeHeaderBackground'];

const checked = new Map<string, WeakMap<Function, boolean>>();

const src = (fn: Function) => {
	try {
		return Function.prototype.toString.call(fn);
	} catch {
		return '';
	}
};

function sourceHas(fn: unknown, needles: string[]): boolean {
	if (typeof fn !== 'function') return false;
	const key = needles.join('|');
	const cache = checked.get(key) ?? checked.set(key, new WeakMap()).get(key)!;
	let hit = cache.get(fn);
	if (hit === undefined) {
		const text = src(fn);
		hit = needles.every((n) => text.includes(n));
		cache.set(fn, hit);
	}
	return hit;
}

// Whether a component is Steam's library sidebar (search box, filters and game list), or Big
// Picture's library tabs. Cached, since these run on every component type in the tree.
export const isSidebarComponent = (fn: unknown) => sourceHas(fn, SIDEBAR_NEEDLES);
export const isLibraryTabsComponent = (fn: unknown) => sourceHas(fn, TABS_NEEDLES);

// The search box is a class component with a FocusOnSearch method.
export const isSearchBox = (el: any) => typeof el?.type?.prototype?.FocusOnSearch === 'function';

// Puts `entry` right after the search box in the sidebar's children, where each child may be
// wrapped one level deep. Changes the array in place. Returns false if there is no search box.
export function insertAfterSearch(children: unknown, entry: unknown): boolean {
	if (!Array.isArray(children)) return false;
	if (children.some((c: any) => c?.key === ENTRY_KEY)) return true;
	const i = children.findIndex((c: any) => isSearchBox(c) || isSearchBox(c?.props?.children));
	if (i === -1) return false;
	children.splice(i + 1, 0, entry);
	return true;
}

// Adds `tab` to the props of Steam's tab bar. Steam falls back to the first tab for an id it
// doesn't know, so when ours was asked for (`requested`) it is selected here, without the sort and
// filter controls that only apply to game tabs. Returns false if these aren't tab bar props.
export function addLibraryTab(props: any, tab: { id: string }, requested: unknown): boolean {
	if (!Array.isArray(props?.tabs)) return false;
	if (!props.tabs.some((t: any) => t?.id === tab.id)) props.tabs = [...props.tabs, tab];
	if (requested === tab.id) {
		props.activeTab = tab.id;
		props.belowHeaderTabsContent = null;
		props.eSortBy = undefined;
		props.showSortingContextMenu = undefined;
		props.showFilterDialogForCollection = undefined;
	}
	return true;
}

// Depth-first search of a React fiber tree, without recursion (sibling lists can be long).
export function findFiber(root: any, match: (fiber: any) => boolean, limit = 500000): any {
	const stack = [root];
	for (let n = 0; stack.length && n < limit; n++) {
		const fiber = stack.pop();
		if (!fiber) continue;
		if (match(fiber)) return fiber;
		if (fiber.sibling) stack.push(fiber.sibling);
		if (fiber.child) stack.push(fiber.child);
	}
	return null;
}

// Walks up from a fiber to the nearest one whose instance passes `match`.
export function findAncestorInstance(fiber: any, match: (instance: any) => boolean): any {
	for (let f = fiber?.return; f; f = f.return) {
		if (f.stateNode && match(f.stateNode)) return f.stateNode;
	}
	return null;
}
