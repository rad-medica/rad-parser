import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'fs';
import { dirname, join, resolve } from 'path';

const PACKAGE_DIR = resolve('dist/package');
const CJS_DIR = join(PACKAGE_DIR, 'cjs');

/** Every `.js` file under `dir`. */
function jsFiles(dir: string): string[] {
  return readdirSync(dir, { recursive: true })
    .map(f => join(dir, String(f)))
    .filter(f => f.endsWith('.js') && statSync(f).isFile());
}

/**
 * Node resolves `import` / `import()` specifiers only with their extension (tsc and esbuild keep `./x` as
 * written, which only bundlers accept): `./x` becomes `./x.js`, or `./x/index.js` for a folder.
 */
export function addExtensions(code: string, fileDir: string): string {
  return code.replace(
    /(\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\brequire\s*\(\s*)(['"])(\.\.?\/[^'"]*?)\2/g,
    (whole, lead: string, quote: string, spec: string) => {
      if (/\.(m?js|cjs|json|wasm)$/.test(spec)) return whole;
      const target = resolve(fileDir, spec);
      const fixed = existsSync(`${target}.js`)
        ? `${spec}.js`
        : existsSync(join(target, 'index.js'))
          ? `${spec}/index.js`
          : spec;
      return `${lead}${quote}${fixed}${quote}`;
    }
  );
}

function main() {
  if (!existsSync(CJS_DIR)) {
    console.error('CJS directory does not exist. Run build:package first.');
    process.exit(1);
  }
  for (const dir of [join(PACKAGE_DIR, 'esm'), CJS_DIR]) {
    for (const file of jsFiles(dir)) {
      const code = readFileSync(file, 'utf8');
      const fixed = addExtensions(code, dirname(file));
      if (fixed !== code) writeFileSync(file, fixed);
    }
  }
  console.log('Relative import specifiers given their .js extension.');

  writeFileSync(join(CJS_DIR, 'package.json'), JSON.stringify({ type: 'commonjs' }, null, 2));
  console.log('Written package.json to dist/package/cjs to enforce CommonJS.');
}

// Run as a script; imported by its test.
if (process.argv[1]?.endsWith('post_build_package.ts')) main();
