// Test doubles for the image sprites: a factory of fake images (no browser needed) and the committed manifest.
import { readFileSync } from 'node:fs'

export type Entry = { w: number; h: number; cols: [number, number]; top: number; feet: number; facing: string; block: number; src: string }

/** The committed src/art/manifest.json. */
export const readManifest = (): Record<string, Entry> =>
  JSON.parse(readFileSync(new URL('../src/art/manifest.json', import.meta.url), 'utf8'))

/**
 * A factory of fake images for `loadArt({ image })`. Setting `src` fires `onerror` (when the src contains one of
 * `fail`) or else `onload`, on a microtask; `src` stays readable.
 */
export function stubImages(fail: string[] = []): () => object {
  return () => {
    let src = ''
    const img: any = {
      onload: null,
      onerror: null,
      get src() { return src },
      set src(v: string) {
        src = v
        queueMicrotask(() => (fail.some((f) => v.includes(f)) ? img.onerror?.(new Error('stub')) : img.onload?.()))
      },
    }
    return img
  }
}
