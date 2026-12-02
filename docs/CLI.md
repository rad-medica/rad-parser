# Rad-Parser CLI Reference

## TL;DR

- One command, `rad-parser`, to inspect, de-identify, transcode and export
  DICOM files. Source: `src/cli.ts`.
- `dump <file>`: every data element (tag, VR, value).
- `get <file> <tag>`: one value.
- `anonymize <in> [out]`: PS3.15 Basic Profile.
- `transcode <in> <out> [--format <alias|uid>]`: another Transfer Syntax.
- `image <in> <out> [--format png|jpeg] [--frame <n>]`: one frame as an image.

## Running it

Installed with the package (`bin/rad-parser.js`), or from a checkout after
`npm run build`:

```bash
node bin/rad-parser.js <command> ...
```

`help`, `-h` or `--help` lists the commands.

## Commands

### `dump`

```bash
rad-parser dump <file>
```

Every element, sorted by tag: `gggg,eeee [VR] : value`. Binary values show
their length; values longer than 50 characters are cut.

### `get`

```bash
rad-parser get <file> <tag>
```

The value of one element. The tag is `0010,0010` or `x00100010`. Exits 1 when
the file does not have it.

### `anonymize`

```bash
rad-parser anonymize <input> [output]
```

De-identifies with the PS3.15 Basic Application Level Confidentiality Profile.
The output defaults to `<input>_anon.dcm` beside the input.

### `transcode`

```bash
rad-parser transcode <input> <output> [--format <alias|uid>]
```

Writes the file in another Transfer Syntax: compressed Pixel Data is decoded,
and encoded again when the target is compressed. Without `--format`, the
target is `explicit`.

| Alias                | Transfer Syntax                                 |
| -------------------- | ----------------------------------------------- |
| `native`, `implicit` | Implicit VR Little Endian (1.2.840.10008.1.2)   |
| `explicit`           | Explicit VR Little Endian (1.2.840.10008.1.2.1) |
| `rle`                | RLE Lossless (1.2.840.10008.1.2.5)              |
| `jpeg`               | JPEG Baseline (1.2.840.10008.1.2.4.50)          |
| `j2k`                | JPEG 2000 Lossless (1.2.840.10008.1.2.4.90)     |
| `jpegls`             | JPEG-LS Lossless (1.2.840.10008.1.2.4.80)       |

Any other `--format` value is taken as a Transfer Syntax UID. `jpeg` is lossy
and 8-bit: deeper images keep their top 8 stored bits (Rescale Slope grows to
match). Signed images are stored unsigned in the compressed syntaxes, with
Rescale Intercept moved so the modality values (HU) stay the same.

```bash
rad-parser transcode study.dcm study_rle.dcm --format rle
rad-parser transcode compressed.dcm native.dcm
```

### `image`

```bash
rad-parser image <input> <output> [--format png|jpeg] [--frame <n>]
```

One frame (0-based, default 0) as an 8-bit image, windowed automatically. The
format comes from `--format`, else from the output's extension (`.jpg` /
`.jpeg` for JPEG, PNG otherwise).

```bash
rad-parser image scan.dcm scan.png
rad-parser image multiframe.dcm frame_10.jpg --frame 9
```

## Troubleshooting

- **"Missing Transfer Syntax UID"**: the input has no File Meta Information
  and no Transfer Syntax could be inferred: it is not a Part 10 file.
- **"... not supported for encoding"**: no encoder is registered for that
  target; decoding to `explicit` or `native` works for every codec the
  package reads.
