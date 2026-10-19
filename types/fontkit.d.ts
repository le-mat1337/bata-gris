// Minimal surface used to check PDF glyph coverage (fontkit ships no type declarations).
declare module "fontkit" {
  export interface Font {
    hasGlyphForCodePoint(codePoint: number): boolean
  }
  export function openSync(file: string): Font
}
