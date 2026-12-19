// @ts-nocheck
import React,{useState,useRef,useEffect} from 'react';
import {useRecords} from '@airtable/blocks/interface/ui';
import {Glyph,canonicalCategory,GARMENT_CATEGORIES} from './filters';
const h=React.createElement,Fragment=React.Fragment;
const storage='family.wardrobe.currentUser'; // slice
function val(r,t,n){const f=t.getFieldByNameIfExists(n);return f?r.getCellValue(f):null;}
function str(r,t,n){const f=t.getFieldByNameIfExists(n);return f?r.getCellValueAsString(f):'';}
function owns(r,t,id){const a=val(r,t,'Users')||[];return a.length===1&&a[0].id===id;}
function applies(r,t,id){const a=val(r,t,'Users')||[];return a.length===0||a.some(x=>x.id===id);}
function history(status){return status==='Rejected'||status==='Closed';}
function scopedKey(key,name){return JSON.stringify([[key],name]);}
const priorities=['High','Medium','Low','Unprioritized'];
const fresh=()=>({title:'',solution:'',category:'',layer:'',occasions:[],weather:[],priority:'Medium',notes:''});
function formFrom(r,t){return {title:str(r,t,'Gap'),solution:str(r,t,'Suggested solution'),category:canonicalCategory(str(r,t,'Category')),layer:str(r,t,'Layer'),occasions:(val(r,t,'Occasions')||[]).map(x=>x.name),weather:(val(r,t,'Weather bands')||[]).map(x=>x.name),priority:str(r,t,'Priority'),notes:str(r,t,'Notes')};}
function keptWardrobe(w,t,id){return applies(w,t,id)&&str(w,t,'Status')!=='Out of style'&&(!str(w,t,'Status')||str(w,t,'Status')==='Kept'||(str(w,t,'Status')==='Unconfirmed'&&str(w,t,'Acquisition status')==='Ordered'));}
export function Insights({t,user,selected,p,button,activeTab,scopedWard}){
 const all=useRecords(t.gaps),ward=scopedWard;
 const records=all.filter(r=>owns(r,t.gaps,user.id)), latest=useRef(records);latest.current=records;
 const [hist,setHist]=useState(false),[editor,setEditor]=useState(null),[form,setForm]=useState(fresh),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const status=r=>str(r,t.gaps,'Insight status');
 const card={background:p.card,borderRadius:20,padding:16,boxShadow:p.shadow,marginBottom:12};
 const control={...button,display:'block',width:'100%',fontWeight:400,margin:'6px 0 12px',boxSizing:'border-box',boxShadow:'none',background:p.bg};
 const muted={fontSize:12,color:p.muted};
 const iconBtn={...button,display:'flex',alignItems:'center',justifyContent:'center',width:44,height:44,minWidth:44,minHeight:44,padding:0,border:0,borderRadius:14};
 const change=(k,v)=>setForm(x=>({...x,[k]:v}));
 const current=()=>{if(selected.current!==user.id)throw Error('Family member changed.');};
 const owned=id=>{current();const r=latest.current.find(x=>x.id===id);if(!r||!owns(r,t.gaps,user.id))throw Error('Insight unavailable.');return r;};
 async function audit(id,title,reason){
  const d={Decision:title,Date:new Date().toISOString().slice(0,10),Kind:{name:'Note'},'Made by':{name:'Person'},'Recorded by':'Manual',Reason:reason,Users:[{id:user.id}],Insights:[{id}],'Scoped key':scopedKey(user.key,title)};
  try{current();if(!t.decisions.hasPermissionToCreateRecords([{fields:d}]))throw Error();await t.decisions.createRecordAsync(d);}catch{setMessage('Saved; audit failed.');}
 }
 async function update(id,fields,title,reason){owned(id);if(!t.gaps.hasPermissionToUpdateRecords([{id,fields}]))throw Error('No permission.');await t.gaps.updateRecordAsync(id,fields);await audit(id,title,reason);}
 async function action(task){if(busy)return;setBusy(true);setMessage('');try{await task();setEditor(null);}catch(e){setMessage(e.message||'Unable to save.');}finally{setBusy(false);}}
 const save=()=>action(async()=>{
  current();if(!form.title.trim())throw Error('Enter the insight.');
  const payload={Gap:form.title.trim(),'Suggested solution':form.solution.trim(),Category:form.category.trim(),Layer:form.layer?{name:form.layer}:null,Occasions:form.occasions.map(name=>({name})),'Weather bands':form.weather.map(name=>({name})),Priority:form.priority?{name:form.priority}:null,Notes:form.notes,'Scoped key':scopedKey(user.key,form.title.trim())};
  if(editor.mode==='new'){
   const fields={...payload,Users:[{id:user.id}],'Insight status':{name:'Open'},Source:{name:'Manual'},'Observation key':'manual:'+Date.now()+':'+Math.random().toString(36).slice(2),Evidence:'User reported: '+form.title.trim()};
   if(!t.gaps.hasPermissionToCreateRecords([{fields}]))throw Error('No permission.');
   const id=await t.gaps.createRecordAsync(fields);await audit(id,'Manual insight added',form.title);
  }else await update(editor.id,payload,'Insight edited',form.title);
 });
 const decide=(r,next,reason='')=>action(async()=>{
  const row=owned(r.id);if(history(status(row)))throw Error('Already in history.');
  const fields={'Insight status':{name:next}};
  if(reason.trim())fields.Notes=[str(row,t.gaps,'Notes'),'Rejection reason: '+reason.trim()].filter(Boolean).join('\n');
  await update(row.id,fields,'Insight '+next.toLowerCase(),str(row,t.gaps,'Gap'));
 });
 const label=(title,k,type='text')=><label style={muted}>{title}{type==='textarea'?<textarea style={control} rows={3} value={form[k]} onChange={e=>change(k,e.target.value)}/>:<input style={control} value={form[k]} onChange={e=>change(k,e.target.value)}/>}</label>;
 const select=(title,k,opts)=><label style={muted}>{title}<select style={control} value={form[k]} onChange={e=>change(k,e.target.value)}><option value="">Not specified</option>{opts.map(x=><option key={x}>{x}</option>)}</select></label>;
 const visible=records.filter(r=>hist?history(status(r)):['Open','Accepted',''].includes(status(r)));
 useEffect(()=>{
  if(!activeTab)return;
  const kept=ward.filter(w=>keptWardrobe(w,t.ward,user.id));
  records.filter(r=>['Open','Accepted'].includes(status(r))).forEach(async r=>{
   const linked=(val(r,t.gaps,'Resolver pieces')||[]).map(x=>kept.find(w=>w.id===x.id)).filter(Boolean);
   const cat=canonicalCategory(str(r,t.gaps,'Category'));
   const match=linked[0]||(cat?kept.find(w=>canonicalCategory(str(w,t.ward,'Category'))===cat):null);
   if(!match||selected.current!==user.id)return;
   try{
    const fields={'Insight status':{name:'Closed'},'Resolver pieces':[{id:match.id}],Evidence:[str(r,t.gaps,'Evidence'),'Closed: '+str(match,t.ward,'Item')].filter(Boolean).join('\n')};
    if(!t.gaps.hasPermissionToUpdateRecords([{id:r.id,fields}]))return;
    await t.gaps.updateRecordAsync(r.id,fields);await audit(r.id,'Insight closed',str(r,t.gaps,'Gap'));
   }catch{}
  });
 },[activeTab,user.id,records.length,ward.length]);
 return <>
 <div style={{display:'flex',gap:8,marginBottom:12}}>
  <button type="button" onClick={()=>setHist(false)} style={{...button,background:!hist?p.accent:p.card,color:!hist?p.bg:p.ink}}>Open</button>
  <button type="button" onClick={()=>setHist(true)} style={{...button,background:hist?p.accent:p.card,color:hist?p.bg:p.ink}}>History</button>
  {t.gaps.hasPermissionToCreateRecords()&&<button type="button" onClick={()=>{setForm(fresh());setEditor({mode:'new'});}} style={button}>Add insight</button>}
 </div>
 {message&&<p role="status" style={card}>{message}</p>}
 {editor&&<section style={card} role="dialog">
 {editor.mode==='reject'?<>{label('Reason (optional)','notes','textarea')}<button disabled={busy} style={button} onClick={()=>{const r=latest.current.find(x=>x.id===editor.id);if(r)decide(r,'Rejected',form.notes);}}>Reject</button></>:<>
 {label('Insight','title','textarea')}{label('Suggested solution','solution')}{select('Category','category',GARMENT_CATEGORIES)}{select('Priority','priority',priorities.slice(0,3))}{label('Notes','notes','textarea')}<button disabled={busy} style={button} onClick={save}>Save</button></>}
 <button disabled={busy} style={{...button,marginLeft:8}} onClick={()=>setEditor(null)}>Cancel</button></section>}
 {!visible.length&&<p style={{...muted,textAlign:'center'}}>None.</p>}
 {visible.map(r=>{
 const st=status(r),solution=str(r,t.gaps,'Suggested solution');
 const resolvers=(val(r,t.gaps,'Resolver pieces')||[]).map(x=>ward.find(w=>w.id===x.id&&applies(w,t.ward,user.id))).filter(Boolean);
 return <article key={r.id} style={card}><h3 style={{fontSize:16,lineHeight:1.35,margin:0,fontWeight:600,overflowWrap:'anywhere'}}>{str(r,t.gaps,'Gap')}</h3>
 {solution&&<p style={{fontSize:14,lineHeight:1.4,margin:'8px 0 0',color:p.muted}}>{solution}</p>}
 {str(r,t.gaps,'Evidence')&&<p style={{fontSize:13,lineHeight:1.4,margin:'8px 0 0',color:p.muted}}>{str(r,t.gaps,'Evidence')}</p>}
 {st==='Closed'&&resolvers.length>0&&<p style={{fontSize:13,color:p.accent}}>{resolvers.map(w=>str(w,t.ward,'Item')).join(', ')}</p>}
 <div style={{display:'flex',alignItems:'center',justifyContent:'flex-end',flexWrap:'wrap',gap:8,marginTop:12}}><span style={{...muted,marginRight:'auto',fontWeight:600,color:p.accent}}>{st||'Unmigrated'}</span>
 {st==='Open'&&<button type="button" title="Accept" aria-label="Accept insight" disabled={busy} style={{...iconBtn,color:p.accent}} onClick={()=>decide(r,'Accepted')}><Glyph name="check" size={22}/></button>}
 {!history(st)&&<button type="button" title="Reject" aria-label="Reject insight" disabled={busy} style={iconBtn} onClick={()=>{setForm({...fresh(),notes:''});setEditor({id:r.id,mode:'reject'});}}><Glyph name="close" size={22}/></button>}
 <button type="button" title="Edit" aria-label="Edit insight" disabled={busy} style={iconBtn} onClick={()=>{setForm(formFrom(r,t.gaps));setEditor({id:r.id,mode:'edit'});setMessage('');}}><Glyph name="edit" size={22}/></button></div></article>;
 })}
 </>;
}
