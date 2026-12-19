// Shared query-only facet UI and count logic for the family interface.
// @ts-nocheck
import React,{useEffect,useRef,useState} from 'react';
const h=React.createElement,Fragment=React.Fragment;
export function filtered(rows,groups,values,omit=''){
 return rows.filter(r=>groups.every(g=>g.key===omit||!(values[g.key]||[]).length||(values[g.key]||[]).some(k=>g.match(r,k))));
}
export function facetCount(rows,groups,values,group,key){
 return filtered(rows,groups,values,group.key).filter(r=>group.match(r,key)).length;
}
export function toggleFacet(values,group,key){
 const old=values[group.key]||[],on=old.includes(key);
 return {...values,[group.key]:group.multi?(on?old.filter(x=>x!==key):[...old,key]):(on&&!group.required?[]:[key])};
}
export function activeFacetCount(groups,values,defaults){
 return groups.reduce((n,g)=>n+(JSON.stringify([...(values[g.key]||[])].sort())!==JSON.stringify([...(defaults[g.key]||[])].sort())?1:0),0);
}
export function option(key,icon,label=key){return {key,icon,label};}
export const GARMENT_CATEGORIES=["Shirts","Sweaters","Pants","Shorts","Outerwear","One-pieces","Sets","Shoes","Accessories"];
export function canonicalCategory(value){return GARMENT_CATEGORIES.find(c=>c.toLowerCase()===String(value||'').trim().toLowerCase())||'';}
export function categoryGlyph(name){
 return ({Shirts:'👕',Sweaters:'🧶',Pants:'👖',Shorts:'🩳',Outerwear:'🧥','One-pieces':'👗',Sets:'👔',Shoes:'👟',Accessories:'👜'})[canonicalCategory(name)]||'◇';
}
export function matchesSearch(text,query){
 return query.trim().toLowerCase().split(/\s+/).every(w=>String(text).toLowerCase().includes(w));
}
const paths={search:'M16 16l5 5M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0',filter:'M3 6h18M3 12h18M3 18h18M8 3v6M16 9v6M10 15v6',plus:'M12 5v14M5 12h14',close:'M6 6l12 12M18 6 6 18',edit:'M12 20h9M16.5 3.5l4 4L8 20H4v-4L16.5 3.5zM14 6l4 4',lock:'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4',unlock:'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0',sun:'M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M19 5l-2 2M7 17l-2 2M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0',snow:'M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M9 4l3 3 3-3M9 20l3-3 3 3M3 10l4-1-1-4M18 19l-1-4 4-1M3 14l4 1-1 4M18 5l-1 4 4 1',check:'m5 12 4 4 10-10',clock:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 6v6l4 2',bookmark:'M6 3h12v18l-6-4-6 4z',bag:'M4 7h16l-2 14H6zM8 7V5a4 4 0 0 1 8 0v2',archive:'M3 4h18v5H3zM5 9v11h14V9M10 13h4',help:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M9 9a3 3 0 1 1 4 3c-1 1-1 1-1 3m0 3h.01',down:'M17 14V2M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z',note:'M7.9 20A9 9 0 1 0 4 16.1L2 22Z',sparkles:'M9.94 15.5A2 2 0 0 0 8.5 14.06l-6.13-1.58a.5.5 0 0 1 0-.96L8.5 9.94A2 2 0 0 0 9.94 8.5l1.58-6.13a.5.5 0 0 1 .96 0l1.58 6.13a2 2 0 0 0 1.44 1.44l6.13 1.58a.5.5 0 0 1 0 .96l-6.13 1.58a2 2 0 0 0-1.44 1.44l-1.58 6.13a.5.5 0 0 1-.96 0ZM20 3v4M22 5h-4M4 17v2M5 18H3',person:'M12 3a4 4 0 1 0 0 8 4 4 0 1 0 0-8M4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2',chevron:'m6 9 6 6 6-6'};
export function Glyph({name,size=24,filled=false}){
 return paths[name]?<svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" fill={filled?'currentColor':'none'} fillOpacity={filled?0.18:0}><path d={paths[name]}/></svg>:<span aria-hidden="true" style={{fontSize:size,lineHeight:1}}>{name||'◇'}</span>;
}
const center={display:'flex',alignItems:'center',justifyContent:'center'};
function Tile({o,n,on,dark,tap,unit}){
 const [tip,setTip]=useState(false),timer=useRef(null),held=useRef(false);
 const stop=()=>clearTimeout(timer.current);
 useEffect(()=>()=>clearTimeout(timer.current),[]);
 return <div style={{flex:'1 0 64px',minWidth:0,position:'relative'}}><button type="button" title={o.label+' · '+n+' '+unit} aria-label={o.label+', '+n+' '+unit} aria-pressed={on} onPointerDown={()=>{held.current=false;setTip(false);timer.current=setTimeout(()=>{held.current=true;setTip(true);},500);}} onPointerUp={stop} onPointerCancel={stop} onPointerLeave={stop} onBlur={()=>setTip(false)} onClick={()=>{if(held.current){held.current=false;setTip(false);return;}setTip(false);tap();}} style={{...center,width:'100%',height:50,border:0,borderRadius:13,position:'relative',background:on?(dark?'#F5F5F7':'#E8E0FF'):(dark?'#323235':'#FFF'),color:on?'#222':dark?'#F5F5F7':'#222',boxShadow:on?'0 0 0 2px #AD8AFB,0 4px 9px #0004':'0 2px 6px #0003',cursor:'pointer'}}><Glyph name={o.icon} size={24}/><span style={{position:'absolute',top:3,right:3,fontSize:11,lineHeight:'17px',minWidth:18,borderRadius:12,padding:'0 4px',fontWeight:700,background:on?'#CFB8FF':dark?'#D2D2D5':'#E6E4E8',color:'#222'}}>{n}</span></button>{tip&&<span role="tooltip" style={{position:'absolute',left:0,right:0,top:'100%',zIndex:4,whiteSpace:'normal',textAlign:'center',background:dark?'#eee':'#333',color:dark?'#222':'white',fontSize:11,padding:4,borderRadius:6}}>{o.label}</span>}</div>;
}
export function CompactFilters({dark,rows,groups,values,defaults={},onChange,query,setQuery,unit,add,addLabel='Add',active=true,shownCount,explore}){
 const [draft,setDraft]=useState(null),[search,setSearch]=useState(false);
 const ink=dark?'#F5F5F7':'#1D1D1F',bg=dark?'#111113':'#FAFAF8',card=dark?'#242426':'#FFF';
 useEffect(()=>{if(!active){setDraft(null);}},[active]);
 useEffect(()=>{if(!draft)return;const key=e=>{if(e.key==='Escape')setDraft(null);};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);},[draft]);
 const badge=activeFacetCount(groups,values,defaults);
 const count=shownCount??filtered(rows,groups,values).length;
 const button={...center,width:44,height:44,borderRadius:999,border:0,background:card,color:ink,boxShadow:'0 2px 6px #0003',position:'relative',cursor:'pointer',flexShrink:0};
 return <div style={{position:'sticky',top:0,zIndex:20,background:bg,padding:'6px 0 8px',color:ink}}>
  <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8,minHeight:44}}>
   <span aria-live="polite" style={{fontSize:14,fontWeight:650,whiteSpace:'nowrap'}}>{count} {unit}</span>
   <div style={{display:'flex',gap:9}}>
    <button type="button" aria-label="Search" aria-expanded={search} style={button} onClick={()=>{if(search)setQuery('');setSearch(!search);}}><Glyph name="search"/></button>
    <button type="button" aria-label={'Filters, '+badge+' active'} aria-expanded={!!draft} style={button} onClick={()=>setDraft({...values})}><Glyph name="filter"/>{badge>0&&<span style={{position:'absolute',top:-4,right:-3,background:'#CEB8FF',color:'#222',borderRadius:99,minWidth:17,fontSize:11,fontWeight:700,padding:'1px 4px'}}>{badge}</span>}</button>
    {explore&&<button type="button" style={{...button,width:'auto',padding:'0 12px',fontWeight:650,fontSize:13}} onClick={explore}>Explore</button>}
    {add&&<button type="button" aria-label={addLabel} style={{...button,background:ink,color:bg}} onClick={add}><Glyph name="plus"/></button>}
   </div>
  </div>
  {search&&<input autoFocus type="search" aria-label={'Search '+unit} placeholder={'Search '+unit} value={query} onChange={e=>setQuery(e.target.value)} style={{width:'100%',boxSizing:'border-box',marginTop:8,height:44,border:0,borderRadius:12,padding:'0 12px',background:card,color:ink,fontSize:16}}/>}
  {draft&&<div style={{position:'fixed',inset:'0 0 64px',zIndex:90,display:'flex',alignItems:'end',justifyContent:'center',background:'#0008'}} onClick={()=>setDraft(null)}>
    <section role="dialog" aria-modal="true" aria-label="Filters" onClick={e=>e.stopPropagation()} style={{background:card,borderRadius:'22px 22px 0 0',width:'100%',maxWidth:460,padding:'12px 16px 16px',boxSizing:'border-box',maxHeight:'80vh',overflow:'auto',boxShadow:'0 -8px 30px #0005'}}>
     <div style={{width:40,height:4,borderRadius:4,background:'#888',margin:'0 auto 4px'}}/>
     <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',fontSize:20,fontWeight:700}}>Filters<button aria-label="Close filters" style={{...button,boxShadow:'none'}} onClick={()=>setDraft(null)}><Glyph name="close"/></button></div>
     {groups.map(g=><section key={g.key} aria-label={g.label} style={{marginTop:11}}><div style={{fontSize:11,letterSpacing:'.06em',fontWeight:700,opacity:.75,textTransform:'uppercase',marginBottom:8}}>{g.label}</div><div style={{display:'flex',flexWrap:'wrap',gap:8}}>{g.options.map(o=><Tile key={o.key} o={o} n={facetCount(rows,groups,draft,g,o.key)} on={(draft[g.key]||[]).includes(o.key)} dark={dark} unit={unit} tap={()=>setDraft(v=>toggleFacet(v,g,o.key))}/>)}</div></section>)}
     <div style={{display:'flex',gap:10,marginTop:19}}><button style={{...button,width:'auto',flex:1,borderRadius:11,fontWeight:650,fontSize:13}} onClick={()=>{setDraft({...defaults});}}>Clear filters</button><button style={{...button,width:'auto',flex:1,borderRadius:11,background:ink,color:bg,fontWeight:650,fontSize:13}} onClick={()=>{onChange(draft);setDraft(null);}}>Apply · {filtered(rows,groups,draft).length}</button></div>
    </section></div>}
 </div>;
}
