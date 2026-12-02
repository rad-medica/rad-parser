#!/usr/bin/env node
// Runs the built CLI (dist/package/cjs/cli.js) in this process.
import { createRequire } from 'module';

let cli;
try {
  cli = createRequire(import.meta.url)('../dist/package/cjs/cli.js');
} catch (err) {
  if (err.code !== 'MODULE_NOT_FOUND') throw err;
  console.error('rad-parser is not built: run `npm run build` first.');
  process.exit(1);
}
cli.run().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
