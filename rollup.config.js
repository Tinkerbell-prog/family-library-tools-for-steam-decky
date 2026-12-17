import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import deckyPlugin from '@decky/rollup';
import { rollup } from 'rollup';
import ts from 'typescript';

const PAGE_SCRIPT = 'virtual:store-page-script';
const PAGE_ENTRY = 'src/store-page-script.ts';

// Plain TypeScript with relative imports only: the store page script runs inside Steam's web
// pages, where nothing from Decky or React exists.
function pageScriptSources() {
	return {
		name: 'page-script-sources',
		resolveId(source, importer) {
			if (!importer) return null;
			if (!source.startsWith('.')) this.error(`The store page script can't import ${source}`);
			const base = resolve(dirname(importer), source);
			const file = [base, `${base}.ts`].find((f) => f.endsWith('.ts') && existsSync(f));
			if (!file) this.error(`Can't find ${source} from ${importer}`);
			return file;
		},
		transform(code, id) {
			if (!id.endsWith('.ts')) return null;
			const out = ts.transpileModule(code, {
				fileName: id,
				compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ESNext },
			});
			return { code: out.outputText, map: null };
		},
	};
}

// The store page script (src/store-page-script.ts) as one self-contained script, imported as
// text by src/store-pages.ts, which hands it to Steam's store pages.
function storePageScript() {
	return {
		name: 'store-page-script',
		resolveId(id) {
			return id === PAGE_SCRIPT ? `\0${PAGE_SCRIPT}` : null;
		},
		async load(id) {
			if (id !== `\0${PAGE_SCRIPT}`) return null;
			const bundle = await rollup({ input: PAGE_ENTRY, plugins: [pageScriptSources()] });
			try {
				for (const file of bundle.watchFiles) this.addWatchFile(file);
				const { output } = await bundle.generate({ format: 'iife' });
				return `export default ${JSON.stringify(output[0].code)};`;
			} finally {
				await bundle.close();
			}
		},
	};
}

export default deckyPlugin({ plugins: [storePageScript()] });
