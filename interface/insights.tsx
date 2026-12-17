// @ts-nocheck
import React,{useState,useRef} from 'react';
import {initializeBlock,useBase,useRecords,useColorScheme} from '@airtable/blocks/interface/ui';

const storage='family.wardrobe.currentUser';
function val(r,t,n){const f=t.getFieldByNameIfExists(n);return f?r.getCellValue(f):null;}
function str(r,t,n){const f=t.getFieldByNameIfExists(n);return f?r.getCellValueAsString(f):'';}
function owns(r,t,id){const a=val(r,t,'Users')||[];return a.length===1&&a[0].id===id;}
function applies(r,t,id){const a=val(r,t,'Users')||[];return a.length===0||a.some(x=>x.id===id);}
function choices(t,n){return (t.getFieldByNameIfExists(n)?.options?.choices||[]).map(x=>x.name);}
function history(status){return status==='Rejected'||status==='Closed';}
function scopedKey(key,name){return JSON.stringify([[key],name]);}
const priorities=['High','Medium','Low','Unprioritized'];
const fresh=()=>({title:'',category:'',layer:'',occasions:[],weather:[],priority:'Medium',notes:'',evidence:''});
function formFrom(r,t){return {title:str(r,t,'Gap'),category:str(r,t,'Category'),layer:str(r,t,'Layer'),occasions:(val(r,t,'Occasions')||[]).map(x=>x.name),weather:(val(r,t,'Weather bands')||[]).map(x=>x.name),priority:str(r,t,'Priority'),notes:str(r,t,'Notes'),evidence:str(r,t,'Evidence')};}
function App(){
 const base=useBase(),{colorScheme}=useColorScheme();
 const t={users:base.getTableByNameIfExists('Users'),gaps:base.getTableByNameIfExists('Gaps'),ward:base.getTableByNameIfExists('My Wardrobe'),decisions:base.getTableByNameIfExists('Decisions'),terms:base.getTableByNameIfExists('Terms')};
 if(Object.values(t).some(x=>!x)||!['Gap','Insight status','Source','Users','Evidence','Scoped key','Observation key','Resolver pieces'].every(n=>t.gaps.getFieldByNameIfExists(n)))return <div>Insights setup is incomplete.</div>;
 return <Picker t={t} dark={colorScheme==='dark'}/>;
}
function Picker({t,dark}){
 const users=useRecords(t.users).filter(r=>!!val(r,t.users,'Active')&&str(r,t.users,'User key'));
 const [id,setId]=useState(()=>{try{return localStorage.getItem(storage)||'';}catch{return '';}});
 const member=users.find(u=>u.id===id), selected=useRef('');
 selected.current=member?.id||'';
 const p={bg:dark?'#171719':'#F6F5F2',card:dark?'#29292D':'#FFF',ink:dark?'#F8F7F3':'#222222',muted:dark?'#B7B6B6':'#666666',accent:dark?'#A8C5A6':'#35654A',shadow:dark?'0 3px 9px #0006':'0 3px 12px #00000013'};
 const button={border:0,borderRadius:14,background:p.card,color:p.ink,boxShadow:p.shadow,padding:'10px 14px',minHeight:44,fontWeight:600,cursor:'pointer'};
 return <div style={{background:p.bg,color:p.ink,minHeight:'100vh',fontFamily:'system-ui,sans-serif'}}><main style={{maxWidth:480,margin:'auto',padding:'12px 14px 40px'}}>
 <header style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:12,position:'sticky',top:0,zIndex:5,background:p.bg,padding:'8px 0'}}>
 <h1 style={{fontSize:25,fontWeight:700,margin:0}}>Insights</h1>
 <select aria-label="Choose family member" style={{...button,borderRadius:999,maxWidth:180}} value={member?.id||''} onChange={e=>{const next=e.target.value;selected.current=next;setId(next);try{localStorage.setItem(storage,next);}catch{}}}><option value="">Choose member</option>{users.map(u=><option key={u.id} value={u.id}>{u.name}</option>)}</select></header>
 {member?<Insights key={member.id} t={t} user={{id:member.id,key:str(member,t.users,'User key')}} selected={selected} p={p} button={button}/>:<p style={{color:p.muted}}>Choose a family member to see their wardrobe insights.</p>}
 </main></div>;
}
function Insights({t,user,selected,p,button}){
 const all=useRecords(t.gaps),ward=useRecords(t.ward),terms=useRecords(t.terms);
 const records=all.filter(r=>owns(r,t.gaps,user.id)), latest=useRef(records);latest.current=records;
 const [showHistory,setHistory]=useState(false),[editor,setEditor]=useState(null),[form,setForm]=useState(fresh),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const status=r=>str(r,t.gaps,'Insight status');
 const scopedTerms=terms.filter(r=>applies(r,t.terms,user.id)&&!val(r,t.terms,'Retired')&&str(r,t.terms,'Facet')==='Occasion').map(r=>str(r,t.terms,'Term'));
 const occasionOptions=choices(t.gaps,'Occasions').filter(v=>scopedTerms.includes(v)||form.occasions.includes(v));
 const card={background:p.card,borderRadius:20,padding:16,boxShadow:p.shadow,marginBottom:12};
 const control={...button,display:'block',width:'100%',fontWeight:400,margin:'6px 0 12px',boxSizing:'border-box',boxShadow:'none',background:p.bg};
 const muted={fontSize:12,color:p.muted};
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
  current();if(!form.title.trim())throw Error('Enter a title.');
  const payload={Gap:form.title.trim(),Category:form.category.trim(),Layer:form.layer?{name:form.layer}:null,Occasions:form.occasions.map(name=>({name})),'Weather bands':form.weather.map(name=>({name})),Priority:form.priority?{name:form.priority}:null,Notes:form.notes,'Scoped key':scopedKey(user.key,form.title.trim())};
  if(editor.mode==='new'){
   const fields={...payload,Users:[{id:user.id}],'Insight status':{name:'Open'},Source:{name:'Manual'},'Observation key':'manual:'+Date.now()+':'+Math.random().toString(36).slice(2),Evidence:form.evidence?'User reported: '+form.evidence:''};
   if(!t.gaps.hasPermissionToCreateRecords([{fields}]))throw Error('No permission to add an insight.');
   const id=await t.gaps.createRecordAsync(fields);await audit(id,'Manual insight added',form.title+'\n'+form.notes);
  }else await update(editor.id,payload,'Insight edited',form.title+'\n'+form.notes);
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
 const visible=records.filter(r=>history(status(r))===showHistory);
 return <>
 <div style={{display:'flex',gap:8,margin:'8px 0 16px'}}>
 <button aria-pressed={!showHistory} style={{...button,flex:1,background:!showHistory?p.accent:p.card,color:!showHistory?p.bg:p.ink}} onClick={()=>{setHistory(false);setEditor(null);}}>Active ({records.filter(r=>!history(status(r))).length})</button>
 <button aria-pressed={showHistory} style={{...button,flex:1,background:showHistory?p.accent:p.card,color:showHistory?p.bg:p.ink}} onClick={()=>{setHistory(true);setEditor(null);}}>History ({records.filter(r=>history(status(r))).length})</button>
 <button aria-label="Add insight" style={{...button,fontSize:20}} onClick={openNew}>+</button></div>
 {message&&<p role="status" style={card}>{message}</p>}
 {editor&&<section style={card} role="dialog" aria-label={editor.mode==='reject'?'Reject insight':editor.mode==='new'?'Add insight':'Edit insight'}>
 <h2 style={{fontSize:18,margin:'0 0 12px'}}>{editor.mode==='reject'?'Reject insight':editor.mode==='new'?'New insight':'Edit insight'}</h2>
 {editor.mode==='reject'?<>{label('Reason (optional)','notes','textarea')}<button disabled={busy} style={button} onClick={()=>{const r=latest.current.find(x=>x.id===editor.id);if(r)decide(r,'Rejected',form.notes);}}>Reject</button></>:<>
 {label('Title','title')}{label('Category','category')}{select('Layer','layer',choices(t.gaps,'Layer'))}{multi('Occasion','occasions',occasionOptions)}{multi('Weather','weather',choices(t.gaps,'Weather bands'))}{select('Priority','priority',priorities.slice(0,3))}{label('Notes','notes','textarea')}{editor.mode==='new'&&label('Evidence (optional)','evidence','textarea')}<button disabled={busy} style={button} onClick={save}>Save</button></>}
 <button disabled={busy} style={{...button,marginLeft:8}} onClick={()=>setEditor(null)}>Cancel</button></section>}
 {!visible.length&&<p style={{...muted,textAlign:'center',padding:25}}>{showHistory?'No past insights.':'No active insights.'}</p>}
 {priorities.map(pr=>{const rows=visible.filter(r=>(str(r,t.gaps,'Priority')||'Unprioritized')===pr);return rows.length>0&&<section key={pr}><h2 style={{fontSize:12,textTransform:'uppercase',letterSpacing:1,color:p.muted,margin:'18px 4px 9px'}}>{pr}</h2>{rows.map(r=>{
 const st=status(r),e=str(r,t.gaps,'Evidence'),legacy=str(r,t.gaps,'Missing piece'),notes=str(r,t.gaps,'Notes'),scope=['Category','Layer','Occasions','Weather bands'].map(n=>str(r,t.gaps,n)).filter(Boolean).join(' · ');
 const resolvers=(val(r,t.gaps,'Resolver pieces')||[]).map(x=>ward.find(w=>w.id===x.id&&applies(w,t.ward,user.id))).filter(Boolean);
 return <article key={r.id} style={card}><div style={{display:'flex',justifyContent:'space-between',gap:8,alignItems:'start'}}><h3 style={{fontSize:17,margin:0}}>{str(r,t.gaps,'Gap')}</h3><span style={{...muted,whiteSpace:'nowrap',fontWeight:600,color:p.accent}}>{st||'Unmigrated'}</span></div>
 <p style={{...muted,margin:'5px 0'}}>{[str(r,t.gaps,'Source')||'Legacy',scope].filter(Boolean).join(' · ')}</p>
 <p style={{whiteSpace:'pre-wrap',fontSize:14,lineHeight:1.5}}>{e||'Verified evidence has not been recorded yet.'}</p>
 {!e&&legacy&&<p style={muted}>Legacy context: {legacy}</p>}{notes&&<p style={{fontSize:14,whiteSpace:'pre-wrap'}}><strong>Notes:</strong> {notes}</p>}
 {st==='Closed'&&<p style={{fontSize:13,color:p.accent}}>{resolvers.length?'Resolved by: '+resolvers.map(w=>str(w,t.ward,'Item')+(str(w,t.ward,'Acquisition status')==='Ordered'?' (Ordered)':'')).join(', '):'No resolver recorded.'}</p>}
 <div style={{display:'flex',flexWrap:'wrap',gap:8,marginTop:10}}>
 {st==='Open'&&<button disabled={busy} style={{...button,color:p.accent}} onClick={()=>decide(r,'Accepted')}>Accept</button>}
 {!history(st)&&<button disabled={busy} style={button} onClick={()=>{setForm({...fresh(),notes:''});setEditor({id:r.id,mode:'reject'});}}>Reject</button>}
 <button disabled={busy} style={button} onClick={()=>openEdit(r)}>Edit</button></div></article>;
 })}</section>})}
 </>;
}
initializeBlock({interface:()=> <App/>});
