// User settings. Every setting is off unless the user turns it on. Background sizes build on
// the library loaded at startup, so they only count as on when that is on too. The new games
// count stands on its own. The list layout only changes how the page looks with a controller.
//
// Saved through the host's plugin config, not the client's localStorage:
// localStorage reaches disk a few seconds late, so a change made just before quitting Steam
// could be lost. The settings are read once when the plugin loads and kept in memory.

export type Settings = { backgroundLibrary: boolean; backgroundSizes: boolean; newCount: boolean; listLayout: boolean };
export type SettingName = keyof Settings;

/** Where settings are saved. The plugin passes one backed by the host's plugin config. */
export type SettingsIo = { load(): Promise<unknown>; save(value: Settings): Promise<void> };

const OFF: Settings = { backgroundLibrary: false, backgroundSizes: false, newCount: false, listLayout: false };
let io: SettingsIo | null = null;
let stored: Settings = { ...OFF };
const listeners = new Set<() => void>();

function normalize(value: unknown): Settings {
	const v = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
	return {
		backgroundLibrary: v.backgroundLibrary === true,
		backgroundSizes: v.backgroundSizes === true,
		newCount: v.newCount === true,
		listLayout: v.listLayout === true,
	};
}

/** Read the saved settings. Call once before anything uses them. Never throws. */
export async function loadSettings(source: SettingsIo) {
	io = source;
	try {
		stored = normalize(await source.load());
	} catch (e) {
		stored = { ...OFF };
		console.warn('[Family Library Tools] Could not read settings', e);
	}
}

/** Settings as saved, before the "needs the library option" rule. */
export function getStoredSettings(): Settings {
	return { ...stored };
}

/** Settings in effect. */
export function getSettings(): Settings {
	return {
		backgroundLibrary: stored.backgroundLibrary,
		backgroundSizes: stored.backgroundLibrary && stored.backgroundSizes,
		newCount: stored.newCount,
		listLayout: stored.listLayout,
	};
}

/** Calls fn after any setting changes, so an open page can follow it. Returns the unsubscribe. */
export function onSettingsChange(fn: () => void): () => void {
	listeners.add(fn);
	return () => {
		listeners.delete(fn);
	};
}

/** Change a setting. It takes effect at once; saving finishes in the background. Never throws. */
export async function setSetting(name: SettingName, on: boolean) {
	stored = { ...stored, [name]: on === true };
	listeners.forEach((fn) => fn());
	try {
		await io?.save({ ...stored });
	} catch (e) {
		console.warn('[Family Library Tools] Could not save settings', e);
	}
}
