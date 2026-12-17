// Everything the shared client UI in ./steam-ui needs from the plugin host, for Decky Loader.
// The files in ./steam-ui import Steam's components and the host's services only from here.
//
// @decky/ui is not bundled: the build points it at the copy Decky Loader itself loaded, which is
// older on Steam's stable channel than on the beta. Use only components both have.
import { callable } from '@decky/api';
import {
	ConfirmModal,
	DialogButton,
	DialogButtonPrimary,
	DialogCheckbox,
	Dropdown,
	Field,
	Focusable,
	focusRingClasses,
	Menu,
	MenuItem,
	ModalPosition,
	Navigation,
	showContextMenu,
	showModal,
	Spinner,
	TextField,
	Toggle,
} from '@decky/ui';
import { PLUGIN_VERSION } from './config';

export {
	ConfirmModal,
	DialogButton,
	DialogButtonPrimary,
	DialogCheckbox,
	Dropdown,
	Field,
	Focusable,
	focusRingClasses,
	Menu,
	MenuItem,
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
	/** Where the new games count shows. */
	countPlaces: 'in the Family Library Tools panel of the Quick Access menu',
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
