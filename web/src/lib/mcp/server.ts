// Dec 27: a small read-only MCP server (JSON-RPC over streamable HTTP, JSON replies) so Muse can read one profile's
// stylist data. Tools only read; nothing here changes the wardrobe, outfits or spends anything.

export const PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];
export const SERVER_INFO = { name: 'stylist', title: 'Stylist', version: '1.0.0' };

export interface McpData {
  profile: () => Promise<unknown>;
  outfits: (o: { occasion?: string; weather?: 'Hot' | 'Cold'; keptOnly?: boolean; includeToBuy?: boolean; id?: string }) => Promise<unknown[]>;
  wardrobe: (o: { category?: string; query?: string; stage: 'owned' | 'watchlist' }) => Promise<unknown[]>;
  inspirations: () => Promise<unknown[]>;
}

const str = { type: 'string' } as const;
const readOnly = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
export const TOOLS = [
  { name: 'get_profile', title: 'Profile', description: "The signed-in person's stylist profile: name, home, sizes, favourite brands, budgets and occasions.", inputSchema: { type: 'object', properties: {} }, annotations: readOnly },
  { name: 'list_outfits', title: 'Outfits', description: 'Their saved outfits (hidden ones left out), kept first. Filter by occasion name, weather, kept only, or include outfits that need an item to buy. Each has a photo link when a try-on exists.', inputSchema: { type: 'object', properties: { occasion: { ...str, description: 'Occasion name, e.g. Casual' }, weather: { type: 'string', enum: ['Hot', 'Cold'] }, kept_only: { type: 'boolean' }, include_to_buy: { type: 'boolean' } } }, annotations: readOnly },
  { name: 'get_outfit', title: 'One outfit', description: 'One outfit with every item and its photo link.', inputSchema: { type: 'object', properties: { id: { ...str, description: 'Outfit id from list_outfits' } }, required: ['id'] }, annotations: readOnly },
  { name: 'list_wardrobe', title: 'Wardrobe', description: 'Items they own, with category, colour, brand, size and a photo link. Filter by category (Shirts, Sweaters, Pants, Shorts, Outerwear, One-pieces, Sets, Shoes, Accessories) or words.', inputSchema: { type: 'object', properties: { category: str, query: str } }, annotations: readOnly },
  { name: 'list_shop', title: 'Shop', description: 'Items they are watching to buy, with price and product link.', inputSchema: { type: 'object', properties: { query: str } }, annotations: readOnly },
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
    return ok(id, { protocolVersion: PROTOCOL_VERSIONS.includes(asked) ? asked : PROTOCOL_VERSIONS[0], capabilities: { tools: { listChanged: false } }, serverInfo: SERVER_INFO, instructions: 'Read-only access to one person\'s stylist app: profile, outfits, wardrobe, items to buy and inspirations.' });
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
      if (name === 'list_wardrobe') return ok(id, text(await data.wardrobe({ category: s('category'), query: s('query'), stage: 'owned' })));
      if (name === 'list_shop') return ok(id, text(await data.wardrobe({ query: s('query'), stage: 'watchlist' })));
      if (name === 'list_inspirations') return ok(id, text(await data.inspirations()));
      return fail(id, -32602, 'Unknown tool: ' + name);
    } catch {
      return ok(id, { content: [{ type: 'text', text: 'Could not read that just now. Try again.' }], isError: true });
    }
  }
  return fail(id, -32601, 'Method not found: ' + method);
}
