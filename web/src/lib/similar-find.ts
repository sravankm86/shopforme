/** Dec 30: Find similar on a Shop item. One Find items search, told what the item is and to return other options. */
export function similarNote(it: { brandName?: string | null; name: string; color?: string | null; category?: string | null }): string {
  const what = [it.brandName, it.name].filter(Boolean).join(' ').trim();
  const colour = it.color?.trim() ? `, ${it.color.trim()}` : '';
  return `Find options similar to this item (one they own or are watching): ${what}${colour}. Keep the same look and style, `
    + 'and show other choices: other brands, prices or colours. Do not return this same product.';
}
