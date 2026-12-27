// A JPEG at an eighth of its size, in grey, without a canvas (the server has none): only the first
// number of each 8 × 8 block is needed, which is its mean light. Enough to compare two pages.
export interface Small {
  width: number;
  height: number;
  gray: Float32Array;
}
interface Huff {
  /** by length 1–16: smallest code, largest code + 1 and where its values start */
  min: Int32Array;
  max: Int32Array;
  at: Int32Array;
  values: Uint8Array;
}

/** null when this is not a JPEG that can be read. */
export function smallJpeg(b: Uint8Array): Small | null {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  const word = (i: number) => (b[i]! << 8) | b[i + 1]!;
  const quant = new Map<number, number>();
  const tables = new Map<number, Huff>();
  let frame: {
    w: number;
    h: number;
    late: boolean;
    parts: { id: number; h: number; v: number; q: number }[];
  } | null = null;
  let restart = 0;
  let i = 2;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) return null;
    const mark = b[i + 1]!;
    if (mark === 0xff) {
      i++;
      continue;
    }
    const size = word(i + 2);
    let p = i + 4;
    const end = i + 2 + size;
    if (mark === 0xdb)
      while (p < end) {
        const wide = b[p]! >> 4;
        quant.set(b[p]! & 15, wide ? word(p + 1) : b[p + 1]!);
        p += wide ? 129 : 65;
      }
    else if (mark === 0xc4)
      while (p < end) {
        const id = b[p]!;
        const h: Huff = {
          min: new Int32Array(17),
          max: new Int32Array(17),
          at: new Int32Array(17),
          values: new Uint8Array(0),
        };
        let [code, n] = [0, 0];
        for (let l = 1; l <= 16; l++) {
          h.min[l] = code;
          h.at[l] = n;
          code += b[p + l]!;
          n += b[p + l]!;
          h.max[l] = code;
          code <<= 1;
        }
        h.values = b.subarray(p + 17, p + 17 + n);
        tables.set(id, h);
        p += 17 + n;
      }
    else if (mark === 0xdd) restart = word(p);
    else if (mark === 0xc0 || mark === 0xc1 || mark === 0xc2) {
      frame = {
        h: word(p + 1),
        w: word(p + 3),
        late: mark === 0xc2,
        parts: Array.from({ length: b[p + 5]! }, (_, k) => ({
          id: b[p + 6 + k * 3]!,
          h: b[p + 7 + k * 3]! >> 4,
          v: b[p + 7 + k * 3]! & 15,
          q: b[p + 8 + k * 3]!,
        })),
      };
    } else if (mark > 0xc2 && mark < 0xd0 && mark !== 0xc8 && mark !== 0xcc) return null;
    else if (mark === 0xda) return frame && scan(frame, p, end);
    i = end;
  }
  return null;

  function scan(f: NonNullable<typeof frame>, p: number, start: number): Small | null {
    const list = Array.from({ length: b[p]! }, (_, k) => ({
      part: f.parts.find((x) => x.id === b[p + 1 + k * 2]!)!,
      dc: tables.get(b[p + 2 + k * 2]! >> 4)!,
      ac: tables.get(16 | (b[p + 2 + k * 2]! & 15))!,
      last: 0,
    }));
    // the light comes first in every file a phone or a browser writes
    const light = list[0];
    if (!light?.part || light.part !== f.parts[0] || !f.w || !f.h) return null;
    if (list.some((c) => !c.part || !c.dc || (!f.late && !c.ac))) return null;
    const shift = f.late ? b[p + 3 + b[p]! * 2]! & 15 : 0;
    const maxH = Math.max(...f.parts.map((x) => x.h));
    const maxV = Math.max(...f.parts.map((x) => x.v));
    const alone = list.length === 1;
    const width = Math.ceil((f.w * light.part.h) / maxH / 8);
    const height = Math.ceil((f.h * light.part.v) / maxV / 8);
    const across = alone ? width : Math.ceil(f.w / (8 * maxH));
    const down = alone ? height : Math.ceil(f.h / (8 * maxV));
    const gray = new Float32Array(width * height).fill(255);
    const scale = ((quant.get(light.part.q) ?? 1) * 2 ** shift) / 8;
    let [at, bits, held] = [start, 0, 0];
    const bit = () => {
      if (!held) {
        bits = b[at++] ?? 0;
        if (bits === 0xff) {
          if (b[at] === 0) at++;
          // the end came early: what is missing reads as nothing
          else if (at <= b.length) {
            at--;
            bits = 0;
          }
        }
        held = 8;
      }
      return (bits >> --held) & 1;
    };
    const symbol = (h: Huff) => {
      let code = 0;
      for (let l = 1; l <= 16; l++) {
        code = (code << 1) | bit();
        if (code < h.max[l]!) return h.values[h.at[l]! + code - h.min[l]!]!;
      }
      return 0;
    };
    const number = (n: number) => {
      let v = 0;
      for (let k = 0; k < n; k++) v = (v << 1) | bit();
      return n && v < 1 << (n - 1) ? v - (1 << n) + 1 : v;
    };
    for (let m = 0; m < across * down; m++) {
      if (restart && m && m % restart === 0) {
        held = 0;
        while (at < b.length && !(b[at] === 0xff && b[at + 1]! >= 0xd0 && b[at + 1]! <= 0xd7)) at++;
        at += 2;
        for (const c of list) c.last = 0;
      }
      for (const c of list) {
        const [cols, rows] = alone ? [1, 1] : [c.part.h, c.part.v];
        for (let y = 0; y < rows; y++)
          for (let x = 0; x < cols; x++) {
            c.last += number(symbol(c.dc));
            if (c === light) {
              const u = (m % across) * cols + x;
              const v = Math.floor(m / across) * rows + y;
              if (u < width && v < height) gray[v * width + u] = c.last * scale + 128;
            }
            if (!f.late)
              for (let k = 1; k < 64; k++) {
                const s = symbol(c.ac);
                const n = s & 15;
                if (!n && s >> 4 !== 15) break;
                k += s >> 4;
                for (let z = 0; z < n; z++) bit();
              }
          }
      }
    }
    return { width, height, gray };
  }
}

/** The picture drawn into a square of `side`, as a canvas would (RGBA). */
export function squareOf(s: Small, side: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(side * side * 4);
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++) {
      const [x0, x1] = [(x * s.width) / side, ((x + 1) * s.width) / side];
      const [y0, y1] = [(y * s.height) / side, ((y + 1) * s.height) / side];
      let [t, w] = [0, 0];
      for (let v = Math.floor(y0); v < Math.min(s.height, Math.ceil(y1)); v++)
        for (let u = Math.floor(x0); u < Math.min(s.width, Math.ceil(x1)); u++) {
          const k =
            (Math.min(u + 1, x1) - Math.max(u, x0)) * (Math.min(v + 1, y1) - Math.max(v, y0));
          t += k * s.gray[v * s.width + u]!;
          w += k;
        }
      const i = (y * side + x) * 4;
      out[i] = out[i + 1] = out[i + 2] = w ? t / w : 255;
      out[i + 3] = 255;
    }
  return out;
}
