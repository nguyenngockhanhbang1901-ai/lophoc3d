// What a PDF page draws, as plain data: letters with their inked frame, straight strokes, other
// drawing. Points, origin at the top left, y downwards. Read in the browser by pdf-marks.ts.
export interface Glyph {
  /** one character as the PDF names it; "" when it does not say */
  ch: string;
  /** the code inside the font, for fonts that do not name their signs */
  code: number;
  font: string;
  size: number;
  /** pen position and advance on the line of writing */
  x: number;
  y: number;
  w: number;
  /** the ink */
  l: number;
  r: number;
  t: number;
  b: number;
  bold: boolean;
  italic: boolean;
  /** "FF0000"; empty for black */
  color: string;
}
/** A level or upright stroke, or a thin filled bar. */
export interface Rule {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}
/** Anything else that is drawn. */
export interface Shape {
  l: number;
  t: number;
  r: number;
  b: number;
  /** corners, when it is made of straight pieces only and few of them */
  points?: [number, number][];
}
export interface Marks {
  w: number;
  h: number;
  /** where the text of this part begins and ends */
  left?: number;
  right?: number;
  glyphs: Glyph[];
  rules: Rule[];
  shapes: Shape[];
  /** pictures */
  images: { l: number; t: number; r: number; b: number }[];
}
