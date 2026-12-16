// Test doubles for the image sprites: a factory of fake images (no browser needed) and the committed manifest.
import { readFileSync } from 'node:fs'

export type Entry = { w: number; h: number; cols: [number, number]; top: number; feet: number; facing: string; block: number; src: string }

/** The committed src/art/manifest.json. */
export const readManifest = (): Record<string, Entry> =>
  JSON.parse(readFileSync(new URL('../src/art/manifest.json', import.meta.url), 'utf8'))

/**
 * A factory of fake images for `loadArt({ image })`. Setting `src` fires `onerror` (when the src contains one of
 * `fail`) or else `onload`, on a microtask; `src` stays readable. With `size`, an image whose `size(src)` is a
 * [width, height] has them (`width`, `naturalWidth`, `height`, `naturalHeight`) and `complete` once it answers; any
 * other has neither, as an image the scene never draws from a sheet.
 */
export function stubImages(fail: string[] = [], { size }: { size?: (src: string) => [number, number] | null } = {}): () => object {
  return () => {
    let src = ''
    const img: any = {
      onload: null,
      onerror: null,
      get src() { return src },
      set src(v: string) {
        src = v
        queueMicrotask(() => {
          if (fail.some((f) => v.includes(f))) return img.onerror?.(new Error('stub'))
          const wh = size?.(v)
          if (wh) Object.assign(img, { complete: true, width: wh[0], naturalWidth: wh[0], height: wh[1], naturalHeight: wh[1] })
          img.onload?.()
        })
      },
    }
    return img
  }
}

/** A motion sheet's name from its src (".../art/motion/<name>.png"), or null for any other picture. */
export const sheetName = (src: string): string | null => /\/art\/motion\/([^/]+)\.png$/.exec(src)?.[1] ?? null

/**
 * For stubImages' `size`: every motion sheet is 6 × 2 frames, each frame its picture's size in the committed manifest
 * plus `pad` ([x, y], image px) on each side.
 */
export function sheetSizes(pad: [number, number] = [10, 5]): (src: string) => [number, number] | null {
  const manifest = readManifest()
  return (src) => {
    const name = sheetName(src)
    const m = name ? manifest[name] : undefined
    return m ? [6 * (m.w + 2 * pad[0]), 2 * (m.h + 2 * pad[1])] : null
  }
}
