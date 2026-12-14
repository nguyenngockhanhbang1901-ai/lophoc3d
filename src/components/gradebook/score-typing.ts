// Typing a mark into a box that already has one: the new mark replaces the old one.
// The box's text is selected when it gets the focus, but a tap on a phone often puts the caret
// back at the end, so the first keys typed would be added to the old mark ("6,0" + "7" = "6,07",
// saved as 6,07). typedOver keeps only what was typed in that case.

/** What was typed into `before` to give `after` (the inserted characters), or `after` itself
 * when it is not `before` with something inserted (the text was selected, or deleted from). */
export function typedOver(before: string, after: string): string {
  if (!before || after.length <= before.length) return after;
  let start = 0;
  while (start < before.length && before[start] === after[start]) start++;
  let end = 0;
  while (
    end < before.length - start &&
    before[before.length - 1 - end] === after[after.length - 1 - end]
  )
    end++;
  if (start + end !== before.length) return after;
  return after.slice(start, after.length - end);
}

const fresh = new WeakSet<EventTarget>();

/** onFocus of a score box: select its text, now and once the tap has placed the caret. */
export function selectOnFocus(e: { currentTarget: HTMLInputElement }) {
  const el = e.currentTarget;
  fresh.add(el);
  el.select();
  setTimeout(() => {
    if (document.activeElement === el && fresh.has(el)) el.select();
  }, 0);
}

/** onChange of a score box: the text to keep. The first change after the box got the focus
 * replaces the mark that was there (see typedOver); later changes are taken as they are. */
export function typedText(el: EventTarget, before: string, after: string): string {
  if (!fresh.has(el)) return after;
  fresh.delete(el);
  return typedOver(before, after);
}
