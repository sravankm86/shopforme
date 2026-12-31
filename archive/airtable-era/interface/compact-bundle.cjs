// Factor repeated property names and string literals in esbuild's output.
// Values are unchanged; this avoids Airtable's per-request source-size limit.
// Uses Acorn available in Node 24 with --expose-internals, or installed acorn.
const fs=require('node:fs');
const acorn=(()=>{try{return require('acorn')}catch{return require('internal/deps/acorn/acorn/dist/acorn')}})();
const walk=(()=>{try{return require('acorn-walk')}catch{return require('internal/deps/acorn/acorn-walk/dist/walk')}})();
const src=fs.readFileSync(process.argv[2],'utf8'),ast=acorn.parse(src,{ecmaVersion:'latest',sourceType:'module'});
const used=new Set(),groups=new Map();
function add(value,start,end,format){
 if(value==='__proto__'||value.length<2)return;
 let items=groups.get(value);if(!items)groups.set(value,items=[]);
 items.push({start,end,format});
}
walk.fullAncestor(ast,(node,_,anc)=>{
 const parent=anc[anc.length-2];
 if(node.type==='Identifier')used.add(node.name);
 if(node.type==='Property'&&!node.computed&&!node.shorthand&&node.kind==='init'&&!node.method){
  const key=node.key;if(key.type==='Identifier'||(key.type==='Literal'&&typeof key.value==='string'))add(key.name??key.value,key.start,key.end,n=>'['+n+']');
 }
 if(node.type==='MemberExpression'&&!node.computed&&node.property.type==='Identifier'){
  const start=node.object.end,end=node.property.end,sep=src.slice(start,node.property.start);
  if(sep==='.'||sep==='?.')add(node.property.name,start,end,n=>(sep==='?.'?'?.':'')+'['+n+']');
 }
 if(node.type==='Literal'&&typeof node.value==='string'&&parent&&
  !['ImportDeclaration','ExportNamedDeclaration','ExportAllDeclaration','ImportExpression'].includes(parent.type)&&
  !(parent.type==='ExpressionStatement'&&parent.directive)&&
  !(parent.type==='Property'&&parent.key===node&&!parent.computed)&&
  !(parent.type==='MethodDefinition'&&parent.key===node&&!parent.computed))add(node.value,node.start,node.end,n=>(/[\w$]/.test(src[node.start-1]||'')?' ':'')+n+(/[\w$]/.test(src[node.end]||'')?' ':''));
});
const names=[];
for(const a of 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$')for(const b of 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$0123456789')if(!used.has(a+b)&&!['do','if','in'].includes(a+b))names.push(a+b);
const cost=x=>Buffer.byteLength(JSON.stringify(x))-2;
const candidates=[...groups.entries()].map(([v,all])=>{const items=all.filter(x=>cost(src.slice(x.start,x.end))>cost(x.format('zz')));return {v,items,savings:items.reduce((n,x)=>n+cost(src.slice(x.start,x.end))-cost(x.format('zz')),0)-cost(JSON.stringify(v))-4};}).filter(x=>x.savings>1).sort((a,b)=>b.savings-a.savings);
const edits=[],decl=[];
for(const {v,items} of candidates){const name=names.shift();if(!name)break;decl.push(name+'='+JSON.stringify(v));for(const x of items)edits.push({...x,replacement:x.format(name)});}
edits.sort((a,b)=>b.start-a.start);
let out=src,last=src.length;
for(const e of edits){if(e.end>last)throw Error('Overlapping bundle edits');out=out.slice(0,e.start)+e.replacement+out.slice(e.end);last=e.start;}
out='const '+decl.join(',')+';\n'+out;
acorn.parse(out,{ecmaVersion:'latest',sourceType:'module'});
fs.writeFileSync(process.argv[3],out);
console.log('Source compaction: '+Buffer.byteLength(src)+' → '+Buffer.byteLength(out)+' bytes');
