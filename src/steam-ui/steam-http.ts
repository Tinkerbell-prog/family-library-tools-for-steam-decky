// HTTP adapter for the shared core. Requests go through the host's backend, which is not
// subject to the Steam client's CORS rules and only talks to Steam hosts.
import { ApiError } from '../core/index.js';

export type HttpAdapter = {
	fetchJson: (url: string) => Promise<any>;
	fetchText: (url: string) => Promise<string>;
};

type BackendResponse = { status?: number; body?: unknown; error?: string };
export type SteamGet = (url: string) => Promise<BackendResponse | Record<string, unknown>>;

function pathOf(url: string): string {
	try {
		return new URL(url).pathname;
	} catch (_) {
		return url;
	}
}

/**
 * Build the core's `{ fetchJson, fetchText }` on top of a backend GET.
 * `get` is injectable so the adapter can be tested without a host.
 */
export function createBackendAdapter(get: SteamGet): HttpAdapter {
	async function request(url: string): Promise<unknown> {
		const res = (await get(url)) as BackendResponse;
		const status = Number(res?.status) || 0;
		if (status === 0) throw new Error(res?.error || `Could not reach Steam (${pathOf(url)}).`);
		if (status < 200 || status > 299) {
			throw new ApiError(`Steam returned HTTP ${status} for ${pathOf(url)}.`, status);
		}
		return res.body ?? '';
	}

	return {
		// The host may already decode JSON-looking strings, so accept an object as-is.
		fetchJson: async (url) => {
			const body = await request(url);
			return typeof body === 'string' ? JSON.parse(body) : body;
		},
		fetchText: async (url) => {
			const body = await request(url);
			return typeof body === 'string' ? body : JSON.stringify(body);
		},
	};
}
