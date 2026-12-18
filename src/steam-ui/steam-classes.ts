// Steam's own class names for its Library Filters dialog, so our Big Picture dialogs look like
// Steam's and pick up the same styles, including any theme that restyles Steam's dialog.
// Steam's class names are hashed and change between client builds, but each comes from a stable
// name in a class map (CompatFilterDialogRow, FilterBucket, ...), which is what we look up here.
// When a map can't be found, the dialogs fall back to our own look in styles.ts.
import { findClassModule } from '../host';

export type ClassMap = Record<string, string>;

export interface SteamClasses {
	/** The dialog frame and its full-width choice rows (Steam Deck compatibility). */
	compat: ClassMap;
	/** The blocks of checkboxes (Players, Play state, ...). */
	filter: ClassMap;
}

// The smallest class map with all of these names. Larger maps can hold the same names with other
// classes (a plain "Active", for one), so every match is collected and the dialog's own map, the
// one with the fewest names, wins.
function find(keys: string[]): ClassMap | null {
	const found: ClassMap[] = [];
	try {
		findClassModule((m: any) => {
			if (m && keys.every((k) => typeof m[k] === 'string')) found.push(m);
			return false;
		});
	} catch {
		return null;
	}
	const size = (m: ClassMap) => Object.keys(m).length;
	return found.sort((a, b) => size(a) - size(b))[0] ?? null;
}

let dialog: SteamClasses | null = null;
let deck: ClassMap | null = null;
let warned = false;

/** Steam's dialog classes, or null to use our own look. */
export function steamClasses(): SteamClasses | null {
	if (!dialog) {
		const compat = find(['CompatFilterDialog', 'CompatFilterDialogRow', 'RadioButton', 'CompatFilterDialogIcons', 'Active', 'Inactive', 'LastFocused']);
		const filter = find(['FilterBucket', 'FilterBucketBoxes', 'FilterBucketLabel', 'Row', 'Checkbox']);
		if (compat && filter) dialog = { compat, filter };
		else if (!warned) {
			warned = true;
			console.warn("[Family Library Tools] Steam's filter dialog styles weren't found, so the dialogs use their own look");
		}
	}
	return dialog;
}

/** Steam's Steam Deck rating icon classes, or null. */
export function deckIconClasses(): ClassMap | null {
	deck ??= find(['SteamDeckCompatVerified', 'SteamDeckCompatPlayable', 'SteamDeckCompatUnknown', 'SteamDeckCompatUnsupported']);
	return deck;
}

export interface TileClasses {
	/** Each grid cell, holding the tile and its glow (hover effects on). */
	cell: string;
	/** The tile itself: its focus lift, shadow and shine. */
	box: string;
	/** The blurred copy of the cover behind a focused or hovered tile. */
	glow: string;
	/** The glow's image. */
	image: string;
	/** The grid. */
	grid: string;
}

let tile: TileClasses | null = null;
let tileTried = 0;
let tileWarned = false;

/** Steam's own library tile classes, or null to use our own look. Steam may load its library's
 * styles after our page first draws, so a failed lookup is tried again after a few seconds. Only
 * names seen in Steam's own tiles are required. */
export function tileClasses(): TileClasses | null {
	if (tile || Date.now() - tileTried < 5000) return tile;
	tileTried = Date.now();
	const item = find(['LibraryItemBox', 'Portrait', 'HoversEnabled']);
	const img = find(['Container', 'Image', 'PortraitImage', 'GreyBackground']);
	const grid = find(['CSSGrid', 'Container']);
	const lib = find(['LibraryImageBackgroundGlow', 'YourCollection']);
	if (item && img && grid && lib)
		tile = {
			cell: cx(item.Draggable, item.HoversEnabled, item.Large),
			box: cx(item.LibraryItemBox, item.Portrait, item.InCollection, item.BasicMode),
			glow: cx(img.Container, img.GreyBackground, img.PortraitImage, lib.LibraryImageBackgroundGlow),
			image: cx(img.Image, img.Visibility, img.Visible),
			grid: cx(grid.CSSGrid, lib.YourCollection),
		};
	else if (!tileWarned) {
		tileWarned = true;
		console.warn("[Family Library Tools] Steam's library tile styles weren't found, so tiles use their own look", {
			item: !!item, image: !!img, grid: !!grid, glow: !!lib,
		});
	}
	return tile;
}

/** Joins class names, skipping empty ones. */
export function cx(...names: (string | false | null | undefined)[]): string {
	return names.filter(Boolean).join(' ');
}
