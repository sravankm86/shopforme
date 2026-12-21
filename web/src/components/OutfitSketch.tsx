'use client';
import {useEffect,useState,type CSSProperties} from 'react';
import {availableItem,colorFamily} from '../lib/waiting-style';
import type {ItemRecord} from './types';

const tones:Record<string,string>={cream:'#c9c0aa',tan:'#b9a88e',blue:'#929ca8',green:'#a1aa96',red:'#b79a91',gray:'#a09e98',purple:'#aaa1b0',yellow:'#bbaf8b'};
const color=(i?:ItemRecord)=>tones[colorFamily(i?.color??'')??'']??'#b6b1a5';
const slot=(i:ItemRecord)=>i.layer==='Warm'||i.layer==='Dress Jacket'||i.category==='Outerwear'?'layer':i.category==='One-pieces'||i.category==='Sets'?'one':i.category==='Pants'||i.category==='Shorts'?'bottom':i.category==='Shoes'?'shoe':i.category==='Accessories'?'extra':'top';

/** Illustrative alternatives only: the anchor is fixed; companions rotate among weather-compatible owned items. */
export function sketchItems(items:ItemRecord[],anchor:ItemRecord|undefined,weather:string|undefined,round:number){
 const pool=items.filter(i=>availableItem(i)&&(!weather||weather==='All'||i.weatherMode==='All'||i.weatherMode===weather));
 const pick=(s:string)=>{const options=pool.filter(i=>slot(i)===s&&i.id!==anchor?.id);return options.length?options[round%options.length]:undefined};
 const selected:ItemRecord[]=[];
 for(const s of ['top','bottom','shoe',...(weather==='Cold'?['layer']:[])]){
  if(anchor&&slot(anchor)==='one'&&['top','bottom'].includes(s))continue;
  const option=anchor&&slot(anchor)===s?anchor:pick(s);if(option)selected.push(option);
 }
 if(anchor&&!selected.some(i=>i.id===anchor.id))selected.push(anchor);
 return selected;
}
const paths={
 top:'M65 18 49 24 28 38 16 65 39 75 51 55 51 110 130 110 130 55 143 75 165 65 153 38 132 24 116 18 Q110 38 91 38 72 38 65 18Z',
 longTop:'M65 18 46 25 28 38 15 112 36 116 51 65 51 110 130 110 130 65 145 116 166 112 153 38 135 25 116 18 Q110 38 91 38 72 38 65 18Z',
 pants:'M53 107H130L138 222H108L91 153 74 222H46Z',
 shorts:'M53 107H130L137 166H104L91 137 78 166H46Z',
 one:'M65 18 44 26 19 62 39 75 52 54 57 107 39 207Q91 220 143 207L125 107 130 54 143 75 163 62 138 26 116 18Q91 47 65 18Z',
 shoes:'M46 222H74L76 237Q60 245 31 239L33 232ZM108 222H138L151 232 153 239Q126 245 106 237Z',
 shoesShort:'M46 180H74L76 195Q60 203 31 197L33 190ZM108 180H138L151 190 153 197Q126 203 106 195Z',
 layer:'M65 18 45 25 29 38 14 116 33 120 51 66 49 120 83 120 83 51 65 18ZM116 18 136 25 152 38 167 116 148 120 130 66 132 120 99 120 99 51 116 18Z',
 extra:'M150 144Q167 131 180 143L180 174H150Z M155 144Q156 124 165 124 175 124 175 144',
};
function Drawing({items,anchorId,compact=false}:{items:ItemRecord[];anchorId?:string;compact?:boolean}){
 const by=(s:string)=>items.find(i=>slot(i)===s);
 const top=by('top'),bottom=by('bottom'),one=by('one'),shoe=by('shoe'),layer=by('layer'),extra=by('extra');
 const short=bottom?.category==='Shorts';
 const draw=(s:string,i:ItemRecord|undefined,d:string,details?:string)=>i&&<g key={s+i.id} className={'sketch-item'+(i.id===anchorId?' sketch-anchor':'')} style={{'--sketch-fill':color(i)} as CSSProperties}><path className="sketch-outline" pathLength="1" d={d}/>{details&&<path className="sketch-detail" pathLength="1" d={details}/>}</g>;
 return <svg className={'outfit-sketch'+(compact?' compact':'')} viewBox="0 0 182 252" role="img" aria-label="Fashion sketch of a coordinated outfit">
 {!one&&draw('bottom',bottom,short?paths.shorts:paths.pants,'M55 115H128 M91 116V132 M58 116Q59 130 71 135 M125 116Q124 130 112 135')}
 {one?draw('one',one,paths.one,'M58 107H124'):draw('top',top,top?.category==='Sweaters'||top?.weatherMode==='Cold'?paths.longTop:paths.top,'M66 21Q91 50 115 21 M53 104H128')}
 {draw('shoe',shoe,short?paths.shoesShort:paths.shoes)}
 {draw('layer',layer,paths.layer,'M76 39 83 57 M106 57 115 39 M54 109H76 M106 109H128')}
 {draw('extra',extra,paths.extra)}
 </svg>
}
const lines=['Good taste takes a little time.','An outfit is just a good idea, well dressed.','A little styling goes a long way.'];
export function OutfitSketch({items,anchor,weather,fixed,compact=false,quote=true}:{items:ItemRecord[];anchor?:ItemRecord;weather?:string;fixed?:ItemRecord[];compact?:boolean;quote?:boolean}){
 const [round,setRound]=useState(0);
 useEffect(()=>{if(compact||fixed||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;const timer=setInterval(()=>setRound(n=>n+1),4200);return()=>clearInterval(timer)},[compact,fixed]);
 const selection=fixed??sketchItems(items,anchor,weather,round);
 return <div className={'sketch-wrap'+(compact?' sketch-mini':'')} role="status" aria-label="Preparing your outfit"><Drawing items={selection} anchorId={anchor?.id} compact={compact}/>{quote&&!compact&&<p>{lines[round%lines.length]}</p>}</div>
}
