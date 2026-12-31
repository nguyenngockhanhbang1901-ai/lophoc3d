// What was said or typed → one plain spelling the command rules can match (pure): Vietnamese
// without marks in small letters, names of points in capitals, numbers and formulas in signs.
//   "Lấy pê trên ét đê sao cho ét pê bằng ba phần tư ét đê" → "lay P tren SD sao cho SP = 3/4 SD"

/** Without Vietnamese marks; ’ and ′ become '. */
export const plain = (s: string) =>
  s
    .replace(/[\u2032\u2019\u2018`´]/g, "'")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .normalize("NFC");

/** How the letters are said, with their marks (dê and đê are both heard for D). */
const SAID: Record<string, string> = Object.fromEntries(
  (
    [
      ["A", "a á à"],
      ["B", "bê bờ bi bé bế"],
      ["C", "xê cờ xi xê-xê si"],
      ["D", "dê đê dờ đờ đi-đi"],
      ["E", "e ê ơ"],
      ["F", "ép ép-phờ phờ ép-pờ"],
      ["G", "gờ giê gê ghê"],
      ["H", "hát hắt hờ hách"],
      ["I", "i y"],
      ["J", "gi di"],
      ["K", "ca ka kờ"],
      ["L", "lờ e-lờ en-lờ eo"],
      ["M", "mờ em em-mờ e-mờ"],
      ["N", "nờ en en-nờ e-nờ ên"],
      ["O", "o ô"],
      ["P", "pê pờ pi"],
      ["Q", "quy cu ku quờ"],
      ["R", "rờ e-rờ"],
      ["S", "sờ ét ét-sờ ét-xờ ét-xì ít-sì ét-si es ếch"],
      ["T", "tê tờ ti"],
      ["U", "u"],
      ["V", "vê vờ vi"],
    ] as const
  ).flatMap(([l, words]) => words.split(" ").map((w) => [w.replace(/-/g, " "), l])),
);

/** Words the commands use (without marks): never taken for names. */
const WORDS = new Set(
  (
    "hinh chop tu giac tam giac deu dien lang tru dung hop chu nhat lap phuong non cau cut mat khoi " +
    "day canh ben cao chieu dai rong sau duong kinh ban la co va voi den toi tu tren trong ngoai duoi " +
    "vuong goc song cat can tai binh hanh thoi thang luc ngu lay ve dung ke noi goi diem trung trong tam cua " +
    "doan thang phang giao tuyen qua di sao bang mot hai ba bon nam bay tam chin muoi lam tram khong " +
    "phan nua am tru cong nhan chia binh phuong lap can xoay quay trai phai len xuong do vong nhin nghieng " +
    "truoc sau tren duoi trai trong gap lai trai hinh xoa het hoan tac lam lai an hien ten nen toi trang sang " +
    "phong to thu nho khoang cach giua tinh the tich dien xung quanh toan phan do dai so vi tri tuong doi " +
    "kiem tra truc toa he oxyz ox oy oz oxy oyz oxz vecto vec to chi phuong phap phuong trinh tham so tac cau xuyen " +
    "duoc bo tat bat mo dong luu hoi dap an chan hinh chieu doi xung lan luot cung mot doi sao cho thoa man " +
    "to mau net ngang doc lon be nhat ban dau goc khac nhau hay khong the nao moi cac nhung cai gio thi ma roi " +
    "tiep theo do de duoc tiep tuc dien the boi cho gan voi lay them trung diem ti le gap may lan moc tich vo co huong " +
    "tu dong dung camera tay micro nghe gui doc kich thuoc bat ky ki nay kia ra vao vat the nhung phan so can bac " +
    "gia tri giong tia doan mp dt tg tiep xuc nam noi ngoai tiep luong nhi dien huu han kieu dinh chop"
  ).split(/\s+/),
);

const DIGIT: Record<string, number> = {
  khong: 0,
  mot: 1,
  hai: 2,
  ba: 3,
  bon: 4,
  tu: 4,
  nam: 5,
  lam: 5,
  sau: 6,
  bay: 7,
  tam: 8,
  chin: 9,
};
/** Words after which a number comes, though it is spelled like another word ("cao ba"). */
const LEADS = new Set(
  "bang = cao day kinh dai rong so la phan can am tru cong trai phai len xuong goc - + / √ ( canh to ben nhan do ; :".split(
    " ",
  ),
);

interface Word {
  /** as it was, with marks, small letters */
  raw: string;
  w: string;
  /** a name of points or a sign that is done */
  name?: boolean;
}

/** two, three… in words from position i: [value, words used] */
function countWords(l: readonly Word[], i: number): [number, number] | null {
  const d = (k: number) => (l[k] && !l[k]!.name ? DIGIT[l[k]!.w] : undefined);
  const w = (k: number) => l[k]?.w;
  let at = i;
  let total = 0;
  let any = false;
  if (d(at) !== undefined && w(at + 1) === "tram") {
    total += d(at)! * 100;
    at += 2;
    any = true;
    if (w(at) === "linh" || w(at) === "le") at++;
  }
  if (w(at) === "muoi" || (d(at) !== undefined && w(at + 1) === "muoi")) {
    if (w(at) === "muoi") {
      total += 10;
      at++;
    } else {
      total += d(at)! * 10;
      at += 2;
    }
    if (d(at) !== undefined && d(at) !== 0) total += d(at++)!;
    return [total, at - i];
  }
  // "bốn lăm" = 45
  if (d(at) !== undefined && w(at + 1) === "lam") return [total + d(at)! * 10 + 5, at + 2 - i];
  if (d(at) !== undefined) return [total + d(at)!, at + 1 - i];
  return any ? [total, at - i] : null;
}

const isNumber = (s: string | undefined) => !!s && /^(?:\d+(?:\.\d+)?|a|√.*|\d*a)$/.test(s);
const NAME = /^[A-Z][A-Z0-9']*$/;

/** Signs stand alone, except inside names (A', S.ABCD) and decimals. */
function split(text: string): string[] {
  return text
    .replace(/\\sqrt\s*\{([^{}]*)\}/g, "√($1)")
    .replace(/\\d?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, "($1)/($2)")
    .replace(/sqrt/gi, "√")
    .replace(/[−–—]/g, "-")
    .replace(/⊥/g, " vuông góc với ")
    .replace(/\/\/|∥/g, " song song với ")
    .replace(/∩/g, " giao với ")
    .replace(/[°º]/g, " độ ")
    .replace(/Δ/g, " ĐENTA ")
    .replace(/\(\s*α\s*\)|α/g, " (ANPHA) ")
    .replace(/\(\s*β\s*\)|β/g, " (BÊTA) ")
    .replace(/\$/g, " ")
    .replace(/(\d)[,.](?=\d)/g, "$1\uE001")
    .replace(/([A-Za-z0-9'\u2032\u2019])\s*\.\s*(?=[A-Z]{3})/g, "$1\uE002")
    .replace(/(\d)(?=(?:[A-Z]\d?['\u2032\u2019]?){2,}(?![a-zà-ỹ]))/g, "$1 ")
    .replace(/([=+\-/*:;,()[\]|√²^.!?])/g, " $1 ")
    .replace(/\uE001/g, ".")
    .replace(/\uE002/g, ".")
    .split(/\s+/)
    .filter(Boolean);
}

/** The one plain spelling of a command. `spoken`: heard by the microphone, so capitals mean little. */
export function canon(text: string, spoken = false): string {
  let tokens = split(text);
  const shouting = tokens.filter((t) => /[A-ZÀ-Ỹ]{2}/.test(t)).length > 3 && !/[a-zà-ỹ]/.test(text);
  if (shouting) tokens = tokens.map((t) => t.toLowerCase());
  let l: Word[] = tokens.map((t) => {
    const p = plain(t);
    if (/^(?:DENTA|ANPHA|BETA)$/.test(p)) return { raw: t, w: p, name: true };
    if (
      /^[A-Z][A-Z0-9']*(?:\.[A-Z][A-Z0-9']*)?$/.test(p) &&
      p === t.replace(/[\u2032\u2019]/g, "'")
    ) {
      // "Oxyz", "BA" are names whatever they spell; a single "A" too
      return { raw: t, w: p, name: true };
    }
    return { raw: t.toLowerCase().normalize("NFC"), w: p.toLowerCase() };
  });

  // two-word letters first: "ét xì", "em mờ"
  for (let i = 0; i < l.length - 1; i++) {
    const two = `${l[i]!.raw} ${l[i + 1]!.raw}`;
    if (SAID[two] && !l[i]!.name && !l[i + 1]!.name)
      l.splice(i, 2, { raw: two, w: SAID[two]!, name: true });
  }

  // names written or heard in small letters
  l = l.map((x, i) => {
    if (x.name) return x;
    const next = l[i + 1];
    const prev = l[i - 1];
    if (/^o(?:xyz|xy|yz|xz|zx|x|y|z)$/.test(x.w)) return { ...x, w: x.w === "ozx" ? "oxz" : x.w };
    if (x.w === "ba" || x.w === "sau" || x.w === "do") {
      // BA, not three: "đường thẳng ba", "góc giữa ba và sc"
      const after = !next || /^(?:va|voi|den|toi|cat|la|,|\)|cua|\()$/.test(next.w);
      const lead = prev && /^(?:thang|doan|giua|\()$/.test(prev.w);
      if (x.w === "ba" && lead && after) return { ...x, w: "BA", name: true };
      return x;
    }
    if (WORDS.has(x.w) && !(x.raw.length <= 2 && SAID[x.raw] && !WORDS.has(x.raw))) {
      // "đi", "bi"… only when spelled as a letter is said and no word of a command
      if (!(SAID[x.raw] && ["ca", "tê"].includes(x.raw))) return x;
    }
    if (x.w === "a") {
      // the length a, or the point A
      const p = prev?.w ?? "";
      const n = next?.w ?? "";
      const length =
        LEADS.has(p) || isNumber(p) || n === "√" || (n === "can" && !/^(?:diem|tu|dinh)$/.test(p));
      const inName = !!next && (next.name || !!SAID[next.raw]) && !WORDS.has(next.w);
      return length && !inName ? { ...x, w: "a" } : { ...x, w: "A", name: true };
    }
    if (/^\d*a$/.test(x.w) || /^[xyzt]$/.test(x.w)) return x;
    if (SAID[x.raw]) return { ...x, w: SAID[x.raw]!, name: true };
    if (/^[a-z][a-z']{0,7}\d?$/.test(x.w) && x.raw === x.w && !WORDS.has(x.w))
      return { ...x, w: x.w.toUpperCase(), name: true };
    if (/^[a-z]{1,2}\.[a-z']{3,8}$/.test(x.w)) return { ...x, w: x.w.toUpperCase(), name: true };
    return x;
  });

  // "A phẩy" → A'; letters said one by one → one name
  for (let i = 1; i < l.length; i++) {
    if (l[i]!.w === "phay" && l[i - 1]!.name && /[A-Z']$/.test(l[i - 1]!.w)) {
      const before = l[i - 1]!;
      const w = /^[A-Z]{2,}$/.test(before.w)
        ? [...before.w].map((c) => `${c}'`).join("")
        : `${before.w}'`;
      l.splice(i - 1, 2, { ...before, w });
      i--;
    } else if (l[i]!.w === "cham" && l[i - 1]!.name && l[i + 1]?.name) {
      l.splice(i - 1, 3, { raw: "", w: `${l[i - 1]!.w}.${l[i + 1]!.w}`, name: true });
      i--;
    }
  }
  const joined: Word[] = [];
  for (const x of l) {
    const p = joined[joined.length - 1];
    const letters = (t: string) => /^(?:[A-Z]\d?'?)+$/.test(t);
    const heard = (t: Word) => spoken || /^[A-Z]\d?'?$/.test(t.w);
    if (
      p?.name &&
      x.name &&
      letters(x.w) &&
      (letters(p.w) || /\.[A-Z']+$/.test(p.w)) &&
      heard(x) &&
      heard(p)
    )
      joined[joined.length - 1] = { ...p, w: p.w + x.w };
    else joined.push(x);
  }
  l = joined;

  // numbers in words, then signs in words
  const out: Word[] = [];
  const done = (w: string): Word => ({ raw: w, w, name: true });
  for (let i = 0; i < l.length; i++) {
    const x = l[i]!;
    const prev = out[out.length - 1]?.w ?? "";
    const next = l[i + 1];
    if (!x.name) {
      if (x.w === "nua" && (LEADS.has(prev) || prev === "mot" || /^\d$/.test(prev))) {
        if (prev === "mot" || prev === "1") out.pop();
        out.push(done("1/2"));
        continue;
      }
      const afterLead = LEADS.has(prev) || isNumber(prev) || /[\d)]$/.test(prev);
      const beforeSign = ["phan", "lan", "can", "do"].includes(next?.w ?? "") && x.w !== "goc";
      const unknown = /^[xyzt]$/.test(next?.w ?? "") || next?.w === "a";
      if (afterLead || beforeSign || unknown) {
        // "góc": only degrees follow it; "tam giác", "tứ giác" are no numbers
        const word =
          (next?.w === "giac" && ["tam", "tu", "luc"].includes(x.w)) ||
          (next?.w === "dien" && x.w === "tu") ||
          (x.w === "tam" && x.raw !== "tám") ||
          (x.w === "tu" && x.raw === "từ") ||
          (x.w === "nam" && x.raw === "nằm") ||
          (x.w === "sau" && x.raw === "sau") ||
          (x.w === "lam" && x.raw === "làm") ||
          // "… không?" asks; 0 only after a sign or a number
          (x.w === "khong" && !/^(?:=|\+|-|\(|,|;|la)$/.test(prev) && !isNumber(prev));
        const got = word ? null : countWords(l, i);
        if (got) {
          out.push(done(String(got[0])));
          i += got[1] - 1;
          continue;
        }
      }
      if (x.w === "bang" && prev !== "=") {
        out.push(done("="));
        continue;
      }
      if (
        x.w === "can" &&
        x.raw !== "cân" &&
        x.raw !== "cạn" &&
        (next?.w === "bac" ||
          next?.w === "cua" ||
          DIGIT[next?.w ?? ""] !== undefined ||
          /^\d/.test(next?.w ?? ""))
      ) {
        out.push(done("√"));
        if (next?.w === "bac") i += l[i + 2]?.w === "hai" ? 2 : 1;
        if (l[i + 1]?.w === "cua") i++;
        continue;
      }
      if (x.w === "am" || (x.w === "tru" && x.raw !== "trụ")) {
        out.push(done("-"));
        continue;
      }
      if (x.w === "cong") {
        out.push(done("+"));
        continue;
      }
      if (x.w === "phay" && isNumber(prev)) {
        // 1 phẩy 5
        const got = next && (/^\d+$/.test(next.w) ? [Number(next.w), 1] : countWords(l, i + 1));
        if (got && /^\d+$/.test(prev)) {
          out[out.length - 1] = done(`${prev}.${got[0]}`);
          i += got[1]!;
          continue;
        }
      }
      if (
        x.w === "phan" &&
        isNumber(prev) &&
        next &&
        (DIGIT[next.w] !== undefined || /^\d/.test(next.w))
      ) {
        out.push(done("/"));
        continue;
      }
      if (
        x.w === "tren" &&
        isNumber(prev) &&
        next &&
        (DIGIT[next.w] !== undefined || /^\d/.test(next.w))
      ) {
        out.push(done("/"));
        continue;
      }
      if (x.w === "binh" && next?.w === "phuong") {
        out.push(done("²"));
        i++;
        continue;
      }
    }
    out.push(x);
  }

  return out
    .map((x) => x.w)
    .join(" ")
    .replace(/\s*²/g, "²")
    .replace(/\s*\^\s*/g, "^")
    .replace(/√\s*\(\s*([^()]*?)\s*\)/g, (_, inner: string) => `√(${inner.replace(/\s/g, "")})`)
    .replace(/√\s+/g, "√")
    .replace(/\(\s+/g, "(")
    .replace(/\s+\)/g, ")")
    .replace(/\[\s+/g, "[")
    .replace(/\s+\]/g, "]")
    .replace(/(\d|a|\))\s*\/\s*(?=[\d(√a])/g, "$1/")
    .replace(/(\d)\s+(?=√)/g, "$1")
    .replace(/(^|[ (/\d])a\s+(?=√)/g, "$1a")
    .replace(/(\d)\s+a(?=$|[ /√])/g, "$1a")
    .replace(/(^|[=(/:;]\s*)-\s+(?=[\d√(a])/g, "$1-")
    .replace(/\s*([,;])\s*/g, "$1 ")
    .replace(/\s+([.!?:])/g, "$1")
    .replace(/[.!?]+(?=\s|$)/g, "")
    .replace(/\bvec to\b/g, "vecto")
    .replace(/\s+/g, " ")
    .trim();
}

/** Several commands in one breath: "; ", "rồi", "sau đó", new lines. A(1;2;3) stays whole. */
export function splitCommands(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of text) {
    if (ch === "(") depth++;
    if (ch === ")") depth = Math.max(0, depth - 1);
    if ((ch === ";" && !depth) || ch === "\n") {
      parts.push(cur);
      cur = "";
      depth = ch === "\n" ? 0 : depth;
    } else cur += ch;
  }
  parts.push(cur);
  return parts
    .flatMap((p) =>
      p.split(
        /(?:,?\s+(?:rồi|sau đó|tiếp theo|tiếp đó)\s+)|(?<=[a-zà-ỹ0-9)]{2}|(?:cạnh|bằng|là|=|\d)\s*a)\.\s+(?=[A-ZĐÀ-Ỹ])/i,
      ),
    )
    .map((p) =>
      p
        .trim()
        .replace(/^(?:rồi|sau đó|tiếp theo)\s+/i, "")
        .replace(/[.;,]+$/, "")
        .trim(),
    )
    .filter(Boolean);
}
export { NAME };
