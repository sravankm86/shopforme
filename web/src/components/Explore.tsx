'use client';
import { useState } from 'react';
import { OutfitGallery } from './OutfitGallery';
import { type OutfitCardProps } from './OutfitCard';
import { mediaUrl, primaryMediaId, shortPieceLabel } from './format';
import { ScenarioIcon } from './Icons';
import { scenarioExplore } from './ui-model';
import type { GarmentCategory, ItemRecord, OutfitRecord, ScenarioRecord } from './types';

type Handlers = Omit<OutfitCardProps,'outfit'|'scenario'|'itemById'|'onSelectItem'|'compact'|'onOpen'>;
type Drill = {kind:'unlocked', outfitId?:string} | {kind:'repeated', itemId:string};
function Thumbnail({item}: {item: ItemRecord}) {
  const id=primaryMediaId(item.media);
  return <div className="explore-thumb">{id ? <img src={mediaUrl(id)} alt={shortPieceLabel(item)} loading="lazy"/> : <span>{item.category}</span>}</div>;
}

export function Explore({scenarios,outfits,items,itemById,scenarioById,handlers,onClose,onSelectItem,onOpenWatchlist}: {
  scenarios: ScenarioRecord[]; outfits: OutfitRecord[]; items: ItemRecord[];
  itemById: Map<string,ItemRecord>; scenarioById: Map<string,ScenarioRecord>; handlers: Handlers;
  onClose: ()=>void; onSelectItem:(item:ItemRecord)=>void; onOpenWatchlist:(item:ItemRecord,scenarioId:string)=>void;
}) {
  const [scenarioId,setScenarioId]=useState<string|null>(null);
  const [category,setCategory]=useState<GarmentCategory|'all'>('all');
  const [drill,setDrill]=useState<Drill|null>(null);
  const scenario=scenarios.find(s=>s.id===scenarioId);
  const scrollTop=()=>window.scrollTo({top:0});
  const choose=(id:string)=>{setScenarioId(id);setCategory('all');setDrill(null);scrollTop()};
  if(!scenario) return <section className="space-y-5">
    <button type="button" className="ui-button" onClick={onClose}>← Outfits</button>
    <div className="section-heading"><h2>Explore</h2><p>Make more of your wardrobe, one occasion at a time.</p></div>
    {scenarios.length===0 ? <div className="empty-state">Add an occasion in Settings to start exploring.</div> :
    <div className="scenario-grid">{[...scenarios].sort((a,b)=>a.sortOrder-b.sortOrder).map(s=>{
      const x=scenarioExplore(s,outfits,items);
      return <button type="button" key={s.id} className="scenario-tile" onClick={()=>choose(s.id)}>
        <span className="scenario-icon"><ScenarioIcon name={s.name} slug={s.slug} size={23}/></span>
        <div><h3 title={s.name}>{s.name}</h3><div className="scenario-count">{x.locked.length}<span> / {s.targetOutfits || '—'}</span></div><p>Locked outfits · {x.live.length} active</p></div>
        <div className="scenario-progress" aria-label={`${x.locked.length} locked of ${s.targetOutfits} target`}><i style={{width:`${s.targetOutfits>0?Math.min(100,x.locked.length/s.targetOutfits*100):0}%`}}/></div>
      </button>})}</div>}
  </section>;
  const x=scenarioExplore(scenario,outfits,items);
  if(drill){
    const repeated=drill.kind==='repeated'?x.repeated.find(a=>a.item.id===drill.itemId):null;
    const looks=drill.kind==='unlocked'?x.unlocked:repeated?.outfits??[];
    return <section className="space-y-5">
      <button type="button" className="ui-button" onClick={()=>{setDrill(null);scrollTop()}}>← {scenario.name}</button>
      <div className="section-heading"><h2>{drill.kind==='unlocked'?'Unlocked outfits':shortPieceLabel(repeated?.item)}</h2><p>{looks.length} {drill.kind==='unlocked'?'to review':'active outfits using this piece'}</p></div>
      {looks.length ? <OutfitGallery outfits={looks} scenarioById={scenarioById} itemById={itemById} handlers={handlers} onSelectItem={onSelectItem} initialFocusId={drill.kind==='unlocked'?drill.outfitId:undefined}/> : <div className="empty-state">No outfits in this view.</div>}
    </section>;
  }
  return <section className="space-y-6">
    <button type="button" className="ui-button" onClick={()=>{setScenarioId(null);scrollTop()}}>← All occasions</button>
    <div className="section-heading"><h2>{scenario.name}</h2><p>{x.locked.length} of {scenario.targetOutfits || '—'} locked · {x.live.length} active outfits</p></div>
    <div className="explore-sections">
      <section className="ui-panel space-y-4">
        <div><h3 className="text-lg font-semibold">Reimagine your wardrobe</h3><p className="text-sm text-[var(--muted)]">Unlocked outfits made with pieces you already own.</p></div>
        <button type="button" className="explore-link" onClick={()=>{setDrill({kind:'unlocked'});scrollTop()}}>
          <div className="min-w-0"><strong>{x.unlocked.length} unlocked outfits</strong><p>Review and lock your favorites</p></div><span>→</span>
        </button>
        {x.unlocked.length>0 && <div className="flex gap-2">{x.unlocked.slice(0,3).map(o=>{
          const img=primaryMediaId(o.media);const item=items.find(i=>i.id===o.items[0]?.itemId);
          return <button key={o.id} type="button" className="explore-preview" onClick={()=>{setDrill({kind:'unlocked',outfitId:o.id});scrollTop()}} aria-label={`Review outfit #${o.outfitNumber}`}>
            {img?<img src={mediaUrl(img)} alt={`Outfit #${o.outfitNumber}`} loading="lazy"/>:item?<Thumbnail item={item}/>:null}</button>;
        })}</div>}
      </section>
      <section className="ui-panel space-y-4">
        <div><h3 className="text-lg font-semibold">Expand your wardrobe</h3><p className="text-sm text-[var(--muted)]">Shopping watchlist pieces for {scenario.name}.</p></div>
        {x.watchlist.length===0?<p className="text-sm text-[var(--muted)]">No watchlist items for this occasion yet.</p>:x.watchlist.map(({item,outfits:looks})=>
          <button key={item.id} type="button" className="explore-link" onClick={()=>onOpenWatchlist(item,scenario.id)}><Thumbnail item={item}/><div className="flex-1 min-w-0"><strong>{shortPieceLabel(item)}</strong><p>{looks.length} potential {looks.length===1?'outfit':'outfits'}</p></div><span>→</span></button>)}
      </section>
    </div>
    <section className="ui-panel space-y-4">
      <div><h3 className="text-lg font-semibold">Repeated pieces</h3><p className="text-sm text-[var(--muted)]">Pieces used in more than two active outfits. Shoes are grouped separately by category.</p></div>
      {x.repeated.length===0?<p className="text-sm text-[var(--muted)]">No pieces used more than twice.</p>:<>
        <div className="flex flex-wrap gap-2" aria-label="Repeated piece categories">
          <button type="button" className="ui-chip" aria-pressed={category==='all'} onClick={()=>setCategory('all')}>All · {x.repeated.length}</button>
          {[...x.categories].map(([cat,items])=><button key={cat} type="button" className="ui-chip" aria-pressed={category===cat} onClick={()=>setCategory(cat)}>{cat} · {items.length}</button>)}
        </div>
        <div className="repeat-grid">{(category==='all'?x.repeated:x.categories.get(category)??[]).map(({item,outfits:looks})=>
          <button key={item.id} type="button" className="explore-link" onClick={()=>{setDrill({kind:'repeated',itemId:item.id});scrollTop()}}>
            <Thumbnail item={item}/><div className="min-w-0 flex-1"><strong>{shortPieceLabel(item)}</strong><p>{item.category} · {looks.length} outfits</p></div><span>→</span></button>)}</div>
      </>}
    </section>
  </section>;
}
