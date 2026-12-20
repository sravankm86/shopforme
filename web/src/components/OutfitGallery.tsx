'use client';
import { useEffect, useState } from 'react';
import { OutfitCard, type OutfitCardProps } from './OutfitCard';
import type { ItemRecord, OutfitRecord, ScenarioRecord } from './types';

type Handlers = Omit<OutfitCardProps, 'outfit' | 'scenario' | 'itemById' | 'onSelectItem' | 'compact' | 'onOpen' | 'reviewingAccuracy'>;
export function OutfitGallery({outfits, scenarioById, itemById, handlers, onSelectItem, compact=false, reviewingAccuracy=false}: {
  outfits: OutfitRecord[];
  scenarioById: Map<string, ScenarioRecord>;
  itemById: Map<string, ItemRecord>;
  handlers: Handlers;
  onSelectItem?: (item: ItemRecord) => void;
  compact?: boolean;
  reviewingAccuracy?: boolean;
}) {
  const [limit, setLimit] = useState(12);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const key = outfits.map(o=>o.id).join('|');
  useEffect(() => { setLimit(12); setFocusedId(null); }, [key, compact]);
  const focused = outfits.find(o => o.id === focusedId);
  const render = (o: OutfitRecord, small=false) => <OutfitCard key={o.id} outfit={o}
    scenario={scenarioById.get(o.scenarioId)} itemById={itemById} {...handlers}
    onSelectItem={onSelectItem} compact={small} reviewingAccuracy={reviewingAccuracy} onOpen={small ? () => {setFocusedId(o.id);window.scrollTo({top:0})} : undefined}/>;
  return <div className="space-y-5">
    {focused && <section className="focus-look">
      <button type="button" className="ui-button mb-3" onClick={()=>setFocusedId(null)}>← Back to grid</button>
      {render(focused)}
    </section>}
    {!focused && <>
      <div className={compact ? 'outfit-gallery outfit-gallery-compact' : 'outfit-gallery'}>{outfits.slice(0,limit).map(o=>render(o, compact))}</div>
      {outfits.length > limit && <div className="text-center">
        <button type="button" className="ui-button" onClick={()=>setLimit(n=>n+12)}>Show more · {Math.min(limit,outfits.length)} of {outfits.length}</button>
      </div>}
    </>}
  </div>;
}
