import { createHash } from 'node:crypto';

type Edge = {itemId: string; role: string};
export function compositionDigest(edges: Edge[], note: string) {
  const canonical = edges.map(e => [e.role, e.itemId].join(':')).sort();
  return createHash('sha256').update(JSON.stringify([canonical, note])).digest('hex');
}
export function signedTryon(edges: Edge[], note: string, assetId: string) {
  return 'v3:' + compositionDigest(edges, note) + ':' + assetId;
}
export function tryonVerification(signature: string | null, edges: Edge[], note: string) {
  const match = /^v3:([a-f0-9]{64}):([a-f0-9-]{36})$/i.exec(signature ?? '');
  if (!match) return {verifiedTryonId: null, staleTryonId: null};
  return match[1] === compositionDigest(edges,note)
    ? {verifiedTryonId: match[2], staleTryonId: null}
    : {verifiedTryonId: null, staleTryonId: match[2]};
}
