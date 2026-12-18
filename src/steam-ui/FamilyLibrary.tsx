// The Family Library window: copy counts, filters, owner checklist, random picker, sizes and CSV.
// UI and Steam-client glue only. All Steam logic lives in ../core, shared with the browser extension.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
	DialogButton,
	DialogButtonPrimary,
	type DialogButtonProps,
	DialogCheckbox,
	Dropdown,
	Focusable,
	focusRingClasses,
	Menu,
	MenuItem,
	showContextMenu,
	Spinner,
	TextField,
	type TextFieldProps,
	HOST_TEXT,
	PLUGIN_VERSION,
	saveCsv,
} from '../host';
import {
	parseLoginValue,
	ApiError, RateLimitedError, NotInFamilyError,
	filterApps, sortApps, copySummary, ownerCounts, pickRandomApp, toCsv, formatSize, sizePrefetchOrder,
	isNew, hasPlayed, byAvailability, needsCategories, newSince, seenMark, matchesMultiplayer,
} from '../core/index.js';
import { clientSteamId, findClientSession, type Session } from './session';
import { background, clearSavedSizes, deckCompat, family, newCount as newGamesCount, readLastVisit, sizes, writeLastOpened, writeLastVisit } from './shared';
import { getSettings } from './settings';
import { openExternal, openFolder, openStorePage, runGame } from './steam-links';
import { SUPPORT_TEXT, SUPPORT_URL } from './support';
import { MENU_STYLES, STYLES, TIP_STYLES } from './styles';
import { LogoTile } from './logo';
import { DECK_HINT, DECK_LABELS, DECK_ROWS, DeckIcons, DeckLabel } from './deck-filter';
import { matchesDeck, type DeckLevel } from './deck-compat';
import {
	installState, readSteamFilters, sameFilters, setSteamDeck, setSteamPlay, setSteamPlayer,
	PLAY_OPPOSITE, type PlayState, type PlayerMode, type SteamFilters,
} from './library-filters';
import { cx, steamClasses, tileClasses } from './steam-classes';
import { CheckRow, FilterBlock, RadioGroup, RadioRow, SteamDialog, Tile, useSteamModal } from './gamepad-view';
import { currentRequest, tabActions } from './navigation';
import { keepFilters, keepOpened, keptPage } from './page-memory';
import { showSettingsDialog } from './plugin-settings';
import { getStoredSettings, onSettingsChange } from './settings';

type FamilyApp = import('../core/family-api.js').FamilyApp;
type FamilyLibraryData = {
	groupName: string;
	groupId: string;
	memberIds: string[];
	members: Record<string, string>;
	apps: FamilyApp[];
};
type Mode = 'gte' | 'eq' | 'lte';
type SortKey = 'copies' | 'name' | 'size' | 'added';
type Played = PlayState; // installed and ready only in Big Picture
type Players = PlayerMode; // single only in Big Picture
type Avail = 'ok' | 'no';
type Action = { label: string; primary?: boolean; onClick: () => void };
type View =
	| { kind: 'status'; message: string; error?: boolean; actions?: Action[]; tip?: boolean }
	| { kind: 'paste'; error?: string }
	| { kind: 'library' };
type PickState = { kind: 'msg'; text: string } | { kind: 'app'; app: FamilyApp } | null;

const PROGRESS: Record<string, string> = {
	family: 'Finding your Steam Family...',
	library: 'Loading the shared library...',
	names: 'Looking up member names...',
};

// Big Picture mode (Steam's EUIMode.GamePad) draws its own header over the page and its own
// controller menus, so the page adjusts to it.
const GAMEPAD_UI = 4;
// Opened again within this long (for example coming back from a store page), the page shows the
// library already loaded instead of asking Steam again.
const PAGE_REUSE_MS = 10 * 60_000;
let gamepadUI = false;
function useGamepadUI() {
	const [on, setOn] = useState(gamepadUI);
	useEffect(() => {
		const ui = (globalThis as any).SteamClient?.UI;
		if (!ui) return undefined;
		let live = true;
		const set = (mode: number) => {
			gamepadUI = mode === GAMEPAD_UI;
			if (live) setOn(gamepadUI);
		};
		Promise.resolve(ui.GetUIMode?.()).then(set, () => {});
		const reg = ui.RegisterForUIModeChanged?.(set);
		return () => {
			live = false;
			reg?.unregister?.();
		};
	}, []);
	return on;
}

// Whether the page uses the list layout with a controller (a setting). It follows changes made
// while the page is open, for example from the settings dialog in its options menu.
function useListLayout() {
	const [on, setOn] = useState(() => getStoredSettings().listLayout);
	useEffect(() => onSettingsChange(() => setOn(getStoredSettings().listLayout)), []);
	return on;
}

// Steam draws a Dropdown's options in its own menu, outside this page and often in a separate
// popup window, so the page's styles cannot reach it. Each option label marks its menu when it
// appears and adds a small stylesheet to that menu's document. The rules only match menus marked
// this way, so Steam's other menus keep their look. Marks are data attributes rather than
// classes because Steam re-renders an option's classes when the controller moves over it.
function markMenu(el: HTMLElement | null) {
	if (!el || el.closest('.flt')) return; // skip the label shown on the dropdown button itself
	const doc = el.ownerDocument;
	if (!doc.getElementById('flt-menu-style')) {
		const style = doc.createElement('style');
		style.id = 'flt-menu-style';
		style.textContent = MENU_STYLES;
		doc.head.appendChild(style);
	}
	// The option's row is the ancestor that sits in a list holding all the options.
	let item: HTMLElement | null = el;
	while (item?.parentElement && item.parentElement.querySelectorAll('.flt-opt').length < 2) item = item.parentElement;
	const list = item?.parentElement;
	if (!item || !list || list === doc.body) return;
	item.setAttribute('data-flt-mi', '');
	// Big Picture keeps Steam's own menu look. Only the rows that are not options (the Cancel row
	// and spacer bars) are hidden; the controller's B button still closes the menu.
	if (gamepadUI) {
		for (const row of Array.from(list.children)) {
			if (!row.querySelector('.flt-opt')) row.setAttribute('data-flt-hide', '');
		}
		return;
	}
	// Of the menu's own wrappers, find the ones Steam paints. The outermost takes the store's look
	// and the rest go clear. Stop before anything that holds more than the menu, or that is much
	// bigger than it.
	const painted: HTMLElement[] = [list];
	const view = doc.defaultView;
	const box = list.getBoundingClientRect();
	for (let up = list.parentElement; up && up !== doc.body && (up.textContent || '').length - (list.textContent || '').length < 40; up = up.parentElement) {
		const r = up.getBoundingClientRect();
		if (r.width > box.width + 120 || r.height > box.height * 1.5 + 160) break;
		const cs = view?.getComputedStyle(up);
		if (cs && (!/^(transparent|rgba\(0, 0, 0, 0\))$/.test(cs.backgroundColor) || cs.backgroundImage !== 'none' || cs.boxShadow !== 'none')) {
			painted.push(up);
		}
	}
	for (const node of painted) node.setAttribute('data-flt-menu', '');
	painted[painted.length - 1].setAttribute('data-flt-root', 'desktop');
}

// Store-style tooltips for anything in the page with data-tip, in place of the client's plain
// title tooltips, as on the browser extension's page. Shown under the hovered element at the
// pointer, or above it when there's no room below. Desktop only: Big Picture has no hover.
function useStoreTips(root: () => HTMLElement | null | undefined, on: boolean) {
	useEffect(() => {
		const el = root();
		const doc = el?.ownerDocument;
		const view = doc?.defaultView;
		if (!on || !el || !doc || !view) return undefined;
		if (!doc.getElementById('flt-tip-style')) {
			const style = doc.createElement('style');
			style.id = 'flt-tip-style';
			style.textContent = TIP_STYLES;
			doc.head.appendChild(style);
		}
		const tip = doc.createElement('div');
		tip.className = 'flt-store-tip';
		tip.hidden = true;
		doc.body.appendChild(tip);
		let tipFor: Element | null = null;
		const hide = () => {
			tip.hidden = true;
			tipFor = null;
		};
		const over = (e: MouseEvent) => {
			const t = e.target instanceof view.Element ? e.target.closest('[data-tip]') : null;
			if (t === tipFor) return;
			if (!t) return hide();
			tipFor = t;
			tip.textContent = t.getAttribute('data-tip');
			tip.hidden = false;
			const r = t.getBoundingClientRect();
			const left = Math.max(8, Math.min(e.clientX - 12, view.innerWidth - tip.offsetWidth - 8));
			const top = r.bottom + 6 + tip.offsetHeight <= view.innerHeight ? r.bottom + 6 : r.top - tip.offsetHeight - 6;
			tip.style.left = `${left}px`;
			tip.style.top = `${top}px`;
		};
		el.addEventListener('mouseover', over);
		el.addEventListener('mouseleave', hide);
		el.addEventListener('mousedown', hide);
		el.addEventListener('scroll', hide, { capture: true, passive: true });
		return () => {
			el.removeEventListener('mouseover', over);
			el.removeEventListener('mouseleave', hide);
			el.removeEventListener('mousedown', hide);
			el.removeEventListener('scroll', hide, { capture: true });
			tip.remove();
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [on]);
}

const options = <T,>(list: [T, string][]) =>
	list.map(([data, text]) => ({
		data,
		text,
		label: (
			<span className="flt-opt" ref={markMenu}>
				{text}
			</span>
		),
	}));
const SORT_OPTIONS = options<string>([
	['copies:-1', 'Most copies'],
	['copies:1', 'Fewest copies'],
	['added:-1', 'Recently added'],
	['name:1', 'Name'],
	['size:1', 'Smallest install'],
	['size:-1', 'Largest install'],
]);
const MODE_OPTIONS = options<Mode>([
	['gte', 'at least'],
	['eq', 'exactly'],
	['lte', 'at most'],
]);
// Players rows, from store categories. On the desktop each checked row adds its games, like the
// owner list; in Big Picture every checked row must match, like Steam's own filter. Single player
// is only offered in Big Picture, where it follows Steam's.
const PLAYER_ROWS: [Players, string, string][] = [
	['single', 'Single player', 'Games you can play on your own.'],
	['multi', 'Multiplayer', 'Any game you can play with others, on the same team or against each other.'],
	['coop', 'Co-op', 'Play on the same team: online, on a LAN or on one screen.'],
	[
		'onecopy',
		'One copy is enough',
		'Split screen on one PC, or Remote Play Together, where the host streams the game to friends. Choose All games under Narrow by copies to include games only one person owns.',
	],
];
const AVAIL_LABELS: Record<Avail, string> = { ok: 'Can be borrowed', no: "Can't be borrowed" };
const PLAYED_LABELS: Record<Played, string> = {
	installed: 'Installed locally',
	ready: 'Ready to play',
	played: 'Played by you',
	never: 'Never played by you',
};
// Steam's play state choices, as in its library filters (Big Picture), and the page's own.
const PLAY_ROWS_GAMEPAD = ['installed', 'ready', 'played', 'never'] as const;
const PLAY_ROWS = ['never', 'played'] as const;
// A store category for single player; the rest come from the core's multiplayer filters.
const SINGLE_PLAYER_CATEGORY = 2;
const matchesPlayers = (cats: number[] | null | undefined, mode: Players) =>
	mode === 'single' ? Array.isArray(cats) && cats.includes(SINGLE_PLAYER_CATEGORY) : matchesMultiplayer(cats, mode);
const matchesPlay = (appid: number, play: Played) =>
	play === 'installed' ? installState(appid).installed : play === 'ready' ? installState(appid).ready : true;
// The core filters on played and never played; installed and ready to play are checked here.
const corePlayed = (play: Set<Played>) => (play.has('played') ? 'played' : play.has('never') ? 'never' : 'any') as 'played' | 'never' | 'any';
const hours = (min: number) => `${Math.round(min / 6) / 10} h`;
const day = (ms: number) => new Date(ms).toLocaleDateString();

const supportReady = /^https:\/\//.test(SUPPORT_URL) && !SUPPORT_URL.includes('YOUR_');

/**
 * Steam's library filter choices while `enabled` (see library-filters.ts), kept current: read
 * again every second and right after a change made here (call the returned refresh). Null when
 * disabled or not available.
 */
function useSteamFilters(enabled: boolean): [SteamFilters | null, () => void] {
	const [filters, setFilters] = useState<SteamFilters | null>(() => (enabled ? readSteamFilters() : null));
	const refresh = () => {
		const next = enabled ? readSteamFilters() : null;
		setFilters((prev) => (sameFilters(prev, next) ? prev : next));
	};
	useEffect(() => {
		refresh();
		if (!enabled) return undefined;
		const timer = setInterval(refresh, 1000);
		return () => clearInterval(timer);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [enabled]);
	return [filters, refresh];
}

function Capsule({ appid, kind = 'capsule_184x69' }: { appid: number; kind?: string }) {
	const [hidden, setHidden] = useState(false);
	return (
		<img
			loading="lazy"
			alt=""
			className={hidden ? 'img-missing' : undefined}
			src={`https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps/${appid}/${kind}.jpg`}
			onError={() => setHidden(true)}
		/>
	);
}

// Steam's TextField passes placeholder through to its input (the Millennium docs use it),
// but the generated types leave it out.
// With a controller, Steam draws its focus ring in a layer above the page. When the stick is first
// held, focus moves on before the list has scrolled, so for a moment the ring showed over the header
// or through the strip behind Steam's button bar. While the focused game is outside the list, the
// page hides Steam's ring; it shows again once the game has scrolled back into view. Steam's class
// names are hashed, so the host looks the name up. Returns the style to add, or '' for none.
const ringClass = (focusRingClasses as Record<string, string> | undefined)?.FocusRing;
function useRingInsideList(root: () => HTMLElement | null | undefined, on: boolean) {
	const [outside, setOutside] = useState(false);
	useEffect(() => {
		const page = root();
		const list = page?.querySelector<HTMLElement>('.body');
		if (!on || !ringClass || !page || !list) return undefined;
		const check = () => {
			const el = page.ownerDocument.activeElement;
			if (!el || !list.contains(el)) return setOutside(false);
			const game = el.getBoundingClientRect();
			const view = list.getBoundingClientRect();
			setOutside(game.top < view.top - 1 || game.bottom > view.bottom + 1);
		};
		list.addEventListener('scroll', check, { passive: true });
		page.addEventListener('focusin', check);
		return () => {
			list.removeEventListener('scroll', check);
			page.removeEventListener('focusin', check);
		};
	}, [on]);
	return on && outside && ringClass ? `.${CSS.escape(ringClass)} { visibility:hidden !important; }` : '';
}

const placeholder = (text: string) => ({ placeholder: text }) as Partial<TextFieldProps>;

// Steam's dialog button, styled like the store's buttons; primary gets the highlighted style.
function Button({ primary, className = '', ...props }: { primary?: boolean } & DialogButtonProps) {
	return primary ? (
		<DialogButtonPrimary className={`btn primary ${className}`} {...props} />
	) : (
		<DialogButton className={`btn ${className}`} {...props} />
	);
}

// Steam's checkbox in a row that lights up when checked, like the store's filter lists.
function Check({ checked, disabled, onChange, children }: { checked: boolean; disabled?: boolean; onChange: (on: boolean) => void; children: ReactNode }) {
	return (
		<div className={`cb${checked ? ' on' : ''}${disabled ? ' off' : ''}`}>
			<DialogCheckbox controlled checked={checked} disabled={disabled} onChange={onChange} label={children} bottomSeparator="none" />
		</div>
	);
}

// A filter name with its game count after it, like the store's tag list.
// count is left out while it isn't known yet. tip adds a "(?)" with an explanation, like the
// store's bundle label.
function Counted({ count, tip, children }: { count?: number; tip?: string; children: ReactNode }) {
	return (
		<span className="cb-label" data-tip={tip}>
			<span>{children}</span>
			{tip && <span className="info-tip">(?)</span>}
			{count !== undefined && <i className="count">{count.toLocaleString()}</i>}
		</span>
	);
}

// A titled block in the sidebar, like the store's "Narrow by" sections. Clicking the title folds it.
// Scroll the page's body just enough to show all of el, or as much as fits from its top. With a
// controller, Steam's button bar covers the bottom of the window (the page's bottom border).
function reveal(el: HTMLElement) {
	const body = el.closest('.body');
	const root = el.closest('.flt');
	const win = el.ownerDocument.defaultView;
	if (!body || !root || !win) return;
	const r = el.getBoundingClientRect();
	const b = body.getBoundingClientRect();
	const bar = parseFloat(win.getComputedStyle(root).borderBottomWidth) || 0;
	const by = Math.min(r.bottom - (Math.min(b.bottom, win.innerHeight - bar) - 16), r.top - (b.top + 16));
	if (by > 0) body.scrollBy({ top: by, behavior: 'smooth' });
}

function Section({ title, startClosed, children }: { title: string; startClosed?: boolean; children: ReactNode }) {
	const [open, setOpen] = useState(!startClosed);
	const block = useRef<HTMLDivElement | null>(null);
	const opened = useRef(false);
	// A block opened here scrolls into view whole, like a menu opening.
	useEffect(() => {
		if (!open || !opened.current) return;
		opened.current = false;
		requestAnimationFrame(() => block.current && reveal(block.current));
	}, [open]);
	return (
		<Focusable ref={block} className={`side-block${open ? '' : ' closed'}`} flow-children="column">
			<Focusable
				className="side-head"
				onActivate={() => {
					opened.current = !open;
					setOpen(!open);
				}}
			>
				{title}
			</Focusable>
			{open && <div className="side-body">{children}</div>}
		</Focusable>
	);
}

// Text that acts like a link. Steam's onActivate fires for both mouse clicks and the
// controller's A button, so one handler covers both.
function TextLink({ onActivate, className, children }: { onActivate: () => void; className?: string; children: ReactNode }) {
	return (
		<Focusable className={`text-link${className ? ` ${className}` : ''}`} onActivate={onActivate}>
			{children}
		</Focusable>
	);
}

// initialQuery pre-fills the search (from the game right-click menu) and shows every copy count.
// embedded: shown as a tab in Big Picture's library. The tab, and the page with a controller unless
// the list layout setting is on, look like Steam's own library tabs: a grid of game tiles, with
// filters on X, sorting on Y and everything else on the menu button.
export function FamilyLibrary({ initialQuery = '', embedded = false }: { initialQuery?: string; embedded?: boolean } = {}) {
	// Coming back to the page (see page-memory.ts): its search, filters and sort as they were.
	const [seq] = useState(() => currentRequest().seq); // the request this page was opened with
	const [restored] = useState(() => keptPage(embedded, seq));
	const kept = <T,>(key: string, fallback: T): T =>
		restored && key in restored.filters ? (restored.filters[key] as T) : fallback;
	const restoring = useRef(!!restored);
	const [view, setView] = useState<View>({ kind: 'status', message: 'Loading...' });
	const [lib, setLib] = useState<FamilyLibraryData | null>(null);
	// Manual fallback, memory only. A ref, so "Try again" after an expired paste reads it cleared.
	const pasted = useRef<Session | null>(null);
	const [mode, setMode] = useState<Mode>(() => kept('mode', 'gte' as Mode));
	const [n, setN] = useState(() => kept('n', initialQuery ? 0 : 2));
	const [query, setQuery] = useState(() => kept('query', initialQuery));
	const [ownerSel, setOwnerSel] = useState<Set<string> | null>(() => kept('ownerSel', null as Set<string> | null));
	const [sortKey, setSortKey] = useState<SortKey>(() => kept('sortKey', 'copies' as SortKey));
	const [sortDir, setSortDir] = useState<1 | -1>(() => kept('sortDir', -1 as 1 | -1));
	const [played, setPlayed] = useState<Set<Played>>(() => kept('played', new Set<Played>()));
	const [players, setPlayers] = useState<Set<Players>>(() => kept('players', new Set<Players>()));
	const [avail, setAvail] = useState<Set<Avail>>(() => kept('avail', new Set(['ok'] as Avail[])));
	const [deck, setDeck] = useState<DeckLevel>(() => kept('deck', 'all' as DeckLevel));
	const [deckBusy, setDeckBusy] = useState(false);
	const [deckProgress, setDeckProgress] = useState('');
	const [deckBlocked, setDeckBlocked] = useState(false); // stopped by an error; tried again when the choice changes
	// Since your last visit: the games, the mark to save once they're dismissed, and "Show them".
	const [newIds, setNewIds] = useState<Set<number>>(new Set());
	const [newMark, setNewMark] = useState<number | null>(null);
	const [onlyNew, setOnlyNew] = useState(() => kept('onlyNew', false));
	const [catBusy, setCatBusy] = useState(false);
	const [catProgress, setCatProgress] = useState('');
	const [catBlocked, setCatBlocked] = useState(false); // stopped by an error; tried again when the filter changes
	const [sizeOn, setSizeOn] = useState(() => kept('sizeOn', false));
	const [sizeMax, setSizeMax] = useState(() => kept('sizeMax', '5'));
	const [allowUnknown, setAllowUnknown] = useState(() => kept('allowUnknown', false));
	const [sizeProgress, setSizeProgress] = useState('');
	const [sizeJob, setSizeJob] = useState<{ cancel: boolean } | null>(null);
	const [picking, setPicking] = useState(false);
	const [pick, setPick] = useState<PickState>(null);
	const [exportMsg, setExportMsg] = useState('');
	const [pasteValue, setPasteValue] = useState('');
	const [, setSizeVersion] = useState(0); // bump to re-render after size lookups
	const [supportNote, setSupportNote] = useState<'header' | 'footer' | null>(null);
	const [filterOpen, setFilterOpen] = useState(false);
	const [pickOpen, setPickOpen] = useState(false);
	// Steam's dialogs and menus need an element in the window they open in (Big Picture's, not the
	// desktop's): the one the controller button was pressed on, or else this anchor in the page.
	const anchor = useRef<HTMLSpanElement>(null);
	const pressedOn = useRef<EventTarget | undefined>(undefined);
	const dialogParent = () => pressedOn.current ?? anchor.current ?? undefined;
	const supportTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
	const unmounted = useRef(false);
	const gamepad = useGamepadUI();
	const listLayout = useListLayout();
	const tiles = embedded || (gamepad && !listLayout);
	const [steamFilters, refreshSteam] = useSteamFilters(gamepad);
	// With a controller the page fills the space it's given, ending above Steam's button bar. Some
	// hosts give it more than the window shows (Decky's Game Mode), which would leave the end of the
	// page under the bar, so the page is shortened by whatever reaches past the window.
	useEffect(() => {
		const root = anchor.current?.parentElement;
		const space = root?.parentElement;
		const win = root?.ownerDocument.defaultView;
		if (!root || !space || !win || !gamepad || embedded) return undefined;
		const fit = () => {
			const over = Math.max(0, Math.round(space.getBoundingClientRect().bottom - win.innerHeight));
			root.style.setProperty('--flt-overhang', `${over}px`);
		};
		fit();
		win.addEventListener('resize', fit);
		return () => win.removeEventListener('resize', fit);
	}, [gamepad, embedded]);
	useEffect(() => {
		keepFilters(embedded, seq, { mode, n, query, ownerSel, sortKey, sortDir, played, players, avail, deck, onlyNew, sizeOn, sizeMax, allowUnknown });
	}, [embedded, seq, mode, n, query, ownerSel, sortKey, sortDir, played, players, avail, deck, onlyNew, sizeOn, sizeMax, allowUnknown]);
	useStoreTips(() => anchor.current?.parentElement, !gamepad);
	const ringOutside = useRingInsideList(() => anchor.current?.parentElement, gamepad && !embedded);

	const refreshSizes = () => setSizeVersion((v) => v + 1);

	// Show sizes the background finds while this page is open, a couple of seconds at a time.
	useEffect(() => {
		let timer: ReturnType<typeof setTimeout> | undefined;
		const off = background.onSize(() => {
			if (timer !== undefined) return;
			timer = setTimeout(() => {
				timer = undefined;
				refreshSizes();
			}, 2000);
		});
		return () => {
			off();
			clearTimeout(timer);
		};
	}, []);

	// Some desktops (KDE and other Wayland desktops) open the page in a background tab without
	// raising the browser, so confirm the click next to the link that was used.
	const openSupport = (where: 'header' | 'footer') => {
		setSupportNote(where);
		clearTimeout(supportTimer.current);
		supportTimer.current = setTimeout(() => setSupportNote(null), 4000);
		try {
			openExternal(SUPPORT_URL);
		} catch (e) {
			console.warn('[Family Library Tools] Could not open the support page', e);
		}
	};
	useEffect(() => () => clearTimeout(supportTimer.current), []);
	const clearedTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
	useEffect(() => () => clearTimeout(clearedTimer.current), []);
	const supportNoteEl = (where: 'header' | 'footer') =>
		supportNote === where && (
			<span className="note" role="status">
				Opened in your browser
			</span>
		);

	// A game's store page, remembering the game to highlight on the way back.
	const openGame = (appid: number) => {
		keepOpened(embedded, seq, appid);
		openStorePage(appid);
	};

	// ------------------------------------------------------------------ loading
	const showLibrary = (data: FamilyLibraryData) => {
		// Games whose newest copy joined after the saved mark. The mark moves on when the line is
		// dismissed, or right away when nothing is new. The first visit only sets the mark.
		const mark = seenMark(data.apps) ?? Date.now();
		const joined = newSince(data.apps, readLastVisit(data.groupId)) as FamilyApp[];
		if (!joined.length) writeLastVisit(data.groupId, mark);
		// The page shows every game now, so none of them count as new on the library button.
		writeLastOpened(data.groupId, mark);
		newGamesCount.pageShowed();
		setNewIds(new Set(joined.map((a) => a.appid)));
		setNewMark(mark);
		// Coming back keeps the owners and "Show them" as they were; a new load or Refresh clears them.
		if (!restoring.current) {
			setOnlyNew(false);
			setOwnerSel(null);
		}
		restoring.current = false;
		setLib(data);
		setPick(null);
		setView({ kind: 'library' });
	};

	// fresh: skip the library loaded in the background (the Refresh button)
	const start = useCallback(async (session?: Session | null, { fresh = false } = {}) => {
		let s = session ?? pasted.current;
		const fromClient = !s;
		// Opened again soon after (for example coming back from a store page): the library loaded a
		// moment ago, without reading the session or asking Steam again. Refresh always asks Steam.
		if (fromClient && !fresh) {
			const id = clientSteamId();
			const recent = id ? (background.recent(id, PAGE_REUSE_MS) as FamilyLibraryData | null) : null;
			if (recent) {
				showLibrary(recent);
				return;
			}
		}
		if (!s) {
			setView({ kind: 'status', message: 'Reading your Steam session...' });
			const found = await findClientSession();
			if (found.session) s = found.session;
			else {
				const message =
					found.reason === 'no-user'
						? 'Steam does not seem to be signed in yet. Sign in, then try again.'
						: found.reason === 'other-account'
							? "The Steam Store is signed in to a different account than the client. Open the Store tab once so Steam refreshes it, then try again."
							: 'Could not read your Steam session automatically. Open the Store tab once so Steam refreshes it, then try again.';
				setView({
					kind: 'status',
					message,
					actions: [
						{ label: 'Try again', primary: true, onClick: () => start() },
						{ label: 'Paste session instead', onClick: () => setView({ kind: 'paste' }) },
					],
				});
				return;
			}
		}

		try {
			// A pasted session may be another account, so only the client's own login uses the
			// library loaded in the background, and only that one is kept for it.
			const { backgroundLibrary } = getSettings();
			const keep = fromClient && backgroundLibrary;
			const cached = keep && !fresh ? (background.library(s.steamid) as FamilyLibraryData | null) : null;
			const tip = fromClient && !backgroundLibrary;
			const data =
				cached ??
				((await family.loadLibrary(s, {
					onProgress: (step: string) => setView({ kind: 'status', message: PROGRESS[step] || 'Loading...', tip }),
				})) as FamilyLibraryData);
			// Shared with store pages and the new games count; only for the client's own login.
			if (fromClient && !cached) background.remember(s.steamid, data);
			if (unmounted.current) return;
			showLibrary(data);
		} catch (e: any) {
			if (e instanceof NotInFamilyError) {
				setView({ kind: 'status', message: e.message, actions: [
					{ label: 'About Steam Families', onClick: () => openExternal('https://store.steampowered.com/account/familymanagement') },
				] });
			} else if (e instanceof ApiError && (e as any).isAuthError) {
				pasted.current = null;
				setView({
					kind: 'status',
					error: true,
					message: 'Your Steam login has expired. Open the Store tab in Steam once so it refreshes, then try again.',
					actions: [{ label: 'Try again', primary: true, onClick: () => start() }],
				});
			} else {
				setView({
					kind: 'status',
					error: true,
					message: `Something went wrong: ${e?.message || e}`,
					actions: [{ label: 'Try again', primary: true, onClick: () => start() }],
				});
			}
		}
	}, []);

	useEffect(() => {
		start();
		return () => {
			unmounted.current = true;
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	// ------------------------------------------------------------------ derived
	// Like the other lists: each checked row narrows to those games, and nothing checked (or both)
	// shows every game. Starts with only "Can be borrowed" checked, so the others are hidden.
	const excluded: 'hide' | 'show' | 'only' = avail.size !== 1 ? 'show' : avail.has('ok') ? 'hide' : 'only';
	const catsOf = (appid: number) => sizes().categoriesOf(appid);
	// In Big Picture / Game Mode, Steam Deck compatibility, play state and players follow Steam's
	// own library filters, shared with every library tab (see library-filters.ts), and like
	// Steam's, every checked players row must match. Steam's filters are left out while showing
	// only the new games, so none of them is hidden.
	const following = gamepad && !onlyNew ? steamFilters : null;
	const deckChoice: DeckLevel = following?.deck ?? deck;
	const deckLevel: DeckLevel = gamepad && !onlyNew ? deckChoice : 'all';
	const playChoice: Set<Played> = following?.play ?? played;
	const playerChoice: Set<Players> = following?.players ?? players;
	const filters = {
		mode, n, query, ownerIds: ownerSel, excluded, catsOf,
		multiplayer: [...playerChoice].filter((m): m is Exclude<Players, 'single'> => m !== 'single'),
		played: corePlayed(playChoice),
		appids: onlyNew ? newIds : null,
	};
	const playersMatch = (cats: number[] | null | undefined) =>
		gamepad ? [...playerChoice].every((m) => matchesPlayers(cats, m)) : !filters.multiplayer.length || filters.multiplayer.some((m) => matchesMultiplayer(cats, m));
	// The games a players filter shows, plus those it may show once their store categories are known.
	const playerCandidates = (apps: FamilyApp[]) =>
		filterApps(apps, { ...filters, multiplayer: 'any' }).filter((a: FamilyApp) => {
			const cats = catsOf(a.appid);
			return cats === undefined || playersMatch(cats);
		});
	const gamepadMatch = (a: FamilyApp) =>
		matchesDeck(deckCompat().categoryOf(a.appid), deckLevel) &&
		[...playChoice].every((p) => matchesPlay(a.appid, p)) &&
		playersMatch(catsOf(a.appid));
	const shown: FamilyApp[] = !lib
		? []
		: gamepad
			? filterApps(lib.apps, { ...filters, multiplayer: 'any' }).filter(gamepadMatch)
			: filterApps(lib.apps, filters);
	const rows: FamilyApp[] = sortApps(shown, { key: sortKey, dir: sortDir, sizeOf: sizes().known });
	// Which games the list shows, and in what order. When the filters or sort change, the list and grid
	// start over, so nothing jumps to wherever the last focused game moved to. Going back into the list
	// with a controller lands on its first game; the grid keeps its place (below).
	const listKey = [
		mode,
		n,
		query,
		[...(ownerSel ?? [])].sort().join(),
		[...playerChoice].sort().join(),
		[...avail].sort().join(),
		[...playChoice].sort().join(),
		deckLevel,
		onlyNew,
		sortKey,
		sortDir,
	].join('|');
	const seenKey = useRef(listKey);
	const toFirst = useRef(false);
	useEffect(() => {
		if (listKey === seenKey.current) return;
		seenKey.current = listKey;
		toFirst.current = true;
	}, [listKey]);
	// Tiles change behind the Filter dialog or Sort menu. As in Steam's library, focus then stays at the
	// same place in the grid (the third tile stays the third), or the last tile if there are fewer now.
	const tileAt = useRef<number | null>(null); // the focused tile's place, while focus is in the grid
	const trackTile = (e: React.FocusEvent) => {
		const tile = (e.target as HTMLElement).closest?.('.g-grid .tile');
		const grid = tile?.closest('.g-grid');
		tileAt.current = tile && grid ? [...grid.querySelectorAll('.tile')].indexOf(tile) : null;
	};
	useEffect(() => {
		if (!tiles || filterOpen || !toFirst.current) return undefined;
		toFirst.current = false;
		const at = tileAt.current;
		if (at === null) return undefined;
		const frame = requestAnimationFrame(() => {
			const all = anchor.current?.parentElement?.querySelectorAll<HTMLElement>('.g-grid .tile');
			if (all?.length) all[Math.min(at, all.length - 1)].focus();
		});
		return () => cancelAnimationFrame(frame);
	}, [tiles, filterOpen, listKey]);
	const firstPreferred = { preferredFocus: true } as {};
	const pool: FamilyApp[] = useMemo(() => (lib ? byAvailability(lib.apps, excluded) : []), [lib, excluded]);
	const summary = useMemo(() => (lib ? copySummary(lib.apps, { excluded }) : null), [lib, excluded]);
	const counts = useMemo<Record<string, number>>(
		() => (lib ? (ownerCounts(lib.apps, { excluded }) as Record<string, number>) : {}),
		[lib, excluded],
	);
	const playedCount = useMemo(() => pool.filter(hasPlayed).length, [pool]);
	const excludedCount = useMemo(() => (lib ? lib.apps.filter((a) => a.excluded).length : 0), [lib]);
	// Multiplayer counts appear once every shown game's categories are known.
	const playerCounts: Partial<Record<Players, number>> = needsCategories(pool, catsOf).length
		? {}
		: Object.fromEntries(PLAYER_ROWS.map(([v]) => [v, pool.filter((a) => matchesPlayers(catsOf(a.appid), v)).length]));
	const playCount = (value: Played) =>
		value === 'played' ? playedCount : value === 'never' ? pool.length - playedCount : pool.filter((a) => matchesPlay(a.appid, value)).length;
	const playerRows = gamepad ? PLAYER_ROWS : PLAYER_ROWS.filter(([v]) => v !== 'single');
	const playRows = gamepad ? PLAY_ROWS_GAMEPAD : PLAY_ROWS;
	const memberOrder = useMemo(
		() => (lib ? lib.memberIds.slice().sort((a, b) => (lib.members[a] || a).localeCompare(lib.members[b] || b)) : []),
		[lib],
	);

	// ------------------------------------------------------------------ actions
	function setFilter(m: Mode, value: number) {
		setMode(m);
		setN(value);
	}

	function onSort(value: string) {
		const [key, dir] = value.split(':');
		setSortKey(key as SortKey);
		setSortDir(dir === '1' ? 1 : -1);
	}

	// Like the store's tag filters: nothing checked shows everyone's games, and each checked
	// member narrows to the games any of them own.
	function toggleOwner(id: string, on: boolean) {
		const next = new Set(ownerSel ?? []);
		if (on) next.add(id);
		else next.delete(id);
		setOwnerSel(next.size ? next : null);
	}

	const toggleIn = <T,>(set: Set<T>, value: T, on: boolean) => {
		const next = new Set(set);
		if (on) next.add(value);
		else next.delete(value);
		return next;
	};
	function togglePlayers(value: Players, on: boolean) {
		if (following) {
			setSteamPlayer(value, on);
			refreshSteam();
		} else setPlayers((p) => toggleIn(p, value, on));
		setCatBlocked(false);
	}
	const toggleAvail = (value: Avail, on: boolean) => setAvail((a) => toggleIn(a, value, on));
	// Checking a play state unchecks the one it rules out (played and never played, installed and
	// ready to play), as in Steam's filters; the rest combine.
	function togglePlayed(value: Played, on: boolean) {
		if (following) {
			setSteamPlay(value, on);
			refreshSteam();
		} else
			setPlayed((p) => {
				const next = toggleIn(p, value, on);
				if (on) next.delete(PLAY_OPPOSITE[value]);
				return next;
			});
	}

	// Look up store categories for the games the other filters show, most copies first like the
	// size lookups, one at a time through the size service (throttled and cached), while a
	// multiplayer row is checked. The list fills in as they arrive.
	const catState = useRef({ running: false, candidates: playerCandidates, any: false, lib });
	catState.current.candidates = playerCandidates;
	catState.current.any = playerChoice.size > 0;
	catState.current.lib = lib;
	const unknownCats = (): number[] => {
		const { candidates, any, lib: l } = catState.current;
		if (!l || !any) return [];
		const unknown = candidates(l.apps).filter((a: FamilyApp) => catsOf(a.appid) === undefined);
		return sortApps(unknown, { key: 'copies', dir: -1 }).map((a: FamilyApp) => a.appid);
	};
	// Runs after every render, like the extension's, so widening another filter picks up new games.
	useEffect(() => {
		const job = catState.current;
		if (job.running || catBlocked || !playerChoice.size || !unknownCats().length) return;
		job.running = true;
		setCatBusy(true);
		const release = background.pageLookups();
		(async () => {
			let done = 0;
			try {
				for (;;) {
					if (unmounted.current) break;
					const todo = unknownCats();
					if (!todo.length) break;
					const mins = Math.ceil((todo.length * sizes().gapMs) / 60000);
					setCatProgress(`Checking ${todo.length} ${todo.length === 1 ? 'game' : 'games'}...${todo.length > 30 ? ` (about ${mins} min)` : ''}`);
					await sizes().lookupCategories(todo[0]);
					if (++done % 5 === 0) refreshSizes();
				}
				setCatProgress('');
			} catch (e: any) {
				setCatBlocked(true);
				setCatProgress(e?.message || String(e));
			} finally {
				release();
				job.running = false;
				if (!unmounted.current) {
					setCatBusy(false);
					refreshSizes();
				}
			}
		})();
	});

	function chooseDeck(level: DeckLevel) {
		if (following) {
			setSteamDeck(level);
			refreshSteam();
		} else setDeck(level);
		setDeckBlocked(false);
	}

	// Look up Steam Deck ratings for the whole family library once a rating is chosen, many games
	// per request. Games show up as their ratings arrive.
	const deckMissing = (): number[] => (lib && deckLevel !== 'all' ? deckCompat().missing(lib.apps.map((a) => a.appid)) : []);
	useEffect(() => {
		if (deckBusy || deckBlocked || !deckMissing().length) return;
		setDeckBusy(true);
		const todo = deckMissing();
		setDeckProgress(`Checking ${todo.length.toLocaleString()} ${todo.length === 1 ? 'game' : 'games'}...`);
		deckCompat()
			.lookupMany(todo, {
				cancelled: () => unmounted.current,
				onProgress: (done, total) => {
					if (unmounted.current) return;
					setDeckProgress(`Checking ${(total - done).toLocaleString()} ${total - done === 1 ? 'game' : 'games'}...`);
					refreshSizes();
				},
			})
			.then(
				() => !unmounted.current && setDeckProgress(''),
				(e: any) => {
					if (unmounted.current) return;
					setDeckBlocked(true);
					setDeckProgress(e?.message || String(e));
				},
			)
			.finally(() => {
				if (unmounted.current) return;
				setDeckBusy(false);
				refreshSizes();
			});
	});

	// Show only the new games, clearing the other filters so none of them is hidden.
	function toggleOnlyNew() {
		if (!onlyNew) {
			setFilter('gte', 0);
			setQuery('');
			setOwnerSel(null);
			setPlayed(new Set());
			setPlayers(new Set());
			setAvail(new Set(['ok'] as Avail[]));
		}
		setOnlyNew(!onlyNew);
	}
	function dismissWhatsNew() {
		if (lib) writeLastVisit(lib.groupId, newMark);
		setNewIds(new Set());
		setOnlyNew(false);
	}

	async function loadSizesForShown() {
		if (sizeJob) {
			sizeJob.cancel = true;
			return;
		}
		// Most copies first, whatever the table's sort (same order as the browser extension). With a
		// multiplayer row checked, this includes games still waiting for their categories.
		const todo: number[] = sizePrefetchOrder(lib ? playerCandidates(lib.apps) : [], sizes().known);
		if (!todo.length) {
			setSizeProgress('All shown sizes are loaded.');
			return;
		}
		const job = { cancel: false };
		setSizeJob(job);
		const release = background.pageLookups();
		let done = 0;
		try {
			for (const appid of todo) {
				if (job.cancel || unmounted.current) break;
				const mins = Math.ceil(((todo.length - done) * sizes().gapMs) / 60000);
				setSizeProgress(`Loading sizes: ${done} of ${todo.length} (about ${mins} min left)`);
				await sizes().lookup(appid);
				done++;
				if (done % 5 === 0) refreshSizes();
			}
			setSizeProgress(job.cancel ? `Stopped after ${done} games.` : `Loaded ${done} sizes.`);
		} catch (e: any) {
			setSizeProgress(e?.message || String(e));
		} finally {
			release();
			setSizeJob(null);
			refreshSizes();
		}
	}

	function onClearSizes() {
		if (sizeJob || picking || catBusy) return;
		const count = clearSavedSizes();
		const msg = count ? `Cleared ${count} saved ${count === 1 ? 'size' : 'sizes'}.` : 'No sizes were saved.';
		setSizeProgress(msg);
		refreshSizes();
		// Hide the message after a few seconds, like the support link's note, unless something replaced it.
		clearTimeout(clearedTimer.current);
		clearedTimer.current = setTimeout(() => setSizeProgress((p) => (p === msg ? '' : p)), 4000);
	}

	async function onPick() {
		if (picking) return;
		const maxGb = sizeOn ? parseFloat(sizeMax) : null;
		if (sizeOn && !(maxGb! > 0)) {
			setPick({ kind: 'msg', text: 'Enter a max install size above 0 GB.' });
			return;
		}
		setPicking(true);
		const release = background.pageLookups();
		try {
			const r = await pickRandomApp(shown, {
				maxGb,
				allowUnknown,
				sizes: sizes(),
				onProgress: (checked: number) => setPick({ kind: 'msg', text: `Checking install sizes... (${checked} checked)` }),
			});
			if (r.lookups) refreshSizes();
			if (r.app) setPick({ kind: 'app', app: r.app as FamilyApp });
			else if (r.reason === 'empty') setPick({ kind: 'msg', text: 'No games match the current filters.' });
			else if (r.reason === 'lookup-limit')
				setPick({ kind: 'msg', text: `No game under ${maxGb} GB found in the ${r.lookups} checked so far. Pick again to keep looking.` });
			else setPick({ kind: 'msg', text: `None of the shown games are listed at ${maxGb} GB or less.` });
		} catch (e: any) {
			setPick({ kind: 'msg', text: e instanceof RateLimitedError ? e.message : `Something went wrong: ${e?.message || e}` });
		} finally {
			release();
			setPicking(false);
		}
	}

	async function exportCsv() {
		if (!lib) return;
		setExportMsg('Saving...');
		try {
			const r = await saveCsv(toCsv(lib.apps, sizes().known, { excluded }));
			if (r?.ok && r.path) {
				setExportMsg(`Saved to ${r.path}`);
				if (r.folder) openFolder(r.folder);
			} else setExportMsg(r?.error || 'Could not save the CSV.');
		} catch (e: any) {
			setExportMsg(`Could not save the CSV: ${e?.message || e}`);
		}
	}

	function submitPaste() {
		const s = parseLoginValue(pasteValue) as Session | null;
		setPasteValue('');
		if (!s) {
			setView({ kind: 'paste', error: 'That does not look like a steamLoginSecure value.' });
			return;
		}
		pasted.current = s;
		start(s);
	}

	// ------------------------------------------------------------------ render
	const chips = summary
		? [
			{ label: 'All games', value: summary.all, mode: 'gte' as Mode, n: 0 },
			{ label: '1 copy', value: summary.one, mode: 'eq' as Mode, n: 1 },
			{ label: '2 copies', value: summary.two, mode: 'eq' as Mode, n: 2 },
			{ label: '3+ copies', value: summary.threePlus, mode: 'gte' as Mode, n: 3 },
		]
		: [];

	const loading = view.kind === 'status' && !view.error && !view.actions?.length;

	// The filter and picker controls: in the sidebar on the page, and in dialogs in the Big Picture tab.
	const copiesFilters = (
		<>
			{chips.map((c) => (
				<Check
					key={c.label}
					checked={mode === c.mode && n === c.n}
					onChange={(on) => (on ? setFilter(c.mode, c.n) : setFilter('gte', 0))}
				>
					<Counted count={c.value}>{c.label}</Counted>
				</Check>
			))}
			<div className="custom">
				<span>Show games with</span>
				<div className="custom-row">
					<div className="field dd mode">
						<Dropdown
							rgOptions={MODE_OPTIONS}
							selectedOption={mode}
							menuLabel="Show games with"
							strDefaultLabel={MODE_OPTIONS.find((o) => o.data === mode)?.text}
							onChange={(o) => setMode(o.data as Mode)}
						/>
					</div>
					<div className="field num">
						<TextField
							mustBeNumeric
							rangeMin={0}
							aria-label="Number of copies"
							value={String(n)}
							onChange={(e) => setN(parseInt(e.target.value, 10) || 0)}
						/>
					</div>
					<span>copies</span>
				</div>
			</div>
		</>
	);
	const ownerFilters = lib && (
		<>
			{memberOrder.map((id) => (
				<Check key={id} checked={!!ownerSel?.has(id)} onChange={(on) => toggleOwner(id, on)}>
					<Counted count={counts[id] || 0}>{lib.members[id] || id}</Counted>
				</Check>
			))}
			{ownerSel && (
				<TextLink className="side-link" onActivate={() => setOwnerSel(null)}>
					Show every owner
				</TextLink>
			)}
		</>
	);
	const playerFilters = (
		<>
			{playerRows.map(([value, label, tip]) => (
				<Check key={value} checked={playerChoice.has(value)} onChange={(on) => togglePlayers(value, on)}>
					<Counted count={playerCounts[value]} tip={tip}>
						{label}
					</Counted>
				</Check>
			))}
			{(catBusy || catProgress) && (
				<div className="muted progress">
					{catBusy && <Spinner className="spinner" />}
					{catProgress}
				</div>
			)}
		</>
	);
	const availFilters = (['ok', 'no'] as Avail[]).map((value) => (
		<Check key={value} checked={avail.has(value)} onChange={(on) => toggleAvail(value, on)}>
			<Counted count={value === 'ok' ? (lib?.apps.length ?? 0) - excludedCount : excludedCount}>{AVAIL_LABELS[value]}</Counted>
		</Check>
	));
	const playedFilters = playRows.map((value) => (
		<Check key={value} checked={playChoice.has(value)} onChange={(on) => togglePlayed(value, on)}>
			<Counted count={playCount(value)}>{PLAYED_LABELS[value]}</Counted>
		</Check>
	));
	const deckFilters = (
		<>
			{DECK_ROWS.map((r) => (
				<Check key={r.level} checked={deckChoice === r.level} onChange={(on) => chooseDeck(on ? r.level : 'all')}>
					<DeckLabel level={r.level} />
				</Check>
			))}
			{(deckBusy || deckProgress) && (
				<div className="muted progress">
					{deckBusy && <Spinner className="spinner" />}
					{deckProgress}
				</div>
			)}
		</>
	);
	const PLAYERS_HINT = "From each game's store page, checked as needed and saved with install sizes.";
	const AVAIL_HINT = "Some games can't be borrowed: free to play games, and games whose publisher doesn't allow sharing.";
	const newCount = newIds.size;
	const whatsNewText = `${newCount.toLocaleString()} ${newCount === 1 ? 'game' : 'games'} joined your family library since your last visit.`;
	const showNewLabel = onlyNew ? 'Show all games' : newCount === 1 ? 'Show it' : 'Show them';

	const pickOptions = (
		<>
			<Check checked={sizeOn} onChange={setSizeOn}>
				Max install size
			</Check>
			<div className={`size-row${sizeOn ? '' : ' muted'}`}>
				<span>Up to</span>
				<div className="field num">
					<TextField
						mustBeNumeric
						rangeMin={0}
						disabled={!sizeOn}
						aria-label="Maximum install size in GB"
						value={sizeMax}
						onChange={(e) => setSizeMax(e.target.value)}
					/>
				</div>
				<span>GB</span>
			</div>
			<Check checked={allowUnknown} disabled={!sizeOn} onChange={setAllowUnknown}>
				Allow unknown sizes
			</Check>
			<p className="hint">Picks from the games currently shown, so every filter applies.</p>
		</>
	);
	const pickResult = (
		<>
			{pick?.kind === 'msg' && (
				<div className="pick-result msg">
					{picking && <Spinner className="spinner" />}
					{pick.text}
				</div>
			)}
			{pick?.kind === 'app' && (
				<div className="pick-result">
					<Capsule appid={pick.app.appid} kind="header" />
					<TextLink className="pick-title" onActivate={() => openGame(pick.app.appid)}>
						{pick.app.name}
					</TextLink>
					<div className="meta">
						{[
							`${pick.app.copies} ${pick.app.copies === 1 ? 'copy' : 'copies'}`,
							`owned by ${pick.app.owners.join(', ')}`,
							(() => {
								const s = formatSize(sizes().known(pick.app.appid));
								return s && s !== '?' ? `about ${s}` : '';
							})(),
						]
							.filter(Boolean)
							.join(' · ')}
					</div>
					<Button className="wide" onClick={() => runGame(pick.app.appid)}>
						Play in Steam
					</Button>
				</div>
			)}
		</>
	);

	// ------------------------------------------------------------------ Big Picture tab
	const inDialog = (body: ReactNode, extra = '') => (
		// BasicUI is the class on Big Picture's own root, which Steam's dialog styles expect above them.
		<div className={`flt gamepad flt-dialog${steamClasses() ? ' BasicUI' : ''}${extra}`}>
			<style>{STYLES}</style>
			{body}
		</div>
	);
	useSteamModal(
		tiles && filterOpen && !!lib,
		(closeModal) =>
			inDialog(
				<SteamDialog
					title="Family Library Filters"
					closeModal={closeModal}
					description={
						<>
							Choose which family games this {embedded ? 'tab' : 'page'} shows.{' '}
							{rows.length.toLocaleString()} of {pool.length.toLocaleString()} games match.
						</>
					}
				>
					<RadioGroup label="Steam Deck Compatibility:">
						{DECK_ROWS.map((r) => (
							<RadioRow
								key={r.level}
								id={r.level}
								selected={deckChoice === r.level}
								onSelect={() => chooseDeck(r.level)}
								label={r.label}
								description={r.description}
								end={<DeckIcons level={r.level} />}
							/>
						))}
					</RadioGroup>
					<div className="fd-hint">
						{deckBusy && <Spinner className="spinner" />}
						{deckProgress || DECK_HINT}
					</div>
					<FilterBlock title="Copies">
						{chips.map((c) => (
							<CheckRow
								key={c.label}
								checked={mode === c.mode && n === c.n}
								onChange={(on) => (on ? setFilter(c.mode, c.n) : setFilter('gte', 0))}
								label={c.label}
								count={c.value}
							/>
						))}
					</FilterBlock>
					<FilterBlock title="Search" direct>
						{/* Steam's clear button can't be reached with a controller, so X clears instead. Once
						    focused, the box moves to the top of the dialog, clear of the on-screen keyboard. */}
						<Focusable
							className="field search"
							onFocus={(e: React.FocusEvent<HTMLElement>) => {
								const field = e.currentTarget;
								requestAnimationFrame(() => field.scrollIntoView({ block: 'start', behavior: 'smooth' }));
							}}
							onSecondaryButton={query ? () => setQuery('') : undefined}
							onSecondaryActionDescription={query ? 'Clear' : undefined}
						>
							<TextField {...placeholder('Search games')} value={query} onChange={(e) => setQuery(e.target.value)} />
						</Focusable>
					</FilterBlock>
					<FilterBlock title="Exact copy count">
						<div className="custom-row">
							<span>Show games with</span>
							<div className="field dd mode">
								<Dropdown
									rgOptions={MODE_OPTIONS}
									selectedOption={mode}
									menuLabel="Show games with"
									strDefaultLabel={MODE_OPTIONS.find((o) => o.data === mode)?.text}
									onChange={(o) => setMode(o.data as Mode)}
								/>
							</div>
							<div className="field num">
								<TextField
									mustBeNumeric
									rangeMin={0}
									aria-label="Number of copies"
									value={String(n)}
									onChange={(e) => setN(parseInt(e.target.value, 10) || 0)}
								/>
							</div>
							<span>copies</span>
						</div>
					</FilterBlock>
					{lib && (
						<FilterBlock title="Owned by">
							{memberOrder.map((id) => (
								<CheckRow
									key={id}
									checked={!!ownerSel?.has(id)}
									onChange={(on) => toggleOwner(id, on)}
									label={lib.members[id] || id}
									count={counts[id] || 0}
								/>
							))}
							{ownerSel && (
								<Focusable className="fd-check fd-action" onActivate={() => setOwnerSel(null)}>
									Show every owner
								</Focusable>
							)}
						</FilterBlock>
					)}
					<FilterBlock title="Players">
						{playerRows.map(([value, label]) => (
							<CheckRow
								key={value}
								checked={playerChoice.has(value)}
								onChange={(on) => togglePlayers(value, on)}
								label={label}
								count={playerCounts[value]}
							/>
						))}
						<div className="fd-hint">
							{catBusy && <Spinner className="spinner" />}
							{catProgress || PLAYERS_HINT}
						</div>
					</FilterBlock>
					<FilterBlock title="Availability">
						{(['ok', 'no'] as Avail[]).map((value) => (
							<CheckRow
								key={value}
								checked={avail.has(value)}
								onChange={(on) => toggleAvail(value, on)}
								label={AVAIL_LABELS[value]}
								count={value === 'ok' ? (lib?.apps.length ?? 0) - excludedCount : excludedCount}
							/>
						))}
						<div className="fd-hint">{AVAIL_HINT}</div>
					</FilterBlock>
					<FilterBlock title="Play state">
						{playRows.map((value) => (
							<CheckRow
								key={value}
								checked={playChoice.has(value)}
								onChange={(on) => togglePlayed(value, on)}
								label={PLAYED_LABELS[value]}
								count={playCount(value)}
							/>
						))}
					</FilterBlock>
				</SteamDialog>,
				' flt-filters',
			),
		() => setFilterOpen(false),
		dialogParent,
	);
	useSteamModal(
		(tiles || gamepad) && pickOpen && !!lib,
		(closeModal) =>
			inDialog(
				<SteamDialog title="Pick a random game" closeModal={closeModal}>
					<Focusable className="d-actions" flow-children="row">
						<Button primary disabled={picking} onClick={onPick}>
							{pick?.kind === 'app' ? 'Pick again' : 'Pick a game'}
						</Button>
					</Focusable>
					{pickResult}
					<FilterBlock title="Options">{pickOptions}</FilterBlock>
				</SteamDialog>,
			),
		() => setPickOpen(false),
		dialogParent,
	);
	const startPick = (e?: any) => {
		pressed(e);
		setPickOpen(true);
		onPick();
	};
	const showSortMenu = (target?: EventTarget) =>
		showContextMenu(
			<Menu label="Sort by">
				{SORT_OPTIONS.map((o) => (
					<MenuItem key={o.data} onSelected={() => onSort(o.data)}>
						{o.data === `${sortKey}:${sortDir}` ? `${o.text} (current)` : o.text}
					</MenuItem>
				))}
			</Menu>,
			target ?? dialogParent(),
		);
	const showOptionsMenu = (target?: EventTarget) =>
		showContextMenu(
			<Menu label="Family Library">
				<MenuItem disabled={!lib || picking} onSelected={startPick}>
					Pick a random game
				</MenuItem>
				<MenuItem disabled={!lib} onSelected={loadSizesForShown}>
					{sizeJob ? 'Stop loading sizes' : 'Load sizes for shown games'}
				</MenuItem>
				<MenuItem disabled={!!sizeJob || picking || catBusy} onSelected={onClearSizes}>
					Clear saved sizes
				</MenuItem>
				<MenuItem disabled={!lib} onSelected={exportCsv}>
					Export CSV
				</MenuItem>
				<MenuItem onSelected={() => start(undefined, { fresh: true })}>Refresh</MenuItem>
				<MenuItem onSelected={() => showSettingsDialog(dialogParent())}>Settings</MenuItem>
				{supportReady && <MenuItem onSelected={() => openSupport('footer')}>Support this project</MenuItem>}
			</Menu>,
			target ?? dialogParent(),
		);
	// Remembers the element a controller button was pressed on, for dialogs and menus to open from.
	const pressed = (e?: any) => {
		const t: EventTarget | undefined = e?.currentTarget ?? e?.target ?? undefined;
		if (t) pressedOn.current = t;
		return t;
	};
	const openFilters = (e?: any) => {
		pressed(e);
		if (lib) setFilterOpen(true);
	};
	// Once the library shows, move focus to a game instead of leaving it on whatever was focusable
	// while it loaded: in the tab, every time it loads (or reloads); on the page, in either layout,
	// when coming back to it with a controller. Coming back, that is the game that was opened, if it is still listed.
	const backTo = useRef(restored ? { appid: restored.openedAppid } : null);
	useEffect(() => {
		if (view.kind !== 'library' || !lib) return undefined;
		if (!embedded && !(gamepad && backTo.current)) return undefined;
		const frame = requestAnimationFrame(() => {
			const appid = backTo.current?.appid ?? null;
			backTo.current = null;
			const root = anchor.current?.parentElement;
			const games = tiles ? '.g-grid .tile' : '.results .result';
			const opened = appid === null ? null : root?.querySelector<HTMLElement>(`${games}[data-appid="${appid}"]`);
			(opened ?? root?.querySelector<HTMLElement>(games))?.focus();
		});
		return () => cancelAnimationFrame(frame);
	}, [embedded, gamepad, tiles, view.kind, lib]);

	const padButtons = tiles
		? {
			onSecondaryButton: openFilters,
			onSecondaryActionDescription: 'Filter',
			onOptionsButton: (e: any) => showSortMenu(pressed(e)),
			onOptionsActionDescription: 'Sort by',
			onMenuButton: (e: any) => showOptionsMenu(pressed(e)),
			onMenuActionDescription: 'Options',
		}
		: gamepad
			// The list has its own filters and sorting; the menu button still opens Options, where
			// Settings can switch back to tiles.
			? { onMenuButton: (e: any) => showOptionsMenu(pressed(e)), onMenuActionDescription: 'Options' }
			: {};
	// The tab's header sits outside this page, so it reaches these through tabActions.
	useEffect(() => {
		if (!embedded) return undefined;
		tabActions.filter = openFilters;
		tabActions.sort = (e) => showSortMenu(pressed(e));
		tabActions.menu = (e) => showOptionsMenu(pressed(e));
		return () => {
			tabActions.filter = tabActions.sort = tabActions.menu = undefined;
		};
	});
	const activeFilters = [
		query && `"${query}"`,
		!(mode === 'gte' && n === 0) && `${MODE_OPTIONS.find((o) => o.data === mode)?.text} ${n} ${n === 1 ? 'copy' : 'copies'}`,
		ownerSel && `owned by ${[...ownerSel].map((id) => lib?.members[id] || id).join(' or ')}`,
		playerChoice.size > 0 &&
			PLAYER_ROWS.filter(([v]) => playerChoice.has(v))
				.map(([, label]) => label.toLowerCase())
				.join(gamepad ? ' and ' : ' or '),
		excluded === 'only' && "can't be borrowed",
		excluded === 'show' && "including games that can't be borrowed",
		playChoice.size > 0 &&
			playRows
				.filter((v) => playChoice.has(v))
				.map((v) => PLAYED_LABELS[v].toLowerCase())
				.join(' and '),
		deckLevel !== 'all' && `Steam Deck: ${DECK_LABELS[deckLevel]}`,
		onlyNew && 'new since your last visit',
	].filter(Boolean);

	return (
		<Focusable
			className={['flt', gamepad && 'gamepad', tiles && 'tiles', embedded && 'embedded'].filter(Boolean).join(' ')}
			onFocus={tiles ? trackTile : undefined}
			{...padButtons}
		>
			<style>{STYLES}</style>
			{ringOutside && <style>{ringOutside}</style>}
			<span ref={anchor} hidden />

			{!embedded && <div className="top">
				<Focusable className="top-inner" flow-children="row">
					{!embedded && <LogoTile className="logo" />}
					<div className="titles">
						{!embedded && <h1>Family Library Tools</h1>}
						<div className="sub">{lib?.groupName || 'Steam Family library'}</div>
					</div>
					{supportReady && (
						<span>
							<TextLink onActivate={() => openSupport('header')}>Support this project</TextLink>
							{supportNoteEl('header')}
						</span>
					)}
					{view.kind !== 'paste' && (lib || view.kind === 'status') && (
						<Button onClick={() => start(undefined, { fresh: true })}>Refresh</Button>
					)}
				</Focusable>
			</div>}

			<div className="body">
				{view.kind === 'status' && (
					<section className="status">
						{loading && <Spinner className="spinner big" />}
						<div className={view.error ? 'err' : ''}>{view.message}</div>
						{!!view.actions?.length && (
							<Focusable className="status-actions" flow-children="row">
								{view.actions.map((a) => (
									<Button key={a.label} primary={a.primary} onClick={a.onClick}>
										{a.label}
									</Button>
								))}
							</Focusable>
						)}
						{view.tip && (
							<p className="tip">
								{tiles ? (
									<>
										Want this {embedded ? 'tab' : 'page'} to open instantly? Press the menu button, choose <b>Settings</b> and turn on{' '}
										<b>Load my family library when Steam starts</b>.
									</>
								) : (
									<>
										Want this page to open instantly? Turn on <b>Load my family library when Steam starts</b>{' '}
										{HOST_TEXT.settingsPlace}.
									</>
								)}
							</p>
						)}
					</section>
				)}

				{view.kind === 'paste' && (
					<section className="panel">
						<h2>Paste your Steam session</h2>
						<p>
							The plugin could not read your Steam login automatically. As a fallback, sign in to{' '}
							<b>store.steampowered.com</b> in a web browser, press F12, open <b>Application</b> (Chrome, Brave,
							Edge) or <b>Storage</b> (Firefox) &gt; <b>Cookies</b> &gt; <b>https://store.steampowered.com</b>, and
							copy the <b>Value</b> of <b>steamLoginSecure</b>.
						</p>
						<p className="muted">It is kept in memory only and never saved. Treat it like a password and never share it.</p>
						<Focusable className="row" flow-children="row">
							<div className="field grow">
								<TextField
									bIsPassword
									{...placeholder('Paste steamLoginSecure value')}
									value={pasteValue}
									onChange={(e) => setPasteValue(e.target.value)}
									onKeyDown={(e) => e.key === 'Enter' && submitPaste()}
								/>
							</div>
							<Button primary onClick={submitPaste}>
								Use it
							</Button>
						</Focusable>
						<p className="err">{view.error}</p>
						<TextLink onActivate={() => start()}>Back</TextLink>
					</section>
				)}

				{view.kind === 'library' && lib && tiles && (
					<Focusable className="grid-view" flow-children="column">
						<Focusable className="g-bar" flow-children="row">
							<Button primary disabled={picking} onClick={startPick}>
								Pick a random game
							</Button>
							<span className="g-summary">
								{rows.length.toLocaleString()} of {pool.length.toLocaleString()} games
								{activeFilters.length ? `: ${activeFilters.join(', ')}` : ` in ${lib.groupName || 'your family'}`}
							</span>
							<span className="spacer" />
							{(sizeJob || sizeProgress || exportMsg) && (
								<span className="muted progress">
									{sizeJob && <Spinner className="spinner" />}
									{sizeProgress || exportMsg}
								</span>
							)}
							{supportReady && embedded && (
								<span className="g-support">
									<TextLink onActivate={() => openSupport('header')}>Support this project</TextLink>
									{supportNoteEl('header')}
								</span>
							)}
						</Focusable>
						{newCount > 0 && (
							<Focusable className="g-new" flow-children="row">
								<span className="spacer">{whatsNewText}</span>
								<Button onClick={toggleOnlyNew}>{showNewLabel}</Button>
								<Button onClick={dismissWhatsNew}>Dismiss</Button>
							</Focusable>
						)}
						<Focusable key={listKey} className={cx('g-grid', tileClasses()?.grid)} flow-children="grid">
							{rows.map((a, i) => (
								<Tile
									key={a.appid}
									first={i === 0}
									appid={a.appid}
									name={a.name}
									copies={a.copies}
									owners={a.owners}
									size={formatSize(sizes().known(a.appid))}
									isNew={isNew(a) || newIds.has(a.appid)}
									latest={a.acquiredAt ? day(a.acquiredAt) : undefined}
									played={a.playtimeMin! > 0 ? hours(a.playtimeMin!) : undefined}
									reason={a.excluded ? a.excludeReason : null}
									onOpen={(appid) => keepOpened(embedded, seq, appid)}
								/>
							))}
						</Focusable>
						{!rows.length && <p className="status">No games match these filters. Press X to change them.</p>}
					</Focusable>
				)}

				{view.kind === 'library' && lib && !tiles && (
					<Focusable className="layout" flow-children="row">
						<Focusable className="main" flow-children="column">
							<Focusable className="searchbar" flow-children="row">
								<div className="field search">
									<TextField {...placeholder('Search games')} bShowClearAction value={query} onChange={(e) => setQuery(e.target.value)} />
								</div>
								<span className="spacer" />
								<span className="muted">Sort by</span>
								<div className="field dd sort">
									<Dropdown
										rgOptions={SORT_OPTIONS}
										selectedOption={`${sortKey}:${sortDir}`}
										menuLabel="Sort by"
										strDefaultLabel={SORT_OPTIONS.find((o) => o.data === `${sortKey}:${sortDir}`)?.text}
										onChange={(o) => onSort(o.data as string)}
									/>
								</div>
							</Focusable>
							{newCount > 0 && (
								<Focusable className="whats-new" flow-children="row">
									<span>{whatsNewText}</span>
									<TextLink onActivate={toggleOnlyNew}>{showNewLabel}</TextLink>
									<span className="spacer" />
									<TextLink onActivate={dismissWhatsNew}>Dismiss</TextLink>
								</Focusable>
							)}
							<Focusable className="resultsbar" flow-children="row">
								<span>
									{rows.length.toLocaleString()} of {pool.length.toLocaleString()} games match your filters.
								</span>
								<span className="spacer" />
								<span className="muted">{exportMsg}</span>
								<Button onClick={exportCsv}>Export CSV</Button>
							</Focusable>

							<Focusable key={listKey} className="results" flow-children="column">
								{rows.map((a, i) => {
									const entry = sizes().known(a.appid);
									return (
										<Focusable
											key={a.appid}
											{...(i === 0 ? firstPreferred : {})}
											className={`result${a.excluded ? ' excluded' : ''}`}
											data-appid={a.appid}
											onActivate={() => openGame(a.appid)}
											data-tip={a.playtimeMin! > 0 ? `You've played ${hours(a.playtimeMin!)}` : undefined}
										>
											<Capsule appid={a.appid} />
											<div className="r-main">
												<div className="r-name">
													{a.name}
													{(isNew(a) || newIds.has(a.appid)) && <span className="r-tag new">New</span>}
												</div>
												<div className="r-owners">
													{a.owners.join(', ')}
													{/* Steam gives one date per game: when the newest copy joined. */}
													{a.acquiredAt ? ` · Latest copy ${day(a.acquiredAt)}` : ''}
												</div>
												{a.excluded && <div className="r-reason">{a.excludeReason}</div>}
											</div>
											<div className="r-size" data-tip={entry && entry.gb === null ? 'No storage requirement listed on the store page' : undefined}>
												{formatSize(entry)}
											</div>
											<div className="r-copies">
												<b>{a.copies}</b> {a.copies === 1 ? 'copy' : 'copies'}
											</div>
										</Focusable>
									);
								})}
							</Focusable>
							{!rows.length && <p className="status">No games match these filters.</p>}
						</Focusable>

						<Focusable className="side" flow-children="column">
							<Section title="Pick a random game" startClosed>
								<Button primary className="wide" disabled={picking} onClick={onPick}>
									{pick?.kind === 'app' ? 'Pick again' : 'Pick a random game'}
								</Button>
								{pickOptions}
								{pickResult}
							</Section>

							{gamepad && (
								<Section title="Steam Deck compatibility" startClosed>
									{deckFilters}
									<p className="hint">{DECK_HINT}</p>
								</Section>
							)}

							<Section title="Narrow by copies">{copiesFilters}</Section>

							<Section title="Narrow by owner">{ownerFilters}</Section>

							<Section title="Narrow by number of players">
								{playerFilters}
								<p className="hint">{PLAYERS_HINT}</p>
							</Section>

							<Section title="Narrow by availability" startClosed>
								{availFilters}
								<p className="hint">{AVAIL_HINT}</p>
							</Section>

							<Section title="More filters" startClosed>
								{playedFilters}
							</Section>

							<Section title="Install sizes" startClosed>
								<Button className="wide" onClick={loadSizesForShown}>
									{sizeJob ? 'Stop' : 'Load sizes for shown games'}
								</Button>
								<Button className="wide" disabled={!!sizeJob || picking || catBusy} onClick={onClearSizes}>
									Clear saved sizes
								</Button>
								{(sizeJob || sizeProgress) && (
									<div className="muted progress">
										{sizeJob && <Spinner className="spinner" />}
										{sizeProgress}
									</div>
								)}
								<p className="hint">
									Sizes come from each game's listed storage requirement on its store page, so they are estimates. They
									are saved on this computer for 30 days.
								</p>
							</Section>
						</Focusable>
					</Focusable>
				)}
			</div>

			<footer className="footer">
				<span>
					Unofficial tool. Not affiliated with or endorsed by Valve or Steam. Your login stays on this computer and is only
					sent to Steam.
				</span>
				<span className="muted">v{PLUGIN_VERSION}</span>
				{supportReady && (
					<span>
						{SUPPORT_TEXT}{' '}
						<TextLink onActivate={() => openSupport('footer')}>Support this project</TextLink>
						{supportNoteEl('footer')}
					</span>
				)}
			</footer>
		</Focusable>
	);
}
