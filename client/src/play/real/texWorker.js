// Realism kit: draws the texture tiles off the main thread and posts each back as a PNG Blob.
import { TEXTURE_NAMES, draw } from './texgen.js';

const mk = (w, h) => new OffscreenCanvas(w, h);

self.onmessage = async (e) => {
  const names = e.data?.names || TEXTURE_NAMES;
  for (const name of names) {
    try {
      const blob = await draw(name, mk).convertToBlob({ type: 'image/png' });
      self.postMessage({ name, blob });
    } catch {
      self.postMessage({ name, blob: null });
    }
  }
  self.postMessage({ done: true });
};
