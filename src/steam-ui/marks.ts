// "Since your last visit" dates per family group. Each is Steam's date for the newest game seen,
// so, like the extension's, they only move forward: if the newest game leaves the library (a
// member leaves), an older date never brings games back as new.

export type Marks = Record<string, number>;

/** The marks with this one saved, or null when there is nothing to save (missing, or not newer). */
export function withMark(all: Marks, groupId: string, mark: number | null): Marks | null {
	if (!groupId || !(mark! > 0) || (Number(all[groupId]) || 0) >= mark!) return null;
	return { ...all, [groupId]: mark! };
}
