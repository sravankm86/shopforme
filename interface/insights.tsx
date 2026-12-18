// @ts-nocheck
import React,{useState,useRef} from 'react';
import {useRecords} from '@airtable/blocks/interface/ui';
import {CompactFilters,filtered,matchesSearch,option,Glyph,categoryGlyph,canonicalCategory,GARMENT_CATEGORIES} from './filters';
const h=React.createElement,Fragment=React.Fragment;

const storage='family.wardrobe.currentUser';
function val(r,t,n){const f=t.getFieldByNameIfExists(n);return f?r.getCellValue(f):null;}
function str(r,t,n){const f=t.getFieldByNameIfExists(n);return f?r.getCellValueAsString(f):'';}
function owns(r,t,id){const a=val(r,t,'Users')||[];return a.length===1&&a[0].id===id;}
function applies(r,t,id){const a=val(r,t,'Users')||[];return a.length===0||a.some(x=>x.id===id);}
function choices(t,n){return (t.getFieldByNameIfExists(n)?.options?.choices||[]).map(x=>x.name);}
function history(status){return status==='Rejected'||status==='Closed';}
function scopedKey(key,name){return JSON.stringify([[key],name]);}
const priorities=['High','Medium','Low','Unprioritized'];
const fresh=()=>({title:'',solution:'',category:'',layer:'',occasions:[],weather:[],priority:'Medium',notes:'',evidence:''});
function formFrom(r,t){return {title:str(r,t,'Gap'),solution:str(r,t,'Suggested solution'),category:canonicalCategory(str(r,t,'Category')),layer:str(r,t,'Layer'),occasions:(val(r,t,'Occasions')||[]).map(x=>x.name),weather:(val(r,t,'Weather bands')||[]).map(x=>x.name),priority:str(r,t,'Priority'),notes:str(r,t,'Notes'),evidence:str(r,t,'Evidence')};}
export function Insights({t,user,selected,p,button,dark,activeTab,scopedTermsRecords,scopedWard}){
 const all=useRecords(t.gaps),ward=scopedWard,terms=scopedTermsRecords;
 const records=all.filter(r=>owns(r,t.gaps,user.id)), latest=useRef(records);latest.current=records;
 const [query,setQuery]=useState(''),[values,setValues]=useState({status:['Open','Accepted']}),[editor,setEditor]=useState(null),[form,setForm]=useState(fresh),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const status=r=>str(r,t.gaps,'Insight status');
 const scopedTerms=terms.filter(r=>applies(r,t.terms,user.id)&&!val(r,t.terms,'Retired')&&str(r,t.terms,'Facet')==='Occasion').map(r=>str(r,t.terms,'Term'));
 const occasionOptions=choices(t.gaps,'Occasions').filter(v=>scopedTerms.includes(v)||form.occasions.includes(v));
 const card={background:p.card,borderRadius:20,padding:16,boxShadow:p.shadow,marginBottom:12};
 const control={...button,display:'block',width:'100%',fontWeight:400,margin:'6px 0 12px',boxSizing:'border-box',boxShadow:'none',background:p.bg};
 const muted={fontSize:12,color:p.muted};
 const actionIcon={...button,display:'flex',alignItems:'center',justifyContent:'center',width:44,height:44,minWidth:44,minHeight:44,padding:0,border:0,borderRadius:14};
 const change=(k,v)=>setForm(x=>({...x,[k]:v}));
 const current=()=>{if(selected.current!==user.id)throw Error('Family member changed. Reopen the editor.');};
 const owned=id=>{current();const r=latest.current.find(x=>x.id===id);if(!r||!owns(r,t.gaps,user.id))throw Error('Insight no longer belongs to this member.');return r;};
 async function audit(id,title,reason){
  const d={Decision:title,Date:new Date().toISOString().slice(0,10),Kind:{name:'Note'},'Made by':{name:'Person'},'Recorded by':'Manual',Reason:reason,Users:[{id:user.id}],Insights:[{id}],'Scoped key':scopedKey(user.key,title)};
  try{current();if(!t.decisions.hasPermissionToCreateRecords([{fields:d}]))throw Error();await t.decisions.createRecordAsync(d);}catch{setMessage('Insight saved; the separate audit entry could not be recorded. The insight itself is saved.');}
 }
 async function update(id,fields,title,reason){
  owned(id);if(!t.gaps.hasPermissionToUpdateRecords([{id,fields}]))throw Error('No permission to edit this insight.');
  await t.gaps.updateRecordAsync(id,fields);await audit(id,title,reason);
 }
 async function action(task){if(busy)return;setBusy(true);setMessage('');try{await task();setEditor(null);}catch(e){setMessage(e.message||'Unable to save.');}finally{setBusy(false);}}
 const openEdit=r=>{setForm(formFrom(r,t.gaps));setEditor({id:r.id,mode:'edit'});setMessage('');};
 const openNew=()=>{setForm(fresh());setEditor({mode:'new'});setMessage('');};
 const save=()=>action(async()=>{
  current();if(!form.title.trim())throw Error('Enter the insight.');
  const payload={Gap:form.title.trim(),'Suggested solution':form.solution.trim(),Category:form.category.trim(),Layer:form.layer?{name:form.layer}:null,Occasions:form.occasions.map(name=>({name})),'Weather bands':form.weather.map(name=>({name})),Priority:form.priority?{name:form.priority}:null,Notes:form.notes,'Scoped key':scopedKey(user.key,form.title.trim())};
  if(editor.mode==='new'){
   const fields={...payload,Users:[{id:user.id}],'Insight status':{name:'Open'},Source:{name:'Manual'},'Observation key':'manual:'+Date.now()+':'+Math.random().toString(36).slice(2),Evidence:'User reported: '+form.title.trim()};
   if(!t.gaps.hasPermissionToCreateRecords([{fields}]))throw Error('No permission to add an insight.');
   const id=await t.gaps.createRecordAsync(fields);await audit(id,'Manual insight added',form.title+'\n'+form.solution+'\n'+form.notes);
  }else await update(editor.id,payload,'Insight edited',form.title+'\n'+form.solution+'\n'+form.notes);
 });
 const decide=(r,next,reason='')=>action(async()=>{
  const row=owned(r.id);
  if(history(status(row)))throw Error('This insight is already in history.');
  const fields={'Insight status':{name:next}};
  if(reason.trim())fields.Notes=[str(row,t.gaps,'Notes'),'Rejection reason: '+reason.trim()].filter(Boolean).join('\n');
  await update(row.id,fields,'Insight '+next.toLowerCase(),str(row,t.gaps,'Gap')+(reason?'\n'+reason:''));
 });
 const label=(title,k,type='text')=><label style={muted}>{title}{type==='textarea'?<textarea style={control} rows={3} value={form[k]} onChange={e=>change(k,e.target.value)}/>:<input style={control} value={form[k]} onChange={e=>change(k,e.target.value)}/>}</label>;
 const select=(title,k,opts)=><label style={muted}>{title}<select style={control} value={form[k]} onChange={e=>change(k,e.target.value)}><option value="">Not specified</option>{opts.map(x=><option key={x}>{x}</option>)}</select></label>;
 const multi=(title,k,opts)=><div style={{marginBottom:12}}><div style={muted}>{title}</div><div style={{display:'flex',flexWrap:'wrap',gap:6,marginTop:6}}>{opts.map(x=><button key={x} aria-pressed={form[k].includes(x)} style={{...button,background:form[k].includes(x)?p.accent:p.bg,color:form[k].includes(x)?p.bg:p.ink,boxShadow:'none'}} onClick={()=>change(k,form[k].includes(x)?form[k].filter(v=>v!==x):[...form[k],x])}>{x}</button>)}</div></div>;
 const scopedIcons=Object.fromEntries(terms.filter(r=>str(r,t.terms,'Facet')==='Occasion').map(r=>[str(r,t.terms,'Term'),str(r,t.terms,'Icon')]));
 const groups=[
  {key:'category',label:'Category',options:GARMENT_CATEGORIES.map(n=>option(n,categoryGlyph(n))),match:(r,k)=>canonicalCategory(str(r,t.gaps,'Category'))===k},
  {key:'status',label:'Status',multi:true,options:[option('Open','circle'),option('Accepted','check'),option('Rejected','close'),option('Closed','closed'),...(records.some(r=>!status(r))?[option('Unmigrated','help')]:[])],match:(r,k)=>(status(r)||'Unmigrated')===k},
  {key:'priority',label:'Priority',options:[option('High','high'),option('Medium','medium'),option('Low','low'),option('Unprioritized','help')],match:(r,k)=>(str(r,t.gaps,'Priority')||'Unprioritized')===k},
  {key:'occasion',label:'Occasion',options:Array.from(new Set([...scopedTerms,...records.flatMap(r=>(val(r,t.gaps,'Occasions')||[]).map(x=>x.name))])).map(n=>option(n,scopedIcons[n]||({Home:'🏠','Casual outing':'⚽',Event:'🎉'})[n]||'help')).concat([option('~unspecified','help','Unspecified occasion')]),match:(r,k)=>k==='~unspecified'?!(val(r,t.gaps,'Occasions')||[]).length:(val(r,t.gaps,'Occasions')||[]).some(x=>x.name===k)},
  {key:'weather',label:'Weather',options:[option('Hot','sun'),option('Cold','snow'),option('~unspecified','help','Unspecified weather')],match:(r,k)=>k==='~unspecified'?!(val(r,t.gaps,'Weather bands')||[]).length:(val(r,t.gaps,'Weather bands')||[]).some(x=>x.name===k)}
 ];
 const searched=records.filter(r=>matchesSearch(['Gap','Suggested solution','Evidence','Notes','Category','Layer','Missing piece'].map(n=>str(r,t.gaps,n)).join(' '),query));
 const visible=filtered(searched,groups,values);
 return <>
 <CompactFilters {...{dark,groups,values,query,setQuery}} rows={searched} defaults={{status:['Open','Accepted']}} onChange={v=>{setValues(v);setEditor(null);}} unit="insights" active={activeTab} add={t.gaps.hasPermissionToCreateRecords()?openNew:undefined} addLabel="Add insight"/>
 {message&&<p role="status" style={card}>{message}</p>}
 {editor&&<section style={card} role="dialog" aria-label={editor.mode==='reject'?'Reject insight':editor.mode==='new'?'Add insight':'Edit insight'}>
 <h2 style={{fontSize:18,margin:'0 0 12px'}}>{editor.mode==='reject'?'Reject insight':editor.mode==='new'?'New insight':'Edit insight'}</h2>
 {editor.mode==='reject'?<>{label('Reason (optional)','notes','textarea')}<button disabled={busy} style={button} onClick={()=>{const r=latest.current.find(x=>x.id===editor.id);if(r)decide(r,'Rejected',form.notes);}}>Reject</button></>:<>
 {label('Insight','title','textarea')}{label('Suggested solution','solution')}{select('Category','category',GARMENT_CATEGORIES)}{select('Layer','layer',choices(t.gaps,'Layer'))}{multi('Occasion','occasions',occasionOptions)}{multi('Weather','weather',choices(t.gaps,'Weather bands'))}{select('Priority','priority',priorities.slice(0,3))}{label('Notes','notes','textarea')}<button disabled={busy} style={button} onClick={save}>Save</button></>}
 <button disabled={busy} style={{...button,marginLeft:8}} onClick={()=>setEditor(null)}>Cancel</button></section>}
 {!visible.length&&<p style={{...muted,textAlign:'center',padding:25}}>No matching insights.</p>}
 {priorities.map(pr=>{const rows=visible.filter(r=>(str(r,t.gaps,'Priority')||'Unprioritized')===pr);return rows.length>0&&<section key={pr}><h2 style={{fontSize:12,textTransform:'uppercase',letterSpacing:1,color:p.muted,margin:'18px 4px 9px'}}>{pr}</h2>{rows.map(r=>{
 const st=status(r),solution=str(r,t.gaps,'Suggested solution');
 const resolvers=(val(r,t.gaps,'Resolver pieces')||[]).map(x=>ward.find(w=>w.id===x.id&&applies(w,t.ward,user.id))).filter(Boolean);
 return <article key={r.id} style={card}><h3 style={{fontSize:16,lineHeight:1.35,margin:0,fontWeight:600,overflowWrap:'anywhere'}}>{str(r,t.gaps,'Gap')}</h3>
 {solution&&<p style={{fontSize:14,lineHeight:1.4,margin:'8px 0 0',color:p.muted,overflowWrap:'anywhere'}}><strong style={{color:p.ink}}>Solution:</strong> {solution}</p>}
 {st==='Closed'&&resolvers.length>0&&<p style={{fontSize:13,color:p.accent}}>Resolved by: {resolvers.map(w=>str(w,t.ward,'Item')+(str(w,t.ward,'Acquisition status')==='Ordered'?' (Ordered)':str(w,t.ward,'Status')==='Out of style'?' (Out of style)':'')).join(', ')}</p>}
 <div style={{display:'flex',alignItems:'center',justifyContent:'flex-end',flexWrap:'wrap',gap:8,marginTop:12}}><span style={{...muted,marginRight:'auto',fontWeight:600,color:p.accent}}>{st||'Unmigrated'}</span>
 {st==='Open'&&<button type="button" title="Accept" aria-label="Accept insight" disabled={busy} style={{...actionIcon,color:p.accent}} onClick={()=>decide(r,'Accepted')}><Glyph name="check" size={22}/></button>}
 {!history(st)&&<button type="button" title="Reject" aria-label="Reject insight" disabled={busy} style={actionIcon} onClick={()=>{setForm({...fresh(),notes:''});setEditor({id:r.id,mode:'reject'});}}><Glyph name="close" size={22}/></button>}
 <button type="button" title="Edit" aria-label="Edit insight" disabled={busy} style={actionIcon} onClick={()=>openEdit(r)}><Glyph name="edit" size={22}/></button></div></article>;
 })}</section>})}
 </>;
}

