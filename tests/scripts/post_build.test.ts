import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { describe, expect, it } from 'vitest';
import { addExtensions } from '../../scripts/post_build_package';

describe('post-build import specifiers', () => {
  it('gives relative specifiers the extension Node needs, and leaves the rest', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rad-post-build-'));
    fs.writeFileSync(path.join(dir, 'a.js'), '');
    fs.mkdirSync(path.join(dir, 'core'));
    fs.writeFileSync(path.join(dir, 'core', 'index.js'), '');
    const code = [
      "import { x } from './a';",
      "import './a';",
      "export * from './core';",
      "const m = () => import('./a');",
      'const r = require("./a");',
      "import y from './a.js';",
      "import fs from 'fs';",
      "import z from './missing';",
    ].join('\n');
    expect(addExtensions(code, dir).split('\n')).toEqual([
      "import { x } from './a.js';",
      "import './a.js';",
      "export * from './core/index.js';",
      "const m = () => import('./a.js');",
      'const r = require("./a.js");',
      "import y from './a.js';",
      "import fs from 'fs';",
      "import z from './missing';",
    ]);
    fs.rmSync(dir, { recursive: true });
  });
});
