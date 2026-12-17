const cp=require('node:child_process'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'wardrobe-compact-')),src=path.join(tmp,'source.mjs'),dst=path.join(tmp,'compacted.mjs');
try{
 const input='const obj={background:"warm brown",fontSize:12,veryLongPropertyName:"warm brown"};\n'+Array.from({length:80},()=> 'if("veryLongPropertyName"in obj && obj.veryLongPropertyName==="warm brown"){obj.background="warm brown";obj.fontSize=12;}').join('\n')+'\nconsole.log(JSON.stringify(obj),obj?.veryLongPropertyName);';
 fs.writeFileSync(src,input);
 cp.execFileSync(process.execPath,['--expose-internals',path.join(__dirname,'compact-bundle.cjs'),src,dst]);
 assert.equal(cp.execFileSync(process.execPath,[src],{encoding:'utf8'}).toString(),cp.execFileSync(process.execPath,[dst],{encoding:'utf8'}).toString());
 assert(fs.statSync(dst).size<fs.statSync(src).size);
 console.log('Bundle compaction preserves repeated string values, computed keys, optional chaining and in expressions.');
}finally{fs.rmSync(tmp,{recursive:true,force:true});}
