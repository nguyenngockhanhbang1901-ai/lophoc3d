// What is pasted from Word: the plain text of the clipboard has lost the formulas, but its HTML
// carries each Equation as OMML in a comment for Word itself. Those become $LaTeX$ here.
import { ommlToLatex } from "@/lib/exam/omml";

const M = "http://schemas.openxmlformats.org/officeDocument/2006/math";

/** Word's own OMML in HTML: spans between the m: tags, attributes and entities in HTML's manner. */
function formula(source: string): string {
  const xml = source
    .replace(/<\/?(?!\/?m:)[a-zA-Z!?][^>]*>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&(?!#|amp;|lt;|gt;|quot;)/g, "&amp;")
    .replace(/(\sm:[A-Za-z]+)=([^\s"'>/]+)/g, '$1="$2"')
    // a run without m:t has its letters straight inside
    .replace(/<m:r>([\s\S]*?)<\/m:r>/g, (whole, inside: string) => {
      if (/<m:t[\s>]/.test(inside)) return whole;
      const look = /^\s*(<m:rPr>[\s\S]*?<\/m:rPr>|<m:rPr\/>)?/.exec(inside)![0];
      const letters = inside.slice(look.length).replace(/[\r\n]+/g, "");
      return `<m:r>${look}<m:t>${letters}</m:t></m:r>`;
    });
  const doc = new DOMParser().parseFromString(`<r xmlns:m="${M}">${xml}</r>`, "application/xml");
  if (doc.getElementsByTagName("parsererror").length) return "";
  return [...doc.getElementsByTagNameNS(M, "oMath")]
    .map((e) => ommlToLatex(e).trim())
    .filter(Boolean)
    .map((t) => `$${t}$`)
    .join(" ");
}

/** null: nothing here that the plain text does not have. */
export function wordClipboard(html: string): string | null {
  if (!/<m:oMath/.test(html)) return null;
  const held: string[] = [];
  let lost = false;
  const marked = html
    .replace(/<!--\[if gte msEquation \d+\]>([\s\S]*?)<!\[endif\]-->/g, (_, omml: string) => {
      const tex = formula(omml);
      if (!tex) lost = true;
      return ` \ue010${held.push(tex || "[công thức không đọc được]") - 1}\ue010 `;
    })
    .replace(/<!\[if !msEquation\]>[\s\S]*?<!\[endif\]>/g, "");
  if (!held.length || (lost && held.every((h) => h.startsWith("[")))) return null;
  const doc = new DOMParser().parseFromString(marked, "text/html");
  doc.querySelectorAll("style,script,head").forEach((e) => e.remove());
  const text = [...doc.querySelectorAll("p,li,h1,h2,h3,td,div")]
    .filter((e) => !e.querySelector("p,li,h1,h2,h3,td,div"))
    .map((e) => (e.textContent ?? "").replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
  return (text || (doc.body.textContent ?? "").replace(/\s+/g, " ").trim())
    .replace(/ ?\ue010(\d+)\ue010 ?/g, (_, n: string) => ` ${held[Number(n)]} `)
    .replace(/ +/g, " ")
    .replace(/ ([.,;:?!)])/g, "$1")
    .trim();
}

const CARRY = "giai-bai.de";
/** "AI giải" beside a question: the page opens with it. */
export function carryQuestion(text: string) {
  try {
    sessionStorage.setItem(CARRY, text);
  } catch {
    /* the page opens empty */
  }
}
export function carriedQuestion(): string {
  try {
    const t = sessionStorage.getItem(CARRY) ?? "";
    sessionStorage.removeItem(CARRY);
    return t;
  } catch {
    return "";
  }
}
