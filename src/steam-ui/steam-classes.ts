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

/** Joins class names, skipping empty ones. */
export function cx(...names: (string | false | null | undefined)[]): string {
	return names.filter(Boolean).join(' ');
}
