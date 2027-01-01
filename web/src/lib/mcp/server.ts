import type { ItemFields } from './item-fields.ts';
// Dec 27: a small read-only MCP server (JSON-RPC over streamable HTTP, JSON replies) so Muse can read one profile's
// stylist data. Tools only read; nothing here changes the wardrobe, outfits or spends anything.

export const PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];
export const SERVER_INFO = { name: 'stylist', title: 'Stylist', version: '1.0.0' };

export interface McpData {
  profile: () => Promise<unknown>;
  outfits: (o: { occasion?: string; weather?: 'Hot' | 'Cold'; keptOnly?: boolean; includeToBuy?: boolean; id?: string }) => Promise<unknown[]>;
  wardrobe: (o: { category?: string; query?: string; where: 'wardrobe' | 'shop' }) => Promise<unknown[]>;
  inspirations: () => Promise<unknown[]>;
  addItem?: (o: ItemFields) => Promise<unknown>;
  styleGuide?: () => Promise<unknown>;
  photoFixes?: () => Promise<unknown>;
  appRoutes?: () => Promise<unknown>;
  tryonKit?: (outfitId: string) => Promise<unknown>;
  saveTryon?: (o: { outfitId: string; photos: { layer: string; imageUrl: string }[] }) => Promise<unknown>;
  callApp?: (o: { method: string; path: string; query?: Record<string, string>; body?: Record<string, unknown> }) => Promise<unknown>;
  setCollagePhoto?: (o: { itemId: string; photoId?: string; imageUrl?: string }) => Promise<unknown>;
  addOutfit?: (o: { itemIds: string[]; occasion: string; name?: string; note?: string }) => Promise<unknown>;
}

const str = { type: 'string' } as const;
const readOnly = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const addOnly = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };
export const TOOLS: { name: string; title: string; description: string; inputSchema: object; annotations: typeof readOnly }[] = [
  { name: 'get_profile', title: 'Profile', description: "The signed-in person's stylist profile: name, home, sizes, favourite brands, budgets and occasions.", inputSchema: { type: 'object', properties: {} }, annotations: readOnly },
  { name: 'list_outfits', title: 'Outfits', description: 'Their saved outfits (hidden ones left out), kept first. Filter by occasion name, weather, kept only, or include outfits that need an item to buy. Each has a photo link when a try-on exists.', inputSchema: { type: 'object', properties: { occasion: { ...str, description: 'Occasion name, e.g. Casual' }, weather: { type: 'string', enum: ['Hot', 'Cold'] }, kept_only: { type: 'boolean' }, include_to_buy: { type: 'boolean' } } }, annotations: readOnly },
  { name: 'get_outfit', title: 'One outfit', description: 'One outfit with every item and its photo link.', inputSchema: { type: 'object', properties: { id: { ...str, description: 'Outfit id from list_outfits' } }, required: ['id'] }, annotations: readOnly },
  { name: 'list_wardrobe', title: 'Wardrobe', description: 'Items they own, with category, colour, brand, size and a photo link. Filter by category (Shirts, Sweaters, Pants, Shorts, Outerwear, One-pieces, Sets, Shoes, Accessories) or words.', inputSchema: { type: 'object', properties: { category: str, query: str } }, annotations: readOnly },
  { name: 'list_shop', title: 'Shop', description: 'Items they are watching to buy, with price and product link.', inputSchema: { type: 'object', properties: { query: str } }, annotations: readOnly },
  { name: 'get_style_guide', title: 'Style guide', description: 'Their own rules, what the stylist has learned about their taste, the outfit rules and the allowed item fields. Read it before suggesting or adding outfits or items.', inputSchema: { type: 'object', properties: {} }, annotations: readOnly },
  { name: 'add_item', title: 'Add an item', description: 'Save one item you have read about, with its details filled in by you: this server does no reading or AI work. Owned items go to the wardrobe; set to_buy for an item they want to buy (it goes to Shop). Give image_url as the clearest single-item product photo (no model, plain background) so it shows well in collages.', inputSchema: { type: 'object', properties: { name: { ...str, description: 'Short name, like "Navy oxford shirt"' }, category: { ...str, description: 'One of the categories in get_style_guide' }, to_buy: { type: 'boolean', description: 'True for an item to buy, false for one they own' }, layer: { ...str, description: 'Base, Shoes, Dress Jacket or Warm; left out it follows the category' }, brand: str, color: str, size: str, weather: { ...str, description: 'Hot, Cold or All' }, price: { type: 'number', description: 'Price, like 29.99' }, currency: { ...str, description: '3-letter code, like USD' }, link: { ...str, description: 'Product page, https://' }, image_url: { ...str, description: 'Product photo address, https://' }, occasions: { type: 'array', items: str, description: 'Occasion names from get_profile, if it suits only some' }, notes: str }, required: ['name', 'category'] }, annotations: addOnly },
  { name: 'add_outfit', title: 'Add an outfit', description: 'Save an outfit for one occasion from item ids in list_wardrobe or list_shop, styled by you using get_style_guide. It is saved, not kept; they keep it in the app.', inputSchema: { type: 'object', properties: { item_ids: { type: 'array', items: str, description: 'Item ids, 2 to 8' }, occasion: { ...str, description: 'Occasion name from get_profile' }, name: str, note: str }, required: ['item_ids', 'occasion'] }, annotations: addOnly },
  { name: 'list_photo_fixes', title: 'Photos to fix', description: 'Items whose collage photo needs work (none chosen, an old outline, or one the stylist made), with their photos and catalog links. Follow the steps in docs/assistant/clean-photos.md.', inputSchema: { type: 'object', properties: {} }, annotations: readOnly },
  { name: 'set_collage_photo', title: 'Set collage photo', description: 'Choose the photo collages use for one item: photo_id of one of its photos, or image_url of a clean single-item image you found or made (public https). The old photo stays with the item.', inputSchema: { type: 'object', properties: { item_id: str, photo_id: str, image_url: str }, required: ['item_id'] }, annotations: { ...addOnly, idempotentHint: true } },
  { name: 'get_tryon_kit', title: 'Try-on kit', description: "Everything the app's own try-on uses for one outfit, built by the same code: per photo (without and with the warm layer), the exact prompt and the ordered images (reference photos of the person, item photos, the last redo). Make the photos yourself with it; see docs/assistant/tryon.md.", inputSchema: { type: 'object', properties: { outfit_id: str }, required: ['outfit_id'] }, annotations: readOnly },
  { name: 'save_tryon', title: 'Save try-on', description: 'Save the try-on photos you made to the outfit, only after the person agreed in the chat. Give each as a public https image address with its layer (Base, or Warm for the photo with the warm layer). A layer you leave out keeps its current photo.', inputSchema: { type: 'object', properties: { outfit_id: str, photos: { type: 'array', items: { type: 'object', properties: { layer: { ...str, description: 'Base or Warm' }, image_url: str }, required: ['layer', 'image_url'] } } }, required: ['outfit_id', 'photos'] }, annotations: { ...addOnly, idempotentHint: false } },
  { name: 'list_app_actions', title: 'App actions', description: 'Every app action open to you, with what it does and its fields: edit, hide, keep, show again, settings, brands, occasions, learnings. Nothing can be deleted.', inputSchema: { type: 'object', properties: {} }, annotations: readOnly },
  { name: 'use_app', title: 'Use the app', description: 'Run one app action from list_app_actions, as this profile. Hiding is the way to remove (state hidden for an outfit, state removed for an item); it can be undone. No try-on or other stylist AI starts. Ask the person before you hide or change something they did not ask about.', inputSchema: { type: 'object', properties: { method: { ...str, description: 'GET, POST or PATCH' }, path: { ...str, description: 'Like /api/outfits/<id>' }, query: { type: 'object', description: 'Query values for a GET' }, body: { type: 'object', description: 'JSON fields for POST or PATCH' } }, required: ['method', 'path'] }, annotations: { ...addOnly, destructiveHint: false } },
  { name: 'list_inspirations', title: 'Inspirations', description: 'Photos of outfits they love, each with what the stylist reads from it and the occasions it is for.', inputSchema: { type: 'object', properties: {} }, annotations: readOnly },
];

type Rpc = { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> };
const ok = (id: Rpc['id'], result: unknown) => ({ jsonrpc: '2.0', id: id ?? null, result });
const fail = (id: Rpc['id'], code: number, message: string) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });
const text = (v: unknown) => ({ content: [{ type: 'text', text: JSON.stringify(v, null, 1) }], structuredContent: Array.isArray(v) ? { results: v } : v });

/** One JSON-RPC message in, one reply out (null for a notification). */
export async function handleRpc(msg: Rpc, data: McpData): Promise<object | null> {
  const id = msg?.id;
  const method = msg?.method ?? '';
  if (id === undefined || id === null) return null; // notifications (e.g. notifications/initialized) get no reply
  if (method === 'initialize') {
    const asked = String(msg.params?.protocolVersion ?? '');
    return ok(id, { protocolVersion: PROTOCOL_VERSIONS.includes(asked) ? asked : PROTOCOL_VERSIONS[0], capabilities: { tools: { listChanged: false } }, serverInfo: SERVER_INFO, instructions: 'One person\'s stylist, as a context source and system of record. Read their profile, style guide, outfits, wardrobe, items to buy and inspirations; you do the styling and reading of product pages, then save an item or an outfit. This server makes no AI calls. Use list_app_actions and use_app to edit, hide, keep and change settings like the app. Nothing can be deleted from here.' });
  }
  if (method === 'ping') return ok(id, {});
  if (method === 'tools/list') return ok(id, { tools: TOOLS });
  if (method === 'tools/call') {
    const name = String(msg.params?.name ?? '');
    const a = (msg.params?.arguments ?? {}) as Record<string, unknown>;
    const s = (k: string) => (typeof a[k] === 'string' && (a[k] as string).trim() ? (a[k] as string).trim() : undefined);
    try {
      if (name === 'get_profile') return ok(id, text(await data.profile()));
      if (name === 'list_outfits') return ok(id, text(await data.outfits({ occasion: s('occasion'), weather: a.weather === 'Hot' || a.weather === 'Cold' ? a.weather : undefined, keptOnly: a.kept_only === true, includeToBuy: a.include_to_buy === true })));
      if (name === 'get_outfit') { const r = s('id') ? await data.outfits({ id: s('id'), includeToBuy: true }) : []; return ok(id, r.length ? text(r[0]) : { content: [{ type: 'text', text: 'No outfit with that id.' }], isError: true }); }
      if (name === 'list_wardrobe') return ok(id, text(await data.wardrobe({ category: s('category'), query: s('query'), where: 'wardrobe' })));
      if (name === 'list_shop') return ok(id, text(await data.wardrobe({ query: s('query'), where: 'shop' })));
      if (name === 'list_inspirations') return ok(id, text(await data.inspirations()));
      if (name === 'get_tryon_kit' && data.tryonKit) { const r = await data.tryonKit(s('outfit_id') ?? '') as { error?: string }; return ok(id, r.error ? { content: [{ type: 'text', text: r.error }], isError: true } : text(r)); }
      if (name === 'save_tryon' && data.saveTryon) { const ph = Array.isArray(a.photos) ? a.photos.flatMap((x) => x && typeof x === 'object' && typeof (x as Record<string, unknown>).layer === 'string' && typeof (x as Record<string, unknown>).image_url === 'string' ? [{ layer: String((x as Record<string, unknown>).layer), imageUrl: String((x as Record<string, unknown>).image_url) }] : []) : []; const r = await data.saveTryon({ outfitId: s('outfit_id') ?? '', photos: ph }) as { error?: string }; return ok(id, r.error ? { content: [{ type: 'text', text: r.error }], isError: true } : text(r)); }
      if (name === 'list_app_actions' && data.appRoutes) return ok(id, text(await data.appRoutes()));
      if (name === 'use_app' && data.callApp) { const obj = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : undefined); const r = await data.callApp({ method: s('method') ?? '', path: s('path') ?? '', query: obj(a.query) as Record<string, string> | undefined, body: obj(a.body) }) as { error?: string }; return ok(id, r && typeof r === 'object' && 'error' in r && r.error ? { content: [{ type: 'text', text: r.error }], isError: true } : text(r)); }
      if (name === 'list_photo_fixes' && data.photoFixes) return ok(id, text(await data.photoFixes()));
      if (name === 'set_collage_photo' && data.setCollagePhoto) { const r = await data.setCollagePhoto({ itemId: s('item_id') ?? '', photoId: s('photo_id'), imageUrl: s('image_url') }) as { error?: string }; return ok(id, r.error ? { content: [{ type: 'text', text: r.error }], isError: true } : text(r)); }
      if (name === 'get_style_guide' && data.styleGuide) return ok(id, text(await data.styleGuide()));
      if (name === 'add_item' && data.addItem) { const occ = Array.isArray(a.occasions) ? a.occasions.filter((x): x is string => typeof x === 'string') : undefined; const r = await data.addItem({ name: s('name') ?? '', category: s('category') ?? '', toBuy: a.to_buy === true, layer: s('layer'), brand: s('brand'), color: s('color'), size: s('size'), weather: s('weather'), price: typeof a.price === 'number' ? a.price : undefined, currency: s('currency'), link: s('link'), imageUrl: s('image_url'), occasions: occ, notes: s('notes') }) as { error?: string }; return ok(id, r.error ? { content: [{ type: 'text', text: r.error }], isError: true } : text(r)); }
      if (name === 'add_outfit' && data.addOutfit) { const ids = Array.isArray(a.item_ids) ? a.item_ids.filter((x): x is string => typeof x === 'string') : []; const r = await data.addOutfit({ itemIds: ids, occasion: s('occasion') ?? '', name: s('name'), note: s('note') }) as { error?: string }; return ok(id, r.error ? { content: [{ type: 'text', text: r.error }], isError: true } : text(r)); }
      return fail(id, -32602, 'Unknown tool: ' + name);
    } catch {
      return ok(id, { content: [{ type: 'text', text: 'Could not read that just now. Try again.' }], isError: true });
    }
  }
  return fail(id, -32601, 'Method not found: ' + method);
}
