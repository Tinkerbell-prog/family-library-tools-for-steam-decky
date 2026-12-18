// Pieces of the Family Library tab in Big Picture mode, laid out like Steam's own library tabs:
// a grid of game tiles, with the filters, sorting and options in Steam's dialogs and menus.
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { DialogCheckbox, Focusable, ModalPosition, showModal, type ShowModalResult } from '../host';
import { openLibraryApp } from './navigation';
import { cx, steamClasses, tileClasses } from './steam-classes';

const ART = 'https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps';

// A game's tall library art. Games without it get their wide header art over a blurred copy of
// itself, as Steam's own library does, and games with neither get their name on a plain tile.
function Poster({ appid, name }: { appid: number; name: string }) {
	const [art, setArt] = useState<'tall' | 'wide' | 'none'>('tall');
	if (art === 'tall')
		return <img className="t-art" loading="lazy" alt="" src={`${ART}/${appid}/library_600x900.jpg`} onError={() => setArt('wide')} />;
	if (art === 'wide') {
		const src = `${ART}/${appid}/header.jpg`;
		return (
			<div className="t-art t-wide">
				<img className="t-blur" loading="lazy" alt="" src={src} />
				<img className="t-head" loading="lazy" alt="" src={src} onError={() => setArt('none')} />
			</div>
		);
	}
	return <div className="t-art t-noart">{name}</div>;
}

// Steam's glow behind a focused or hovered tile: a blurred copy of the cover, drawn by Steam's own
// styles when it follows the tile. Games without tall art get none.
function Glow({ appid, className, image }: { appid: number; className: string; image: string }) {
	const [art, setArt] = useState(true);
	if (!art) return null;
	return (
		<div className={className}>
			<img className={image} loading="lazy" alt="" src={`${ART}/${appid}/library_600x900.jpg`} onError={() => setArt(false)} />
		</div>
	);
}

// A game tile. The details show over the art when the tile is focused, like Steam's own tiles.
// With Steam's tile classes (steam-classes.ts) it is laid out like Steam's: the tile, then its glow,
// in one grid cell, so Steam's styles and themes give it the same focus lift, shine and glow.
export function Tile({
	appid,
	name,
	copies,
	owners,
	size,
	isNew,
	latest,
	played,
	reason,
	onOpen,
	first,
}: {
	appid: number;
	name: string;
	copies: number;
	owners: string[];
	size: string;
	isNew?: boolean;
	latest?: string; // the date the newest copy joined
	played?: string; // the signed-in user's playtime
	reason?: string | null; // why it can't be borrowed
	onOpen?: (appid: number) => void; // called before the game's library page opens
	first?: boolean; // the grid's first tile, where the controller enters a fresh grid
}) {
	const preferred = first ? ({ preferredFocus: true } as {}) : {};
	const steam = tileClasses();
	const tile = (
		<Focusable
			{...preferred}
			className={cx('tile', reason && 'excluded', steam && 'steam', steam?.box)}
			data-appid={appid}
			onActivate={() => {
				onOpen?.(appid);
				openLibraryApp(appid);
			}}
			onOKActionDescription="Open"
		>
			<Poster appid={appid} name={name} />
			{isNew && <span className="t-new">New</span>}
			<span className="t-copies">
				{copies} {copies === 1 ? 'copy' : 'copies'}
			</span>
			<div className="t-info">
				<div className="t-name">{name}</div>
				<div className="t-owners">{owners.join(', ')}</div>
				{reason && <div className="t-reason">{reason}</div>}
				{latest && <div className="t-date">Latest copy {latest}</div>}
				{played && <div className="t-date">You've played {played}</div>}
				{size && size !== '?' && <div className="t-size">About {size}</div>}
			</div>
		</Focusable>
	);
	if (!steam) return tile;
	return (
		<div className={cx('t-cell', steam.cell)}>
			{tile}
			<Glow appid={appid} className={steam.glow} image={steam.image} />
		</div>
	);
}

// A dialog laid out like Steam's own Library Filters dialog: a bordered panel with a large title
// and a short description, closed with B or a click outside. It uses Steam's own classes and
// structure when they can be found (see steam-classes.ts), so it looks the same and follows themes.
// Rows at the top of a dialog scroll it all the way up when focused, so the title (which can't take
// focus) comes back into view, as in Steam's own dialog.
const ScrollToTop = createContext<() => void>(() => {});

export function SteamDialog({
	title,
	description,
	closeModal,
	children,
}: {
	title: string;
	description?: ReactNode;
	closeModal: () => void;
	children: ReactNode;
}) {
	const Position = ModalPosition as any;
	const scroller = useRef<HTMLDivElement>(null);
	const toTop = useCallback(() => scroller.current?.scrollTo({ top: 0, behavior: 'smooth' }), []);
	const steam = steamClasses();
	const c = steam?.compat;
	const f = steam?.filter;
	return (
		<Position onEscKeypress={closeModal} padding="none">
			<ScrollToTop.Provider value={toTop}>
				<div className={cx('fd-scroll', c?.DialogWrapper)} ref={scroller}>
					<div role="dialog" className={c ? c.CompatFilterDialog : 'fd-box'}>
						<div role="heading" aria-level={2} className={c ? 'DialogHeader' : undefined}>
							<span className={c ? c.CompatFilterDialogTitle : 'fd-title'}>{title}</span>
						</div>
						<div className={c ? cx('DialogBody', c.DialogBody) : undefined}>
							{description && <div className={c ? c.CompatFilterDialogDescription : 'fd-desc'}>{description}</div>}
							<div className={f?.Container}>
								<div className={f?.Filters}>
									<Focusable className={f ? f.FilterArea : 'fd-body'} flow-children="column">
										{children}
									</Focusable>
								</div>
							</div>
						</div>
					</div>
				</div>
			</ScrollToTop.Provider>
		</Position>
	);
}

// Which row of a group of choices had focus last. Steam shows that row's description.
const LastFocused = createContext<{ last: string | null; setLast: (key: string) => void }>({ last: null, setLast: () => {} });

// A group of full-width choice rows, like Steam's Steam Deck compatibility filter, with an optional
// label above it.
export function RadioGroup({ label, children }: { label?: string; children: ReactNode }) {
	const [last, setLast] = useState<string | null>(null);
	const c = steamClasses()?.compat;
	return (
		<div className="fd-group">
			{label && <div>{label}</div>}
			<LastFocused.Provider value={{ last, setLast }}>
				<Focusable className={c ? c.CompatFilterOptions : 'fd-rows'} flow-children="column" role="radiogroup">
					{children}
				</Focusable>
			</LastFocused.Provider>
		</div>
	);
}

// One choice in a RadioGroup. Its description shows while it's the group's last focused row, and
// `end` (icons) or `count` show at the right.
export function RadioRow({
	id,
	selected,
	onSelect,
	label,
	description,
	end,
	count,
}: {
	id: string;
	selected: boolean;
	onSelect: () => void;
	label: ReactNode;
	description?: ReactNode;
	end?: ReactNode;
	count?: number;
}) {
	const scroll = { fnScrollIntoViewHandler: useContext(ScrollToTop) } as {};
	const { last, setLast } = useContext(LastFocused);
	const c = steamClasses()?.compat;
	const focused = last === id;
	return (
		<Focusable
			role="radio"
			aria-checked={selected}
			className={c ? cx(c.CompatFilterDialogRow, selected && c.Active, focused && c.LastFocused) : cx('fd-radio', selected && 'on', focused && 'last')}
			noFocusRing
			onActivate={onSelect}
			onFocus={() => setLast(id)}
			{...scroll}
		>
			<div className={c ? c.RadioButton : 'fd-dot'} />
			<div className="fd-label">
				<div className={c?.CompatFilterLabel}>{label}</div>
				{description && <div className={c ? c.CompatFilterDescription : 'fd-rdesc'}>{description}</div>}
			</div>
			{end && <div className={c ? c.CompatFilterDialogIcons : 'fd-icons'}>{end}</div>}
			{count !== undefined && <div className="fd-count">{count.toLocaleString()}</div>}
		</Focusable>
	);
}

// Steam's navigation props that the hosts' Focusable types don't list.
type NavProps = { navRef?: { current: any }; childFocusDisabled?: boolean };

// A titled block of options, like the Players and Play state blocks in Steam's filters. As in
// Steam's dialog, the controller moves from block to block: A goes into a block to change its
// options and B comes back out. `direct` blocks (a lone search box) skip that step.
export function FilterBlock({ title, direct, children }: { title: string; direct?: boolean; children: ReactNode }) {
	const [open, setOpen] = useState(false);
	const block = useRef<any>(null);
	const boxes = useRef<any>(null);
	const boxesEl = useRef<HTMLDivElement>(null);
	const f = steamClasses()?.filter;
	const entered = direct || open;
	useEffect(() => {
		if (!open) return;
		// Move into the block once its options can take focus.
		if (boxes.current?.TakeFocus) boxes.current.TakeFocus();
		else boxesEl.current?.querySelector<HTMLElement>('.Focusable')?.focus();
	}, [open]);
	const blockNav: NavProps = direct ? {} : { navRef: block, childFocusDisabled: !open };
	const boxesNav: NavProps = { navRef: boxes };
	return (
		<Focusable
			role={direct ? undefined : 'button'}
			aria-label={title}
			className={f ? f.FilterBucket : 'fd-block'}
			flow-children="column"
			noFocusRing
			onActivate={direct ? undefined : () => setOpen(true)}
			onOKActionDescription={entered ? undefined : 'Change'}
			// Leaving the block with the controller closes it again.
			onBlur={(e: React.FocusEvent<HTMLDivElement>) => {
				if (open && !e.currentTarget.contains(e.relatedTarget as Node | null)) setOpen(false);
			}}
			{...(blockNav as {})}
		>
			<div className={f ? f.FilterBucketLabel : 'fd-block-title'}>{title}</div>
			<Focusable
				ref={boxesEl}
				className={f ? f.FilterBucketBoxes : 'fd-boxes'}
				flow-children="column"
				onCancel={
					direct
						? undefined
						: (e: CustomEvent) => {
								e.stopPropagation();
								setOpen(false);
								if (block.current?.TakeFocus) block.current.TakeFocus();
								else boxesEl.current?.parentElement?.focus();
							}
				}
				onCancelActionDescription={direct ? undefined : 'Back'}
				{...(boxesNav as {})}
			>
				{children}
			</Focusable>
		</Focusable>
	);
}

// A checkbox row inside a FilterBlock, with an optional game count after the name.
export function CheckRow({
	checked,
	disabled,
	onChange,
	label,
	count,
}: {
	checked: boolean;
	disabled?: boolean;
	onChange: (on: boolean) => void;
	label: ReactNode;
	count?: number;
}) {
	const f = steamClasses()?.filter;
	// As in Steam's filters, the whole row lights up when focused, so the checkbox draws no focus ring.
	const noRing = { noFocusRing: true } as {};
	return (
		<Focusable className={f ? cx(f.Row, f.NotMoving) : 'fd-check'}>
			<DialogCheckbox
				{...noRing}
				controlled
				checked={checked}
				disabled={disabled}
				onChange={onChange}
				label={label}
				bottomSeparator="none"
				className={f?.Checkbox}
			/>
			{count !== undefined && <div className="fd-count">{count.toLocaleString()}</div>}
		</Focusable>
	);
}

type Render = (closeModal: () => void) => ReactNode;

// What a live dialog shows, and who to tell when that changes.
interface Live {
	render: (closeModal?: () => void) => ReactNode;
	listeners: Set<() => void>;
}

// The dialog's own component. Steam draws it outside the page, so it redraws itself whenever the
// page hands it new content. Steam gives it closeModal, which is passed on to the content.
function LiveDialog({ live, closeModal }: { live: Live; closeModal?: () => void }) {
	const [, redraw] = useState(0);
	useEffect(() => {
		const fn = () => redraw((n) => n + 1);
		live.listeners.add(fn);
		return () => {
			live.listeners.delete(fn);
		};
	}, [live]);
	return <>{live.render(closeModal)}</>;
}

// The window an element belongs to. Steam's dialogs are managed per window, so they take the
// window itself as their parent (menus take an element).
export function windowOf(target: EventTarget | null | undefined): Window | undefined {
	if (!target) return undefined;
	if ((target as Window).document && (target as Window).window === target) return target as Window;
	return (target as Node).ownerDocument?.defaultView ?? undefined;
}

// Shows a Steam dialog while `open` is true, kept in step with the page's state. Closing it (B,
// Done or a click outside) calls onClosed. `parent` is an element in the window the dialog belongs
// to: without one the host may look for the desktop window, which fails in Big Picture.
export function useSteamModal(open: boolean, render: Render, onClosed: () => void, parent: () => EventTarget | null | undefined) {
	const handle = useRef<ShowModalResult | null>(null);
	const live = useRef<Live>({
		render: () => null,
		listeners: new Set(),
	}).current;
	const closed = useRef(onClosed);
	closed.current = onClosed;
	live.render = (closeModal) =>
		render(() => {
			const h = handle.current;
			handle.current = null;
			if (closeModal) closeModal();
			else h?.Close();
			closed.current();
		});

	useEffect(() => {
		if (open && !handle.current) {
			handle.current = showModal(<LiveDialog live={live} />, windowOf(parent()), {
				strTitle: 'Family Library',
				bHideMainWindowForPopouts: false,
				fnOnClose: () => {
					handle.current = null;
					closed.current();
				},
			});
		} else if (!open && handle.current) {
			const h = handle.current;
			handle.current = null;
			h.Close();
		}
		live.listeners.forEach((fn) => fn());
	});
	useEffect(
		() => () => {
			const h = handle.current;
			handle.current = null;
			h?.Close();
		},
		[],
	);
}
