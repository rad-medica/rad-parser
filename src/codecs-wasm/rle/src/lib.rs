//! DICOM RLE Lossless (PS3.5 Annex G): one PackBits segment per byte of each sample, most significant
//! byte first; pixels in and out are interleaved samples, little-endian.

use wasm_bindgen::prelude::*;

/// Decodes one RLE frame to `width * height * samples` samples of `bytes` bytes each.
#[wasm_bindgen]
pub fn decode_rle(
    input: &[u8],
    width: u32,
    height: u32,
    samples: u32,
    bytes: u32,
) -> Result<Vec<u8>, JsValue> {
    decode(
        input,
        (width * height) as usize,
        samples as usize,
        bytes as usize,
    )
    .map_err(JsValue::from_str)
}

/// Encodes one frame of interleaved little-endian samples.
#[wasm_bindgen]
pub fn encode_rle(
    input: &[u8],
    width: u32,
    height: u32,
    samples: u32,
    bytes: u32,
) -> Result<Vec<u8>, JsValue> {
    encode(
        input,
        (width * height) as usize,
        samples as usize,
        bytes as usize,
    )
    .map_err(JsValue::from_str)
}

fn decode(
    input: &[u8],
    pixels: usize,
    samples: usize,
    bytes: usize,
) -> Result<Vec<u8>, &'static str> {
    let segments = samples * bytes;
    if input.len() < 64 {
        return Err("RLE frame shorter than its header");
    }
    let word = |i: usize| u32::from_le_bytes(input[i * 4..i * 4 + 4].try_into().unwrap()) as usize;
    if segments == 0 || segments > 15 || word(0) != segments {
        return Err("RLE segment count does not match the pixel layout");
    }
    let stride = segments;
    let mut out = vec![0u8; pixels * stride];
    let mut segment = vec![0u8; pixels];
    for s in 0..segments {
        let start = word(1 + s);
        let end = if s + 1 < segments {
            word(2 + s)
        } else {
            input.len()
        };
        if start < 64 || start > end || end > input.len() {
            return Err("RLE segment offset out of range");
        }
        segment.fill(0);
        unpack(&input[start..end], &mut segment);
        // Segment s holds byte (bytes - 1 - s % bytes) of sample s / bytes.
        let at = (s / bytes) * bytes + (bytes - 1 - s % bytes);
        for (p, &v) in segment.iter().enumerate() {
            out[p * stride + at] = v;
        }
    }
    Ok(out)
}

fn encode(
    input: &[u8],
    pixels: usize,
    samples: usize,
    bytes: usize,
) -> Result<Vec<u8>, &'static str> {
    let segments = samples * bytes;
    if segments == 0 || segments > 15 {
        return Err("RLE holds at most 15 segments");
    }
    if input.len() < pixels * segments {
        return Err("RLE input shorter than the frame");
    }
    let mut out = vec![0u8; 64];
    out[..4].copy_from_slice(&(segments as u32).to_le_bytes());
    let mut segment = Vec::with_capacity(pixels);
    for s in 0..segments {
        let offset = out.len() as u32;
        out[4 + s * 4..8 + s * 4].copy_from_slice(&offset.to_le_bytes());
        let at = (s / bytes) * bytes + (bytes - 1 - s % bytes);
        segment.clear();
        segment.extend((0..pixels).map(|p| input[p * segments + at]));
        pack(&segment, &mut out);
        if out.len() % 2 == 1 {
            out.push(0); // segments are even-length (PS3.5 G.3.1)
        }
    }
    Ok(out)
}

/// PackBits decode into `dest`; stops at whichever ends first.
fn unpack(src: &[u8], dest: &mut [u8]) {
    let (mut i, mut o) = (0, 0);
    while i < src.len() && o < dest.len() {
        let n = i32::from(src[i] as i8);
        i += 1;
        if n >= 0 {
            let count = (n as usize + 1).min(src.len() - i).min(dest.len() - o);
            dest[o..o + count].copy_from_slice(&src[i..i + count]);
            i += count;
            o += count;
        } else if n > -128 && i < src.len() {
            let count = ((1 - n) as usize).min(dest.len() - o);
            dest[o..o + count].fill(src[i]);
            i += 1;
            o += count;
        }
    }
}

fn pack(data: &[u8], out: &mut Vec<u8>) {
    let mut i = 0;
    while i < data.len() {
        let mut run = 1;
        while i + run < data.len() && run < 128 && data[i + run] == data[i] {
            run += 1;
        }
        if run >= 2 {
            out.push((1 - run as i32) as u8);
            out.push(data[i]);
            i += run;
            continue;
        }
        let start = i;
        while i < data.len()
            && i - start < 128
            && !(i + 2 < data.len() && data[i] == data[i + 1] && data[i] == data[i + 2])
        {
            i += 1;
        }
        out.push((i - start - 1) as u8);
        out.extend_from_slice(&data[start..i]);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trips_every_layout() {
        let pixels = 300;
        for (samples, bytes) in [(1, 1), (3, 1), (1, 2), (3, 2), (1, 4)] {
            let input: Vec<u8> = (0..pixels * samples * bytes)
                .map(|i| if i % 97 < 40 { 7 } else { (i * 31 % 251) as u8 })
                .collect();
            let encoded = encode(&input, pixels, samples, bytes).unwrap();
            assert_eq!(
                decode(&encoded, pixels, samples, bytes).unwrap(),
                input,
                "{samples}x{bytes}"
            );
        }
    }

    #[test]
    fn sixteen_bit_segments_are_msb_first() {
        let encoded = encode(&[0x34, 0x12], 1, 1, 2).unwrap();
        let first = u32::from_le_bytes(encoded[4..8].try_into().unwrap()) as usize;
        assert_eq!(&encoded[first..first + 2], &[0, 0x12]);
    }

    #[test]
    fn rejects_bad_headers() {
        assert!(decode(&[0; 10], 1, 1, 1).is_err());
        let mut h = vec![0u8; 64];
        h[0] = 2;
        assert!(decode(&h, 1, 1, 1).is_err(), "segment count");
        h[0] = 1;
        h[4] = 200;
        assert!(decode(&h, 1, 1, 1).is_err(), "offset past the end");
    }
}
