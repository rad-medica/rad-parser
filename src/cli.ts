import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';
import {
  JpegNativeCodec,
  NodePngEncoder,
  RleCodec,
  anonymize,
  formatTagWithComma,
  initCoreWasm,
  normalizeTag,
  parse,
  parseAndDecode,
  registry,
  write,
} from './index';
import type { DicomDataSet } from './core/types';
import { dicomToImage } from './utils/dicomToImage';
import { transcode } from './utils/transcode';

/** `--format` aliases of `transcode` (docs/CLI.md). */
const FORMATS: Record<string, string> = {
  native: '1.2.840.10008.1.2',
  implicit: '1.2.840.10008.1.2',
  explicit: '1.2.840.10008.1.2.1',
  rle: '1.2.840.10008.1.2.5',
  jpeg: '1.2.840.10008.1.2.4.50',
  j2k: '1.2.840.10008.1.2.4.90',
  jpegls: '1.2.840.10008.1.2.4.80',
};

const HELP = `
rad-parser CLI

Commands:
  dump <file>                                   Print every data element (tag, VR, value).
  get <file> <tag>                              Print one value; tag as 'x00100010' or '0010,0010'.
  anonymize <in> [out]                          De-identify (PS3.15 Basic Profile); default '<in>_anon.dcm'.
  transcode <in> <out> [--format <alias|uid>]   Re-encode Pixel Data; default explicit
                                                (aliases: ${Object.keys(FORMATS).join(', ')}).
  image <in> <out> [--format png|jpeg] [--frame <n>]
                                                Export one frame as PNG or JPEG (format from the extension).
  help, -h, --help                              Show this help.
`;

/** Value of `--name` in `args`, if given. */
function option(args: string[], name: string): string | undefined {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
}

const read = (file: string) =>
  parse(new Uint8Array(fs.readFileSync(file)), { type: 'full' }) as DicomDataSet;

function usage(line: string): never {
  console.error(`Usage: rad-parser ${line}`);
  process.exit(1);
}

export async function run(args = process.argv.slice(2)): Promise<void> {
  const [command, input, output] = args;
  if (!command || ['help', '--help', '-h'].includes(command)) {
    console.log(HELP);
    return;
  }
  // Codecs for transcode / image, registered by hand: auto-registration relies on bundling.
  await initCoreWasm();
  registry.register(new JpegNativeCodec());
  registry.register(new RleCodec());
  registry.register(new NodePngEncoder());

  switch (command) {
    case 'dump':
      if (!input) usage('dump <file>');
      return dump(read(input));
    case 'get': {
      if (!input || !output) usage('get <file> <tag>');
      const ds = parse(new Uint8Array(fs.readFileSync(input)), { type: 'light' }) as DicomDataSet;
      const tag = normalizeTag(output);
      if (!ds.elements[tag]) {
        console.error(`Tag ${output} not found in file.`);
        process.exit(1);
      }
      console.log(ds.string(tag) || '[Binary or complex value]');
      return;
    }
    case 'anonymize': {
      if (!input) usage('anonymize <in> [out]');
      const ext = path.extname(input);
      const out =
        output ?? path.join(path.dirname(input), `${path.basename(input, ext)}_anon${ext}`);
      fs.writeFileSync(out, write(anonymize(read(input))));
      console.log(`Written ${out}`);
      return;
    }
    case 'transcode': {
      if (!input || !output) usage('transcode <in> <out> [--format <alias|uid>]');
      const format = option(args, 'format') ?? 'explicit';
      const target = FORMATS[format] ?? format;
      let out: DicomDataSet;
      if (Object.values(FORMATS).slice(0, 3).includes(target)) {
        // To an uncompressed syntax: decode the Pixel Data, the writer re-encodes the elements.
        out = await parseAndDecode(new Uint8Array(fs.readFileSync(input)));
      } else {
        const ds = read(input);
        // transcode() reads the source syntax from (0002,0010); a file without File Meta lacks it.
        if (!ds.dict['x00020010'] && ds.transferSyntax) {
          ds.dict['x00020010'] = { vr: 'UI', Value: [ds.transferSyntax] };
        }
        out = await transcode(ds, { targetTransferSyntax: target });
      }
      fs.writeFileSync(output, write(out, { transferSyntax: target }));
      console.log(`Written ${output} (${target})`);
      return;
    }
    case 'image': {
      if (!input || !output) usage('image <in> <out> [--format png|jpeg] [--frame <n>]');
      const wanted = option(args, 'format') ?? path.extname(output).slice(1).toLowerCase();
      const format = wanted === 'jpeg' || wanted === 'jpg' ? 'image/jpeg' : 'image/png';
      const frame = Number(option(args, 'frame') ?? 0);
      fs.writeFileSync(
        output,
        await dicomToImage(read(input), { frame, format, autoWindow: true })
      );
      console.log(`Written ${output}`);
      return;
    }
    default:
      console.error(`Unknown command: ${command}`);
      console.log(HELP);
      process.exit(1);
  }
}

function dump(dataset: DicomDataSet) {
  const elements = dataset.dict as Record<string, { vr?: string; Value?: unknown }>;
  for (const [tag, element] of Object.entries(elements).sort(([a], [b]) => (a < b ? -1 : 1))) {
    let value = element.Value;
    if (value instanceof Uint8Array) value = `[Binary Data: ${value.length} bytes]`;
    else if (Array.isArray(value) && value[0] instanceof Uint8Array)
      value = '[Binary Data / Fragments]';
    else if (typeof value === 'object' && value !== null) value = JSON.stringify(value);
    const text = String(value);
    console.log(
      `${formatTagWithComma(tag)} [${element.vr || 'UN'}] : ${text.length > 50 ? text.slice(0, 47) + '...' : text}`
    );
  }
}

const fail = (err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
};

// Run when executed directly: ESM (import.meta.url) or the CommonJS build (require.main).
try {
  const url = new Function('try { return import.meta.url; } catch { return undefined; }')();
  if (url && process.argv[1] === fileURLToPath(url)) run().catch(fail);
} catch {
  // CommonJS: no import.meta.
}
if (typeof require !== 'undefined' && typeof module !== 'undefined' && require.main === module) {
  run().catch(fail);
}
