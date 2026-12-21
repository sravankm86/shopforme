'use client';
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { OutfitCard, type OutfitCardProps } from './OutfitCard';
import type { ItemRecord, OutfitRecord, ScenarioRecord } from './types';

type Handlers = Omit<OutfitCardProps, 'outfit' | 'scenario' | 'itemById' | 'onSelectItem' | 'compact' | 'onOpen' | 'reviewingAccuracy'>;
type GalleryPosition={focusedId:string|null;scroll:number;limit:number};
export const GalleryNavigationContext=createContext<Map<string,GalleryPosition>|null>(null);

export function OutfitGallery({outfits, scenarioById, itemById, handlers, onSelectItem, compact=false, reviewingAccuracy=false, initialFocusId, navigationKey}: {
  outfits: OutfitRecord[];
  scenarioById: Map<string, ScenarioRecord>;
  itemById: Map<string, ItemRecord>;
  handlers: Handlers;
  onSelectItem?: (item: ItemRecord) => void;
  compact?: boolean;
  reviewingAccuracy?: boolean;
  initialFocusId?: string;
  navigationKey?:string;
}) {
  const navigation=useContext(GalleryNavigationContext);
  const saved=navigationKey?navigation?.get(navigationKey):undefined;
  const [limit, setLimit] = useState(saved?.limit??12);
  const [focusedId, setFocusedId] = useState<string | null>(initialFocusId ?? saved?.focusedId ?? null);
  const previousScroll = useRef(saved?.scroll??0);
  const detailRef = useRef<HTMLElement>(null);
  const restoreScroll = useRef(false);
  const openScroll = useRef(Boolean(initialFocusId));
  const key = outfits.map(o=>o.id).join('|');
  useEffect(() => { setFocusedId(current=>current&&outfits.some(o=>o.id===current)?current:null); }, [key]);
  useEffect(()=>{if(navigationKey)navigation?.set(navigationKey,{focusedId,scroll:previousScroll.current,limit});},[navigation,navigationKey,focusedId,limit]);
  const focused = outfits.find(o => o.id === focusedId);
  useEffect(()=>{
    if(focusedId && focused&&openScroll.current){openScroll.current=false;detailRef.current?.scrollIntoView({block:'start'});}
    else if(restoreScroll.current){restoreScroll.current=false;window.scrollTo({top:previousScroll.current});}
  },[focusedId,Boolean(focused)]);
  const open=(id:string)=>{previousScroll.current=window.scrollY;openScroll.current=true;setFocusedId(id);};
  const close=()=>{restoreScroll.current=true;setFocusedId(null);};
  const render = (o: OutfitRecord, small=false, detail=false) => <OutfitCard key={o.id} outfit={o}
    scenario={scenarioById.get(o.scenarioId)} itemById={itemById} {...handlers}
    onSelectItem={onSelectItem} compact={small} reviewingAccuracy={reviewingAccuracy} onOpen={detail?undefined:()=>open(o.id)}/>;
  return <div className="space-y-5" >
    {focused && <section className="focus-look scroll-mt-24" ref={detailRef}>
      <button type="button" className="ui-button mb-3" onClick={close}>← Back to outfits</button>
      {render(focused,false,true)}
    </section>}
    <div hidden={Boolean(focused)}>
      <div className={compact ? 'outfit-gallery outfit-gallery-compact' : 'outfit-gallery'}>{outfits.slice(0,limit).map(o=>render(o, compact))}</div>
      {outfits.length > limit && <div className="mt-4 text-center">
        <button type="button" className="ui-button" onClick={()=>setLimit(n=>n+12)}>Show more · {Math.min(limit,outfits.length)} of {outfits.length}</button>
      </div>}
    </div>
  </div>;
}
