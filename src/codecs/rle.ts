/**
 * RLE Lossless (1.2.840.10008.1.2.5), decoded and encoded by the rad-codecs-rle WASM module.
 * One fragment per frame (PS3.5 A.4.2); samples are interleaved, little-endian.
 */
import { CodecContext, CodecInfo, PixelDataCodec } from '../core/registry';
import { concatFragments } from '../utils/bufferUtils';
import { WasmCodecs } from './wasm-codecs';

export class RleCodec implements PixelDataCodec {
  name = 'rle-wasm';
  priority = 10;
  codecInfo: CodecInfo = { multiFrame: true };

  private wasmCodecs = new WasmCodecs();

  isSupported(): boolean {
    return true;
  }

  canDecode(ts: string): boolean {
    return ts === '1.2.840.10008.1.2.5';
  }

  canEncode(ts: string): boolean {
    return ts === '1.2.840.10008.1.2.5';
  }

  async decode(encodedBuffer: Uint8Array[], info: CodecContext): Promise<Uint8Array> {
    const width = info.width ?? info.columns;
    const height = info.height ?? info.rows;
    if (!width || !height) throw new Error('RLE decode needs the image size (rows, columns)');
    const samples = info.samplesPerPixel || 1;
    const frames = encodedBuffer.filter(f => f.byteLength > 0);
    const decoded = await Promise.all(
      frames.map(f => {
        // Without Bits Allocated, the segment count says how many bytes a sample has.
        const segments = f.byteLength >= 4 ? f[0]! | (f[1]! << 8) : samples;
        const bytes = info.bitsAllocated ? Math.ceil(info.bitsAllocated / 8) : segments / samples;
        return this.wasmCodecs.decodeRle(f, width, height, samples, bytes);
      })
    );
    return decoded.length === 1 ? decoded[0]! : concatFragments(decoded);
  }

  async encode(
    pixelData: Uint8Array,
    _transferSyntax: string,
    width: number,
    height: number,
    samples: number,
    bits: number
  ): Promise<Uint8Array[]> {
    return [
      await this.wasmCodecs.encodeRle(pixelData, width, height, samples, Math.ceil(bits / 8)),
    ];
  }
}
