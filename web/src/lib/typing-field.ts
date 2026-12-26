// Dec 26: the boxes the on-screen keyboard opens for. Checkboxes, radios, sliders and buttons don't open one.
const NO_KEYBOARD = new Set(['checkbox', 'radio', 'range', 'button', 'submit', 'reset', 'file', 'color', 'image', 'hidden']);
export function isTypingField(el: { tagName: string; getAttribute(name: string): string | null; isContentEditable?: boolean }): boolean {
  const tag = el.tagName.toLowerCase();
  if (tag === 'textarea') return true;
  if (tag === 'input') return !NO_KEYBOARD.has((el.getAttribute('type') || 'text').toLowerCase());
  return !!el.isContentEditable;
}
