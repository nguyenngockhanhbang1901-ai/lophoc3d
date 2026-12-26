// A Word file made on one page and taken to "Trộn đề" without saving it first.
let held: { name: string; bytes: Uint8Array } | null = null;
export const carryPaper = (name: string, bytes: Uint8Array) => {
  held = { name, bytes };
};
export const carriedPaper = () => {
  const h = held;
  held = null;
  return h;
};
