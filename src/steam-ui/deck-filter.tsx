// The Steam Deck compatibility filter's choices, worded like Steam's own Library Filters, with
// small rating icons. The icons are drawn in currentColor: Steam's rating classes color them when
// they're found (so themes apply), and styles.ts colors them otherwise.
import type { ReactNode } from 'react';

import type { DeckLevel } from './deck-compat';
import { cx, deckIconClasses, steamClasses } from './steam-classes';
type Rating = 'verified' | 'playable' | 'unknown' | 'unsupported';

const RATINGS: Rating[] = ['verified', 'playable', 'unknown', 'unsupported'];

// Steam's class for each rating.
const STEAM_CLASS: Record<Rating, string> = {
	verified: 'SteamDeckCompatVerified',
	playable: 'SteamDeckCompatPlayable',
	unknown: 'SteamDeckCompatUnknown',
	unsupported: 'SteamDeckCompatUnsupported',
};

const ICONS: Record<Rating, ReactNode> = {
	// A disc with a check cut out of it.
	verified: <path fillRule="evenodd" fill="currentColor" d="M8 0a8 8 0 1 0 0 16A8 8 0 1 0 8 0zM6.6 11.6 3.5 8.5l1.3-1.3 1.8 1.8 4.6-4.6 1.3 1.3z" />,
	// A disc with an "i" cut out of it.
	playable: (
		<path
			fillRule="evenodd"
			fill="currentColor"
			d="M8 0a8 8 0 1 0 0 16A8 8 0 1 0 8 0zM7 6.8h2V12H7zM8 3.5a1.1 1.1 0 1 0 0 2.2 1.1 1.1 0 1 0 0-2.2z"
		/>
	),
	// A dashed ring around a question mark.
	unknown: (
		<>
			<circle cx="8" cy="8" r="7" fill="none" stroke="currentColor" strokeWidth="1.6" strokeDasharray="2.2 1.45" />
			<path d="M5.9 6.1a2.1 2.1 0 1 1 3 1.9c-.6.3-.9.7-.9 1.3v.4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
			<circle cx="8" cy="12" r="1" fill="currentColor" />
		</>
	),
	// A ring with a bar across it.
	unsupported: (
		<>
			<circle cx="8" cy="8" r="6.6" fill="none" stroke="currentColor" strokeWidth="2.2" />
			<path d="M3.4 3.4l9.2 9.2" stroke="currentColor" strokeWidth="2.2" />
		</>
	),
};

export function DeckIcon({ rating, inactive }: { rating: Rating; inactive?: boolean }) {
	const steam = deckIconClasses();
	const own = !steam && `flt-deck-${rating}`; // our own color, only when Steam's isn't found
	return (
		<svg
			className={cx(
				'flt-deck-icon',
				own,
				inactive && cx('off', steamClasses()?.compat.Inactive),
				steam?.SteamDeckCompatIcon,
				steam?.[STEAM_CLASS[rating]],
			)}
			viewBox="0 0 16 16"
			aria-hidden="true"
			focusable="false"
		>
			{ICONS[rating]}
		</svg>
	);
}

/** Each choice, from the strictest to all games, with the ratings it keeps. */
export const DECK_ROWS: { level: DeckLevel; label: string; description: string; ratings: Rating[] }[] = [
	{
		level: 'verified',
		label: 'Verified Only',
		description: "Show only games that work naturally with your Deck's built-in controls and display.",
		ratings: ['verified'],
	},
	{
		level: 'playable',
		label: 'Verified and Playable',
		description: 'Show all Verified titles, plus games that are playable but might require extra effort to interact with or configure.',
		ratings: ['verified', 'playable'],
	},
	{
		level: 'untested',
		label: 'Verified, Playable, and Untested',
		description: "Show all Verified and Playable titles, plus games that haven't yet been tested for Deck compatibility.",
		ratings: ['verified', 'playable', 'unknown'],
	},
	{
		level: 'all',
		label: 'All Games',
		description: "Show all games in your library, including those that Steam Deck doesn't run well.",
		ratings: ['verified', 'playable', 'unknown', 'unsupported'],
	},
];

export const DECK_LABELS = Object.fromEntries(DECK_ROWS.map((r) => [r.level, r.label])) as Record<DeckLevel, string>;

/** A choice's label with all four rating icons after it, the ones it leaves out dimmed, as in Steam's filter. */
export function DeckLabel({ level }: { level: DeckLevel }) {
	const row = DECK_ROWS.find((r) => r.level === level)!;
	return (
		<span className="flt-deck-label">
			<span>{row.label}</span>
			<span className="flt-deck-icons">
				<DeckIcons level={level} />
			</span>
		</span>
	);
}

/** All four rating icons, with the ones a choice leaves out dimmed, as on the right of Steam's rows. */
export function DeckIcons({ level }: { level: DeckLevel }) {
	const row = DECK_ROWS.find((r) => r.level === level)!;
	return (
		<>
			{RATINGS.map((r) => (
				<DeckIcon key={r} rating={r} inactive={!row.ratings.includes(r)} />
			))}
		</>
	);
}

export const DECK_HINT = "Steam's own Steam Deck ratings, checked when you choose one and saved for a week.";
