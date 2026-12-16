import { attr, kid, kids, num, path, type PptxPackage } from "./package";

/**
 * Colours of a presentation: the theme's scheme, the master's colour map, and the modifiers
 * PowerPoint puts on a colour (lumMod/lumOff, tint, shade…). Everything ends as #rrggbb.
 */
export type ThemeInfo = {
  scheme: Map<string, string>;
  majorFont: string;
  minorFont: string;
  lineWidths: number[]; // EMU, lnStyleLst order
  bgFills: Element[]; // bgFillStyleLst
};

const PRESET: Record<string, string> = {
  black: "#000000",
  white: "#ffffff",
  red: "#ff0000",
  green: "#008000",
  blue: "#0000ff",
  yellow: "#ffff00",
  gray: "#808080",
  grey: "#808080",
  orange: "#ffa500",
  purple: "#800080",
  cyan: "#00ffff",
  magenta: "#ff00ff",
  darkBlue: "#00008b",
  darkRed: "#8b0000",
  darkGreen: "#006400",
  lightGray: "#d3d3d3",
  navy: "#000080",
  brown: "#a52a2a",
  pink: "#ffc0cb",
};

export function readTheme(pkg: PptxPackage, masterPath: string): ThemeInfo {
  const themePath = pkg.relOfType(masterPath, "theme");
  const root = themePath ? pkg.doc(themePath)?.documentElement : undefined;
  const elements = kid(root, "themeElements");
  const scheme = new Map<string, string>();
  for (const c of kids(kid(elements, "clrScheme"))) {
    const v = kids(c)[0];
    if (!v) continue;
    const hex =
      v.localName === "srgbClr"
        ? `#${attr(v, "val") ?? "000000"}`
        : v.localName === "sysClr"
          ? `#${attr(v, "lastClr") ?? "000000"}`
          : undefined;
    if (hex) scheme.set(c.localName, hex.toLowerCase());
  }
  const fonts = kid(elements, "fontScheme");
  const fmt = kid(elements, "fmtScheme");
  return {
    scheme,
    majorFont: attr(path(fonts, "majorFont", "latin"), "typeface") ?? "Calibri",
    minorFont: attr(path(fonts, "minorFont", "latin"), "typeface") ?? "Calibri",
    lineWidths: kids(kid(fmt, "lnStyleLst")).map((l) => num(l, "w") ?? 9525),
    bgFills: kids(kid(fmt, "bgFillStyleLst")),
  };
}

/** The master's map from bg1/tx1… to the scheme's lt1/dk1… */
export function readColorMap(master: Element | undefined, override?: Element): Map<string, string> {
  const m = new Map<string, string>();
  const src = override ?? kid(master, "clrMap");
  if (src) for (const a of Array.from(src.attributes)) m.set(a.name, a.value);
  return m;
}

function hexToRgb(h: string): [number, number, number] {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
function rgbToHex(r: number, g: number, b: number): string {
  return `#${[r, g, b].map((v) => clamp(v).toString(16).padStart(2, "0")).join("")}`;
}
function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h =
    max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
}
function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  if (s === 0) return [l * 255, l * 255, l * 255];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const f = (t: number) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255];
}

/** Applies lumMod, lumOff, tint, shade, satMod children of a colour element. */
export function withModifiers(hex: string, el: Element): string {
  let [r, g, b] = hexToRgb(hex);
  for (const m of kids(el)) {
    const v = (num(m, "val") ?? 100000) / 100000;
    if (m.localName === "lumMod" || m.localName === "lumOff" || m.localName === "satMod") {
      const [h, s, l] = rgbToHsl(r, g, b);
      const next: [number, number, number] =
        m.localName === "lumMod"
          ? [h, s, Math.min(1, l * v)]
          : m.localName === "lumOff"
            ? [h, s, Math.min(1, Math.max(0, l + v))]
            : [h, Math.min(1, s * v), l];
      [r, g, b] = hslToRgb(...next);
    } else if (m.localName === "tint") {
      [r, g, b] = [r + (255 - r) * (1 - v), g + (255 - g) * (1 - v), b + (255 - b) * (1 - v)];
    } else if (m.localName === "shade") {
      [r, g, b] = [r * v, g * v, b * v];
    }
  }
  return rgbToHex(r, g, b);
}

export type ColorCtx = { theme: ThemeInfo; clrMap: Map<string, string>; phClr?: string };

/** The colour inside a fill/colour container (solidFill, fgClr, buClr, a style ref…). */
export function colorOf(container: Element | undefined, ctx: ColorCtx): string | undefined {
  if (!container) return undefined;
  const c = kids(container).find((k) =>
    ["srgbClr", "schemeClr", "sysClr", "prstClr", "scrgbClr", "hslClr"].includes(k.localName),
  );
  if (!c) return undefined;
  let hex: string | undefined;
  switch (c.localName) {
    case "srgbClr":
      hex = `#${(attr(c, "val") ?? "000000").toLowerCase()}`;
      break;
    case "sysClr":
      hex = `#${(attr(c, "lastClr") ?? "000000").toLowerCase()}`;
      break;
    case "prstClr":
      hex = PRESET[attr(c, "val") ?? ""] ?? "#000000";
      break;
    case "scrgbClr": {
      const p = (k: string) => clamp(((num(c, k) ?? 0) / 100000) * 255);
      hex = rgbToHex(p("r"), p("g"), p("b"));
      break;
    }
    case "hslClr": {
      const [r, g, b] = hslToRgb(
        (num(c, "hue") ?? 0) / 21600000,
        (num(c, "sat") ?? 0) / 100000,
        (num(c, "lum") ?? 0) / 100000,
      );
      hex = rgbToHex(r, g, b);
      break;
    }
    case "schemeClr": {
      const v = attr(c, "val") ?? "";
      if (v === "phClr") hex = ctx.phClr;
      else {
        const mapped = ctx.clrMap.get(v) ?? v;
        hex =
          ctx.theme.scheme.get(mapped) ??
          ctx.theme.scheme.get(
            { bg1: "lt1", tx1: "dk1", bg2: "lt2", tx2: "dk2" }[mapped] ?? mapped,
          );
      }
      break;
    }
  }
  if (!hex || !/^#[0-9a-f]{6}$/.test(hex)) return undefined;
  return withModifiers(hex, c);
}

/** True when a colour element says it is fully see-through. */
export function isTransparent(container: Element | undefined): boolean {
  const c = container ? kids(container)[0] : undefined;
  const a = c ? kids(c, "alpha")[0] : undefined;
  return !!a && (num(a, "val") ?? 100000) < 5000;
}
