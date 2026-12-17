// Store page script, shared by the plugins: adds family copy counts to Steam's Store, like the
// browser extension. Runs inside Steam's own store pages (not the client UI), with the plain DOM
// only and no imports. Each plugin loads it its own way and answers its questions through
// StorePageHost (Millennium: webkit/index.ts; Decky: src/store-page-script.ts).
// Only ever adds to Steam's markup, and adds nothing if anything goes wrong.
// Desktop Store, to Steam's own family markers:
// - The "A member of your Steam Family already owns this game" banner on a game page gets the
//   game's copy count and owners.
// - The "In Steam Family Library" tag on a purchase box holding several items (a collection or
//   bundle) gets the range of copies, with each item listed in a tooltip.
// Big Picture's Store (also Game Mode's) has no family markers, so a bar in the same words goes
// under each purchase option that includes family games (see fillGamepadOptions).
// The family library is loaded by the plugin's client script (see store-status.ts).

const BANNER = '#game_area_purchase .game_purchase_area_owned_by_family .family_info p';
const TAG = '.game_area_purchase_game .package_in_library_flag.in_family_library';
const OURS = 'Added by Family Library Tools (unofficial)';
const WAIT_MS = 10_000;
// Big Picture's Store: its class names change with every Steam update, so only these stable hooks
// are used: the section's ID, the carousel class, and the app IDs in the item images.
const GAMEPAD_SECTION = '#FeatureTarget_purchase-options';
const GAMEPAD_OPTIONS = `${GAMEPAD_SECTION} .ScrollSnapCarousel`;
const FAMILY_LABEL = 'In Steam Family Library';

// The plugin's logo tile, the same mark as the browser extension's icon.
const ICON =
	'data:image/svg+xml,' +
	encodeURIComponent(
		'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">' +
			'<rect width="64" height="64" rx="14.08" fill="#1b2838"/>' +
			'<rect x=".5" y=".5" width="63" height="63" rx="13.58" fill="none" stroke="#2a475e"/>' +
			'<g transform="translate(6.4 6.08) scale(.8)">' +
			'<path d="M7 27 L32 7 L57 27" fill="none" stroke="#66c0f4" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>' +
			'<circle cx="24.5" cy="37" r="11" fill="#66c0f4" fill-opacity=".92"/>' +
			'<circle cx="39.5" cy="37" r="11" fill="#1a9fff" fill-opacity=".9"/>' +
			'<circle cx="32" cy="49.5" r="11" fill="#2a475e" fill-opacity=".95"/>' +
			'<circle cx="32" cy="41.5" r="5.5" fill="#ffc440" stroke="#1b2838" stroke-width="2.2"/>' +
			'</g></svg>',
	);

// The banner is a fixed 40px tall, so let it grow when a long owner list wraps.
const STYLES = `
.game_purchase_area_owned_by_family:has(.flt-family) { height:auto; min-height:40px; padding-bottom:8px; }
.flt-family { cursor:default; }
.flt-family img { width:14px; height:14px; margin:0 5px 0 0; vertical-align:-2px; border-radius:3px; }
.package_in_library_flag .flt-family img { width:10px; height:10px; vertical-align:-1px; margin-right:4px; }
#FeatureTarget_purchase-options .ScrollSnapCarousel > :has(> .flt-bpm-bar) { overflow:visible !important; }
.flt-bpm-bar { position:absolute; left:0; right:0; top:calc(100% + 6px); box-sizing:border-box;
  padding:6px 10px; border-radius:2px; background:#3d4450;
  color:#c6d4df; font-size:14px; line-height:20px; cursor:default; }
.flt-bpm-bar b { display:block; color:#fff; font-weight:700; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.flt-bpm-bar b img { width:14px; height:14px; margin-right:6px; vertical-align:-2px; border-radius:3px; }
.flt-bpm-bar span { display:-webkit-box; -webkit-box-orient:vertical; -webkit-line-clamp:2; overflow:hidden; }
.flt-bpm-single span { -webkit-line-clamp:3; }
.flt-bpm-bar .flt-bpm-note { color:#8f98a0; }
.flt-store-tip { position:absolute; z-index:1500; max-width:360px; padding:5px 8px; border-radius:3px;
  background:#c2c2c2; color:#3d3d3f; font:12px/1.4 "Motiva Sans", Arial, Helvetica, sans-serif;
  box-shadow:0 0 3px #000; pointer-events:none; white-space:pre-line; }
`;

export type FamilyStatusReply = { text: string } | null;
export type BundleReply = { tag: string; lines: string[] } | null;
export type OptionBar = { lines: string[]; missing: number } | null;
export type StoreItem = { appid: string; name: string };

/** How the page asks the plugin for counts. Answers never reject: null (or a null entry) means nothing to add. */
export interface StorePageHost {
	familyStatus(appid: string): Promise<FamilyStatusReply>;
	bundleStatus(items: StoreItem[]): Promise<BundleReply>;
	optionsStatus(options: StoreItem[][]): Promise<OptionBar[] | null>;
}

const LOG = '[Family Library Tools]';
let host: StorePageHost | null = null; // set once, by startStorePage

// Call cb once the selector matches, watching briefly in case Steam renders it late.
function whenFound(selector: string, cb: () => void) {
	if (document.querySelector(selector)) {
		cb();
		return;
	}
	const obs = new MutationObserver(() => {
		if (!document.querySelector(selector)) return;
		obs.disconnect();
		clearTimeout(timer);
		cb();
	});
	const timer = setTimeout(() => obs.disconnect(), WAIT_MS);
	obs.observe(document.documentElement, { childList: true, subtree: true });
}

function addStyles() {
	if (document.getElementById('flt-store-style')) return;
	const style = document.createElement('style');
	style.id = 'flt-store-style';
	style.textContent = STYLES;
	document.head.append(style);
}

// A store-style tooltip, like the ones Steam shows on its own pages. Lines are kept.
function addTooltip(el: Element, text: string) {
	let tip: HTMLDivElement | null = null;
	el.addEventListener('mouseenter', (e) => {
		tip = document.createElement('div');
		tip.className = 'flt-store-tip';
		tip.textContent = text;
		document.body.append(tip);
		const r = el.getBoundingClientRect();
		const x = (e as MouseEvent).clientX;
		const left = Math.max(8, Math.min(x - 12, innerWidth - tip.offsetWidth - 8));
		const top = r.bottom + 6 + tip.offsetHeight <= innerHeight ? r.bottom + 6 : r.top - tip.offsetHeight - 6;
		tip.style.left = `${left + scrollX}px`;
		tip.style.top = `${top + scrollY}px`;
	});
	el.addEventListener('mouseleave', () => {
		tip?.remove();
		tip = null;
	});
}

function ourText(text: string) {
	const span = document.createElement('span');
	span.className = 'flt-family';
	const img = document.createElement('img');
	img.src = ICON;
	img.alt = '';
	span.append(' · ', img, text);
	return span;
}

// Game page banner.
function fillBanner() {
	const appid = location.pathname.match(/^\/app\/(\d+)/)?.[1];
	if (!appid) return;
	whenFound(BANNER, async () => {
		const status = await host!.familyStatus(appid);
		const p = document.querySelector(BANNER);
		if (!status?.text || !p || p.querySelector('.flt-family')) return;
		addStyles();
		const span = ourText(status.text);
		addTooltip(span, OURS);
		p.append(span);
	});
}

// The items a purchase box lists, from its capsules and "Includes N items" links, in order.
// Names come from the capsule images first: Steam shortens the link list until "Show more"
// is clicked, cutting names off mid-word.
function boxItems(box: Element): StoreItem[] {
	const items = new Map<string, StoreItem & { full: boolean }>();
	const add = (id: string | undefined, name: string | undefined, full: boolean) => {
		if (!/^\d+$/.test(id || '')) return;
		const prev = items.get(id!);
		if (!prev) items.set(id!, { appid: id!, name: name || '', full });
		else if (name && (!prev.name || (full && !prev.full))) Object.assign(prev, { name, full });
	};
	for (const el of box.querySelectorAll<HTMLElement>('.package_contents_capsule[data-ds-appid], .package_contents a[href*="/app/"]')) {
		const fromLink = el.getAttribute('href')?.match(/\/app\/(\d+)/)?.[1];
		if (fromLink) {
			add(fromLink, el.textContent?.trim(), false);
			continue;
		}
		const ids = String(el.dataset.dsAppid).split(',');
		const alt = el.querySelector('img')?.alt?.trim();
		for (const id of ids) add(id.trim(), ids.length === 1 ? alt : '', true);
	}
	return [...items.values()].map(({ appid, name }) => ({ appid, name }));
}

// Purchase box tags. A box with a single item is the page's own game, which the banner covers.
function fillBundleTags() {
	whenFound(TAG, () => {
		for (const flag of document.querySelectorAll(TAG)) {
			const box = flag.closest('.game_area_purchase_game');
			const items = box ? boxItems(box) : [];
			if (items.length < 2 || flag.querySelector('.flt-family')) continue;
			host!.bundleStatus(items).then((badge) => {
				if (!badge?.tag || flag.querySelector('.flt-family')) return;
				addStyles();
				flag.append(ourText(badge.tag));
				addTooltip(flag, [...badge.lines, '', OURS].join('\n'));
			});
		}
	});
}

// Big Picture's Store: a grey bar under each purchase option that includes family games, worded
// like the desktop Store's family tag ("In Steam Family Library") with our counts under it. A
// game's own option gets its copy count and owners; a collection or bundle gets one line per
// family game, since Big Picture has no tooltips to list them in.
// The options are fixed-size boxes: in a carousel when there are several, or side by side in a
// grid wrapper when there are one or two (one is a full-width row). The bar hangs below its box
// and the carousel or wrapper gets room for the tallest bar under its padding, leaving Steam's
// boxes and controller navigation as they are. Steam rewrites classes when a box gets focus, so
// the room and positioning are inline styles, which Steam leaves alone.
// Bundles list at most BAR_GAMES family games, then one line for the rest, so even a bundle of
// dozens stays small: "and N other items", or when every family game is listed, how many items
// the family library doesn't list (DLC, or games nobody in the family has).
// The page is a single-page app that renders the options late and reuses them when moving to
// another game, so it is watched for as long as it is open, keyed by the games each box lists.
// All boxes waiting for counts are asked about in one call.
type GamepadCard = { key: string; bar: HTMLElement | null };
const gamepadCards = new WeakMap<Element, GamepadCard>();
// A carousel's or wrapper's own bottom padding, read before the bars' room is added to it.
const basePadding = new WeakMap<Element, number>();
const BAR_GAMES = 3; // family games a bundle's bar lists before "and N other items"
const BAR_GAP_PX = 6; // matches top:calc(100% + 6px) in STYLES

function appidFromImage(img: HTMLImageElement): string | null {
	return img.getAttribute('src')?.match(/\/apps\/(\d+)\//)?.[1] ?? null;
}

// The items an option lists ("Includes 2 items"), one entry each and in order, or just the game
// its image shows. A DLC shows its game's image, so an app ID can repeat; the plugin counts each
// repeat as an item the family library doesn't list.
function gamepadItems(card: Element): StoreItem[] {
	const items: StoreItem[] = [];
	for (const li of card.querySelectorAll('li')) {
		const img = li.querySelector('img');
		const appid = img && appidFromImage(img);
		if (appid) items.push({ appid, name: li.textContent?.trim() || '' });
	}
	if (!items.length) {
		const img = card.querySelector<HTMLImageElement>('img[src*="/apps/"]');
		const appid = img && appidFromImage(img);
		if (appid) items.push({ appid, name: '' });
	}
	return items;
}

function gamepadBar({ lines, missing }: { lines: string[]; missing: number }, single: boolean) {
	const bar = document.createElement('div');
	bar.className = single ? 'flt-bpm-bar flt-bpm-single' : 'flt-bpm-bar';
	bar.title = OURS;
	const label = document.createElement('b');
	const img = document.createElement('img');
	img.src = ICON;
	img.alt = '';
	label.append(img, FAMILY_LABEL);
	bar.append(label);
	const shown = lines.slice(0, BAR_GAMES);
	for (const line of shown) {
		const row = document.createElement('span');
		row.textContent = line;
		bar.append(row);
	}
	const hidden = lines.length - shown.length;
	const rest = hidden + missing;
	if (rest > 0) {
		const note = document.createElement('span');
		note.className = 'flt-bpm-note';
		if (hidden) note.textContent = rest === 1 ? 'and 1 other item' : `and ${rest} other items`;
		else note.textContent = rest === 1 ? "1 item isn't in the family library" : `${rest} items aren't in the family library`;
		bar.append(note);
	}
	return bar;
}

type GamepadOption = { card: Element; container: Element; sole: boolean };

function placeBar({ card, container }: GamepadOption, bar: HTMLElement) {
	if (!(card instanceof HTMLElement)) return;
	if (getComputedStyle(card).position === 'static') card.style.setProperty('position', 'relative', 'important');
	card.append(bar);
	makeRoom(container);
}

function showBar(option: GamepadOption, entry: GamepadCard, reply: OptionBar, single: boolean) {
	if (!reply?.lines?.length || gamepadCards.get(option.card) !== entry) return; // nothing to add, or the box moved on
	addStyles();
	entry.bar = gamepadBar(reply, single);
	placeBar(option, entry.bar);
}

// The purchase options on the page, each with the carousel or wrapper to make room in. Without a
// carousel, each box is the element around a box's button. A lone full-width row shows no game
// image, so its game comes from the page address.
function gamepadOptions(): GamepadOption[] {
	const carousels = document.querySelectorAll(GAMEPAD_OPTIONS);
	if (carousels.length) {
		return [...carousels].flatMap((container) => [...container.children].map((card) => ({ card, container, sole: false })));
	}
	const buttons = [...document.querySelectorAll(`${GAMEPAD_SECTION} [role="button"].Panel`)];
	const options: GamepadOption[] = [];
	for (const button of buttons) {
		const card = button.parentElement;
		const container = card?.parentElement;
		if (card && container) options.push({ card, container, sole: buttons.length === 1 });
	}
	return options;
}

const pageAppid = () => location.pathname.match(/^\/app\/(\d+)/)?.[1] ?? null;

// Room under a carousel or wrapper for its tallest bar, below its own padding, so the gap below
// the bars stays Steam's own.
function makeRoom(container: Element) {
	if (!(container instanceof HTMLElement)) return;
	let tallest = 0;
	for (const bar of container.querySelectorAll<HTMLElement>('.flt-bpm-bar')) tallest = Math.max(tallest, bar.offsetHeight);
	if (!tallest) {
		container.style.removeProperty('padding-bottom');
		return;
	}
	if (!basePadding.has(container)) basePadding.set(container, parseFloat(getComputedStyle(container).paddingBottom) || 0);
	container.style.setProperty('padding-bottom', `${basePadding.get(container)! + tallest + BAR_GAP_PX}px`, 'important');
}

function fillGamepadOptions() {
	let queued = false;
	const scan = () => {
		queued = false;
		const waiting: Array<{ option: GamepadOption; entry: GamepadCard; items: StoreItem[] }> = [];
		try {
			for (const option of gamepadOptions()) {
				const { card, container, sole } = option;
				let items = gamepadItems(card);
				const appid = pageAppid();
				if (sole && !items.length && appid) items = [{ appid, name: '' }];
				const key = items.map((i) => i.appid).join(',');
				const known = gamepadCards.get(card);
				if (known?.key === key) {
					if (known.bar && !known.bar.isConnected) placeBar(option, known.bar); // Steam re-rendered it
					continue;
				}
				if (known?.bar) {
					known.bar.remove();
					makeRoom(container);
				}
				const entry: GamepadCard = { key, bar: null };
				gamepadCards.set(card, entry);
				if (items.length) waiting.push({ option, entry, items });
			}
		} catch (e) {
			console.warn(LOG, 'Big Picture store script failed', e);
		}
		if (!waiting.length) return;
		host!.optionsStatus(waiting.map((w) => w.items)).then((reply) => {
			if (!Array.isArray(reply)) return;
			waiting.forEach((w, i) => showBar(w.option, w.entry, reply[i] ?? null, w.items.length === 1));
		});
	};
	new MutationObserver(() => {
		if (queued) return;
		queued = true;
		setTimeout(scan, 250);
	}).observe(document.documentElement, { childList: true, subtree: true });
	scan();
}

/** Start on a store page. Does nothing on other pages or if already started. */
export function startStorePage(pageHost: StorePageHost) {
	if (location.hostname !== 'store.steampowered.com' || host) return;
	host = pageHost;
	try {
		if (navigator.userAgent.includes('Valve Steam Gamepad')) {
			fillGamepadOptions(); // Big Picture's Store
			return;
		}
		fillBanner();
		fillBundleTags();
	} catch (e) {
		console.warn(LOG, 'Store page script failed', e); // never break Steam's page
	}
}
