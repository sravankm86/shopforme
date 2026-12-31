const assert=require('assert/strict'),fs=require('fs'),vm=require('vm');
const s=fs.readFileSync(__dirname+'/insights.tsx','utf8');
const defs=s.slice(s.indexOf('const storage'),s.indexOf('export function Insights'));
const {owns,applies,history,scopedKey}=vm.runInNewContext(defs+';({owns,applies,history,scopedKey})');
const t={getFieldByNameIfExists:n=>n};
const record=ids=>({getCellValue:()=>ids.map(id=>({id}))});
assert(owns(record(['a']),t,'a'));assert(!owns(record(['a','b']),t,'a'));assert(!owns(record([]),t,'a'));assert(!owns(record(['b']),t,'a'));
assert(applies(record(['a','b']),t,'a'));assert(applies(record([]),t,'a'));assert(!applies(record(['b']),t,'a'));
assert(history('Closed'));assert(history('Rejected'));assert(!history('Open'));assert(!history('Accepted'));
assert.equal(scopedKey('a','Some, title'),'[["a"],"Some, title"]');
console.log('Insights owner, resolver applicability, lifecycle and scope key tests passed.');

const filters=fs.readFileSync(__dirname+'/filters.tsx','utf8');
const cat=filters.slice(filters.indexOf('export const GARMENT_CATEGORIES'),filters.indexOf('export function categoryGlyph')).replaceAll('export ','');
const {fresh,formFrom}=vm.runInNewContext(cat+defs+';({fresh,formFrom})');
assert.equal(fresh().solution,'');
const populated={getCellValue:()=>[],getCellValueAsString:n=>n==='Suggested solution'?'Example next step':''};
assert.equal(formFrom(populated,t).solution,'Example next step');
assert(s.includes("'Suggested solution':form.solution.trim()"));
const card=s.slice(s.indexOf('return <article key={r.id}'));
assert(card.includes('{solution}'));
assert(s.includes("'Evidence'"));
assert(card.includes("'Evidence'"));assert(!card.includes("Legacy context")&&!card.includes("notes}"));
for(const [label,glyph] of [['Accept','check'],['Reject','close'],['Edit','edit']]){
 assert(card.includes('aria-label="'+label+' insight"'));assert(card.includes('<Glyph name="'+glyph+'"'));
}
const shell=fs.readFileSync(__dirname+'/source.tsx','utf8');
assert(shell.includes('avatar(member,24)'));assert(shell.includes("width:'100%',textAlign:'center',fontSize:10,lineHeight:'12px'"));
assert(shell.includes("tabBtn('insights','Insights'"));assert(shell.includes("['outfits','Outfits'],['wardrobe','Wardrobe'],['shop','Shopping']"));
assert(!shell.includes("['insights','Insights']"));
console.log('Concise solution, icon-only actions, evidence, Shopping Insights tab and consistent navigation alignment tests passed.');
