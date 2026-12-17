// Opening things from inside the Steam client, where normal links do nothing.
import { Navigation } from '../host';

const client = () => (globalThis as any).SteamClient;

// Big Picture and the Steam Deck's Game Mode (Steam's EUIMode.GamePad) fill the screen, so a
// desktop browser or file manager opened from there is hidden behind Steam, or has no desktop to
// open on at all.
const GAMEPAD_UI = 4;
async function inGamepadUI(): Promise<boolean> {
	try {
		return (await client()?.UI?.GetUIMode?.()) === GAMEPAD_UI;
	} catch (_) {
		return false;
	}
}

/** Open a game's store page in the Steam client. */
export function openStorePage(appid: number) {
	client()?.URL?.ExecuteSteamURL?.(`steam://store/${appid}`);
}

/** Start (or install) a game. */
export function runGame(appid: number) {
	client()?.URL?.ExecuteSteamURL?.(`steam://run/${appid}`);
}

/**
 * Open a web page: in the user's own browser on the desktop, in Steam's built-in browser in Big
 * Picture and Game Mode. Never throws.
 */
export async function openExternal(url: string) {
	try {
		if (await inGamepadUI()) {
			Navigation.NavigateToExternalWeb(url);
			return;
		}
		const c = client();
		if (c?.System?.OpenInSystemBrowser) c.System.OpenInSystemBrowser(url);
		else c?.URL?.ExecuteSteamURL?.(`steam://openurl_external/${url}`);
	} catch (e) {
		console.warn('[Family Library Tools] Could not open the page', e);
	}
}

/**
 * Show a folder in the system file manager, on the desktop only. In Big Picture and Game Mode the
 * page shows the path instead. Never throws.
 */
export async function openFolder(path: string) {
	try {
		if (await inGamepadUI()) return;
		client()?.System?.OpenLocalDirectoryInSystemExplorer?.(path);
	} catch (e) {
		console.warn('[Family Library Tools] Could not open the folder', e);
	}
}
