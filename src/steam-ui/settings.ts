// User settings. Every setting is off unless the user turns it on, except the library tab, whose
// default comes from the host (see loadSettings). The host can also rule the tab out (on Decky,
// when TabMaster is installed); it is then off whatever was saved. Background sizes build on the library loaded at
// startup, so they only count as on when that is on too. The new games count stands on its own.
// The list layout only changes how the page looks with a controller.
//
// Saved through the host's plugin config, not the client's localStorage:
// localStorage reaches disk a few seconds late, so a change made just before quitting Steam
// could be lost. The settings are read once when the plugin loads and kept in memory.

export type Settings = { backgroundLibrary: boolean; backgroundSizes: boolean; newCount: boolean; listLayout: boolean; libraryTab: boolean };
export type SettingName = keyof Settings;
/** What is saved. The library tab is only saved once the user changes it, so its default can follow the host. */
export type SavedSettings = Omit<Settings, 'libraryTab'> & { libraryTab?: boolean };
/**
 * Defaults that depend on the host, for settings the user hasn't changed. libraryTabBlockedBy names
 * what rules the library tab out, if anything.
 */
export type SettingDefaults = { libraryTab: boolean; libraryTabBlockedBy?: string };

/** Where settings are saved. The plugin passes one backed by the host's plugin config. */
export type SettingsIo = { load(): Promise<unknown>; save(value: SavedSettings): Promise<void> };

const OFF: SavedSettings = { backgroundLibrary: false, backgroundSizes: false, newCount: false, listLayout: false };
let io: SettingsIo | null = null;
let stored: SavedSettings = { ...OFF };
let defaults: SettingDefaults = { libraryTab: false };
const listeners = new Set<() => void>();

function normalize(value: unknown): SavedSettings {
	const v = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
	const saved: SavedSettings = {
		backgroundLibrary: v.backgroundLibrary === true,
		backgroundSizes: v.backgroundSizes === true,
		newCount: v.newCount === true,
		listLayout: v.listLayout === true,
	};
	if (typeof v.libraryTab === 'boolean') saved.libraryTab = v.libraryTab;
	return saved;
}

/** Read the saved settings. Call once before anything uses them. Never throws. */
export async function loadSettings(source: SettingsIo, hostDefaults?: SettingDefaults) {
	io = source;
	defaults = { libraryTab: false, ...hostDefaults };
	try {
		stored = normalize(await source.load());
	} catch (e) {
		stored = { ...OFF };
		console.warn('[Family Library Tools] Could not read settings', e);
	}
}

const libraryTabOn = () => !defaults.libraryTabBlockedBy && (stored.libraryTab ?? defaults.libraryTab);

/** Replaces the host's defaults (for example once TabMaster is removed) and tells listeners. */
export function setSettingDefaults(hostDefaults: SettingDefaults) {
	defaults = { libraryTab: false, ...hostDefaults };
	listeners.forEach((fn) => fn());
}

/** Settings as saved, before the "needs the library option" rule, with defaults filled in. */
export function getStoredSettings(): Settings {
	return { ...stored, libraryTab: libraryTabOn() };
}

/** What rules the library tab out (shown greyed out), or undefined when it can be turned on. */
export function libraryTabBlockedBy(): string | undefined {
	return defaults.libraryTabBlockedBy;
}

/** Settings in effect. */
export function getSettings(): Settings {
	return {
		backgroundLibrary: stored.backgroundLibrary,
		backgroundSizes: stored.backgroundLibrary && stored.backgroundSizes,
		newCount: stored.newCount,
		listLayout: stored.listLayout,
		libraryTab: libraryTabOn(),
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
