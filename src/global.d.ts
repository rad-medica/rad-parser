// Global type shims (WebCodecs), so the zero-dependency build needs no extra @types.

interface Window {
  ImageDecoder: any;
}

// Global variable definitions for the standalone build
declare var __RAD_STANDALONE__: boolean;
