// Opening things from inside the Steam client, where normal links do nothing.

const client = () => (globalThis as any).SteamClient;

/** Open a game's store page in the Steam client. */
export function openStorePage(appid: number) {
	client()?.URL?.ExecuteSteamURL?.(`steam://store/${appid}`);
}

/** Start (or install) a game. */
export function runGame(appid: number) {
	client()?.URL?.ExecuteSteamURL?.(`steam://run/${appid}`);
}

/** Open a web page in the user's own browser. */
export function openExternal(url: string) {
	const c = client();
	if (c?.System?.OpenInSystemBrowser) c.System.OpenInSystemBrowser(url);
	else c?.URL?.ExecuteSteamURL?.(`steam://openurl_external/${url}`);
}

/** Show a folder in the system file manager. */
export function openFolder(path: string) {
	client()?.System?.OpenLocalDirectoryInSystemExplorer?.(path);
}
