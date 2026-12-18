// The Steam Deck compatibility filter's choices, worded like Steam's own Library Filters, with
// small rating icons in the same colors. The ratings come from ../core/deck-compat.js.
import type { ReactNode } from 'react';

import type { DeckLevel } from './deck-compat';
type Rating = 'verified' | 'playable' | 'unknown' | 'unsupported';

const ICONS: Record<Rating, ReactNode> = {
	verified: (
		<>
			<circle cx="8" cy="8" r="8" fill="#59bf40" />
			<path d="M4.4 8.3l2.4 2.4 4.8-5" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
		</>
	),
	playable: (
		<>
			<circle cx="8" cy="8" r="8" fill="#ffc82c" />
			<circle cx="8" cy="4.6" r="1.1" fill="#1a1a1a" />
			<rect x="7" y="6.8" width="2" height="5.2" rx="1" fill="#1a1a1a" />
		</>
	),
	unknown: (
		<>
			<circle cx="8" cy="8" r="8" fill="#8f98a0" />
			<path d="M5.9 6.1a2.1 2.1 0 1 1 3 1.9c-.6.3-.9.7-.9 1.3v.4" fill="none" stroke="#1a1a1a" strokeWidth="1.7" strokeLinecap="round" />
			<circle cx="8" cy="12" r="1" fill="#1a1a1a" />
		</>
	),
	unsupported: (
		<>
			<circle cx="8" cy="8" r="6.6" fill="none" stroke="#8f98a0" strokeWidth="2.2" />
			<path d="M3.4 12.6l9.2-9.2" stroke="#8f98a0" strokeWidth="2.2" />
		</>
	),
};

export function DeckIcon({ rating }: { rating: Rating }) {
	return (
		<svg className="flt-deck-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
			{ICONS[rating]}
		</svg>
	);
}

/** Each choice, from the strictest to all games, with the ratings it keeps. */
export const DECK_ROWS: { level: DeckLevel; label: string; ratings: Rating[] }[] = [
	{ level: 'verified', label: 'Verified only', ratings: ['verified'] },
	{ level: 'playable', label: 'Verified and Playable', ratings: ['verified', 'playable'] },
	{ level: 'untested', label: 'Verified, Playable and Untested', ratings: ['verified', 'playable', 'unknown'] },
	{ level: 'all', label: 'All games', ratings: ['verified', 'playable', 'unknown', 'unsupported'] },
];

export const DECK_LABELS = Object.fromEntries(DECK_ROWS.map((r) => [r.level, r.label])) as Record<DeckLevel, string>;

/** A choice's label with its rating icons in front, as in Steam's filter. */
export function DeckLabel({ level }: { level: DeckLevel }) {
	const row = DECK_ROWS.find((r) => r.level === level)!;
	return (
		<span className="flt-deck-label">
			<span className="flt-deck-icons">
				{row.ratings.map((r) => (
					<DeckIcon key={r} rating={r} />
				))}
			</span>
			{row.label}
		</span>
	);
}

export const DECK_HINT = "Steam's own Steam Deck ratings, checked when you choose one and saved for a week.";
