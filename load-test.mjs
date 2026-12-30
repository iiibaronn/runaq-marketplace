// Loopback only. Synthetic stores, no production credentials or WhatsApp traffic.
import http from 'node:http';
import {performance} from 'node:perf_hooks';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
for(const k of ['DATABASE_URL','TURSO_DATABASE_URL','VERCEL']) delete process.env[k];
const dir=mkdtempSync(tmpdir()+'/runaq-load-');
process.env.RUNAQ_DB=dir+'/data.db';
const {openDatabase,initialize}=await import('./database.mjs');
const {handleApi}=await import('./marketplace.mjs');
const db=openDatabase();
await initialize(db);
const seed=[];
for(let i=1;i<=50;i++){
 seed.push(["INSERT INTO accounts VALUES(?,'seller',?,'demo','unused')",i,'test-'+i],
 ["INSERT INTO stores(slug,owner,name,accent,story,logo,delivery) VALUES(?,?,?,'','','','{}')",'shop-'+i,i,'متجر '+i]);
}
const image='data:image/webp;base64,'+'A'.repeat(40000);
for(let i=1;i<=1000;i++) seed.push(["INSERT INTO products(id,store,name,category,price,image,sizes,colors,description,hidden,published) VALUES(?,?,?,'home',120000,?,'[]','[]','',0,1)",i,'shop-'+(1+i%50),'حقيبة رقم '+i,image]);
await db.batch(seed);
db.close();
const server=http.createServer((req,res)=>handleApi(req,res));
await new Promise(done=>server.listen({host:'127.0.0.1',port:0,backlog:4096},done));
const port=server.address().port;
async function wave(n,paths){
 const start=performance.now();
 const results=await Promise.all(Array.from({length:n},(_,i)=>new Promise(resolve=>{
   const path=paths[i%paths.length];
   const req=http.get({host:'127.0.0.1',port,path:'/api/'+path,agent:false},res=>{
     let bytes=0;
     res.on('data',chunk=>bytes+=chunk.length);
     res.on('end',()=>resolve({ms:performance.now()-start,bytes,ok:res.statusCode===200&&bytes>0}));
   });
   req.setTimeout(15000,()=>req.destroy());
   req.on('error',()=>resolve({ms:performance.now()-start,ok:false,bytes:0}));
 })));
 const sorted=results.map(r=>r.ms).sort((a,b)=>a-b);
 console.log({n,paths,failures:results.filter(x=>!x.ok).length,p95:Math.round(sorted[Math.ceil(.95*n)-1]),max:Math.round(sorted.at(-1)),bytes:results.reduce((s,r)=>s+r.bytes,0)});
 assert.ok(results.every(r=>r.ok));
}
try{
 await wave(2000,['browse?view=home','browse?q=حقيبه'.replace('حقيبه',encodeURIComponent('حقيبه')),'session','browse?page=3']);
 await wave(2000,['browse?view=home','photo?id=1','merchant/shop-2?product=1','browse?q=120']);
}finally{server.close();rmSync(dir,{recursive:true,force:true});}
