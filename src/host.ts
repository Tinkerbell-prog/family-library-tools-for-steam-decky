// Everything the shared client UI in ./steam-ui needs from the plugin host, for Decky Loader.
// The files in ./steam-ui import Steam's components and the host's services only from here.
//
// @decky/ui is not bundled: the build points it at the copy Decky Loader itself loaded, which is
// older on Steam's stable channel than on the beta. Use only components both have.
import { Component, type ReactNode } from 'react';
import { callable } from '@decky/api';
import {
	ConfirmModal,
	DialogButton,
	DialogButtonPrimary,
	DialogCheckbox,
	Dropdown,
	ErrorBoundary as deckyErrorBoundary,
	fakeRenderComponent,
	Field,
	findClassModule,
	findInReactTree,
	findModule,
	findModuleExport,
	Focusable,
	focusRingClasses,
	getReactRoot,
	Menu,
	MenuItem,
	ModalPosition as deckyModalPosition,
	Navigation,
	showContextMenu,
	showModal,
	Spinner,
	TextField,
	Toggle,
} from '@decky/ui';
import { PLUGIN_VERSION } from './config';
import type { SettingDefaults } from './steam-ui/settings';

// Steam's dialog frame: it places a dialog on screen and closes it with B or Esc. Decky's lookup can
// return a different component on current Steam builds, which leaves an empty, stuck overlay. The
// frame is the only component whose code names ModalPosition, so it is looked up that way, with
// Decky's as the fallback.
const ModalPosition: typeof deckyModalPosition = (() => {
	try {
		return (
			findModuleExport((e: unknown) => typeof e === 'function' && Function.prototype.toString.call(e).includes('ModalPosition')) ??
			deckyModalPosition
		);
	} catch {
		return deckyModalPosition;
	}
})();

// Steam's error boundary, which Decky also finds at runtime. If it isn't found, a plain one that
// hides what failed (and logs it) keeps a broken tab or button from taking Steam's UI down with it.
class QuietBoundary extends Component<{ children?: ReactNode }, { failed: boolean }> {
	state = { failed: false };
	static getDerivedStateFromError() {
		return { failed: true };
	}
	componentDidCatch(e: unknown) {
		console.warn('[Family Library Tools] Part of the plugin failed to draw', e);
	}
	render() {
		return this.state.failed ? null : this.props.children;
	}
}
const ErrorBoundary: typeof deckyErrorBoundary = deckyErrorBoundary ?? (QuietBoundary as unknown as typeof deckyErrorBoundary);

export {
	ConfirmModal,
	DialogButton,
	DialogButtonPrimary,
	DialogCheckbox,
	Dropdown,
	fakeRenderComponent,
	Field,
	findClassModule,
	findInReactTree,
	findModule,
	Focusable,
	focusRingClasses,
	getReactRoot,
	Menu,
	MenuItem,
	ErrorBoundary,
	ModalPosition,
	Navigation,
	PLUGIN_VERSION,
	showContextMenu,
	showModal,
	Spinner,
	TextField,
	Toggle,
};
export type { DialogButtonProps, ShowModalResult, TextFieldProps } from '@decky/ui';

/** Wording that depends on where the host shows the plugin. */
export const HOST_TEXT = {
	/** Where the settings live, after "Turn on <setting>". */
	settingsPlace: 'in the Family Library Tools panel of the Quick Access menu',
	/** The controller interface the page adapts to. */
	gamepadMode: 'Game Mode',
	/** Where the new games count shows. */
	countPlaces: 'in the Family Library Tools panel of the Quick Access menu and on the library tab',
};

export type Cookie = { name: string; value: string; domain?: string };

const readLoginCookies = callable<[domains: string[]], Cookie[]>('read_login_cookies');

/**
 * The client's Steam login cookies for these hosts, read by the Python backend (main.py) from
 * the client's own cookie store. Empty when they can't be read. Never throws.
 */
export async function readCookies(domains: string[]): Promise<Cookie[]> {
	try {
		const cookies = await readLoginCookies(domains);
		return Array.isArray(cookies) ? cookies : [];
	} catch (_) {
		return [];
	}
}

type SteamGetResult = { status: number; body?: string; error?: string };

/** A GET to a Steam host through the Python backend (main.py), which only talks to Steam. */
export const steamGet = callable<[url: string], SteamGetResult>('steam_get');

export type SaveCsvResult = { ok?: boolean; path?: string; folder?: string; error?: string };

/** Save the CSV export to the Downloads folder through the Python backend (main.py). */
export const saveCsv = callable<[csv: string], SaveCsvResult>('save_csv');

// The plugin's settings file, kept by the Python backend in Decky's settings folder. It is written
// to disk right away, unlike the client's localStorage.
const configGet = callable<[key: string], unknown>('config_get');
const configSet = callable<[key: string, value: unknown], void>('config_set');

export const config = {
	get: (key: string): Promise<unknown> => configGet(key),
	set: (key: string, value: unknown): Promise<void> => configSet(key, value),
};

/**
 * Searches inside Steam's modules, not just their exports. Decky 4.0's @decky/ui has it (Steam's
 * newer builds keep many classes inside their modules); older ones don't, so it is read at call time.
 */
export const findVar = (filter: (value: any) => boolean): any => {
	const search = (globalThis as any).DFL?.findVar;
	return typeof search === 'function' ? search(filter) : undefined;
};

const tabMasterInstalled = callable<[], boolean>('tabmaster_installed');

/** The library tab starts on, unless TabMaster is installed: it manages the library tabs itself, so the tab is then off and can't be turned on. */
export const libraryTabHost = async (): Promise<SettingDefaults> =>
	(await tabMasterInstalled()) ? { libraryTab: false, libraryTabBlockedBy: 'TabMaster' } : { libraryTab: true };
