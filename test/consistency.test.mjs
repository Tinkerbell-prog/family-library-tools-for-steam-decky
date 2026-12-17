// Checks that keep the plugin's files in step with each other and with the shared copies.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(path.join(ROOT, p), 'utf8');
const json = (p) => JSON.parse(read(p));
const sources = (dir) => readdirSync(path.join(ROOT, dir)).filter((f) => /\.(ts|tsx)$/.test(f)).map((f) => path.join(dir, f));

test('versions match', () => {
	const version = json('package.json').version;
	assert.match(version, /^\d+\.\d+\.\d+$/);
	assert.match(read('src/config.ts'), new RegExp(`PLUGIN_VERSION = '${version.replace(/\./g, '\\.')}'`));
});

test('plugin.json has what Decky and the Plugins Extended store need', () => {
	const plugin = json('plugin.json');
	assert.equal(plugin.name, 'Family Library Tools for Steam');
	assert.equal(plugin.api_version, 1);
	assert.deepEqual(plugin.flags, [], 'the backend runs as the user, never as root');
});

test('the shared copies came from their sync scripts', () => {
	assert.equal(json('src/core/CORE_SOURCE.json').repo, 'family-library-tools-for-steam');
	const ui = json('src/steam-ui/STEAM_UI_SOURCE.json');
	assert.equal(ui.repo, 'family-library-tools-for-steam-millennium');
	assert.ok(!ui.uncommitted, 'steam-ui was synced from uncommitted Millennium changes');
});

test('host.ts exports everything steam-ui imports from it', () => {
	const host = read('src/host.ts');
	const exported = new Set();
	for (const m of host.matchAll(/export\s+(?:type\s+)?\{([^}]*)\}/g)) {
		for (const name of m[1].split(',')) if (name.trim()) exported.add(name.trim().split(/\s+as\s+/).pop());
	}
	for (const m of host.matchAll(/export\s+(?:async\s+)?(?:const|function|type)\s+(\w+)/g)) exported.add(m[1]);

	for (const file of sources('src/steam-ui')) {
		for (const m of read(file).matchAll(/import\s+(?:type\s+)?\{([^}]*)\}\s+from\s+'\.\.\/host'/g)) {
			for (const raw of m[1].split(',')) {
				const name = raw.trim().replace(/^type\s+/, '').split(/\s+as\s+/)[0];
				if (name) assert.ok(exported.has(name), `${file} imports ${name}, which host.ts does not export`);
			}
		}
	}
});

test('plugin files reach Decky only through @decky packages and host.ts', () => {
	for (const file of sources('src')) {
		for (const m of read(file).matchAll(/from\s+'([^']+)'/g)) {
			assert.ok(/^(react|@decky\/(api|ui)|virtual:store-page-script|\.\/[\w./-]+)$/.test(m[1]), `${file} imports ${m[1]}`);
		}
	}
});
