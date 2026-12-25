'use client';
/** Dec 23 (his words "Within the item, there is an explore more", built Dec 25): on an item on Watching,
 *  a near duplicate he owns, his usual size and the sizes he owns from that brand, and the lowest price online. */
import {useState,type ReactNode} from 'react';
import {Icon,type IconName} from './StylistIcons';
import {Photo,itemLabel,itemMedia,request} from './StylistUI';
import {formatMoney} from './format';
import type {ItemRecord,MemberRecord} from './types';
import {brandSizes,nearDuplicate} from '../lib/explore';
import {resolveSavedSizeForCategory} from '../lib/ai/brief-d-guards';

type Lowest={found:boolean;priceCents:number|null;currency:string;store:string;url:string|null};
export function ExploreMore({item,owned,member}:{item:ItemRecord;owned:ItemRecord[];member:MemberRecord}){
 const [state,setState]=useState<'idle'|'run'|'done'>('idle'),[low,setLow]=useState<Lowest|null>(null),[err,setErr]=useState('');
 const go=async()=>{setState('run');setErr('');try{setLow(await request<Lowest>('/api/items/'+item.id+'/explore','POST',{userId:member.id}))}catch(e){setErr(e instanceof Error?e.message:'Could not check prices online.')}setState('done')};
 const ico=(n:IconName)=><span className="wth"><Icon name={n} size={18}/></span>;
 if(state==='idle')return <button className="srw explore" onClick={()=>void go()}><Icon name="spark" size={20}/><span className="t">Explore more<small>Near duplicate, size and price online</small></span><span className="chev"><Icon name="back" size={16}/></span></button>;
 if(state==='run')return <div className="xpl" role="status" aria-label="Exploring">{(['looks','tag','link'] as IconName[]).map(n=><div className="wrow" key={n}>{ico(n)}<div className="xb"><div className="bar0" style={{width:'55%'}}><span className="scan"/></div><div className="bar0" style={{width:'80%'}}><span className="scan"/></div></div></div>)}</div>;
 const dup=nearDuplicate(item,owned);const usual=resolveSavedSizeForCategory(member.sizes,item.category)??'';const bs=brandSizes(item,owned);
 const row=(lead:ReactNode,t:ReactNode,sub:string)=><div className="wrow">{lead}<div className="xb"><div className="xt">{t}</div>{sub&&<small>{sub}</small>}</div></div>;
 const cheaper=low?.found&&low.priceCents!=null&&(item.priceCents==null||low.priceCents<item.priceCents);
 return <div className="xpl">
  {dup?row(<span className="wth"><Photo id={itemMedia(dup)} w={400}/></span>,<><b>Near duplicate</b> in wardrobe: {itemLabel(dup)}</>,'Same kind of item, close in color or name.'):row(ico('looks'),'No near duplicate in wardrobe','Nothing you own is this close in kind and color.')}
  {row(ico('tag'),'Usual size: '+(usual||'not set'),'Tag says '+(item.sizeLabel||'no size')+(bs.length?'. Other '+(item.brandName||'')+' items you own: '+bs.join(', ')+'.':'.'))}
  {err?row(ico('link'),'Lowest online: not checked',err):row(ico('link'),cheaper?<>Lower online: <b>{formatMoney(low!.priceCents,low!.currency)}</b>{low!.store?' at '+low!.store:''}</>:'No lower price found online',cheaper?'Same item, checked just now.':'Checked just now for the same item.')}
 </div>;
}
