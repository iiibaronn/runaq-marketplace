import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import { HttpError, handleApi } from './marketplace.mjs';

const fail = (status,message) => { throw new HttpError(status,message); };

const root=resolve('dist');
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.jpg':'image/jpeg','.webp':'image/webp','.png':'image/png','.woff2':'font/woff2','.mp4':'video/mp4','.svg':'image/svg+xml','.webmanifest':'application/manifest+json'};
createServer(async(req,res)=>{
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');
  try {
    const path=new URL(req.url,'http://localhost').pathname;
    if (path.startsWith('/api/')) return handleApi(req,res);
    if (!['GET','HEAD'].includes(req.method)) fail(405,'طريقة الطلب غير مدعومة.');
    const name=resolve(root,'.'+decodeURIComponent(path));
    if (name!==root && !name.startsWith(root+sep)) fail(404,'غير موجود.');
    const target=name!==root && existsSync(name) && statSync(name).isFile()?name:extname(name)?null:join(root,'index.html');
    if (!target || !existsSync(target)) fail(404,'غير موجود.');
    const {size}=statSync(target);
    res.setHeader('Content-Type',types[extname(target)] ?? 'application/octet-stream');
    res.setHeader('Cache-Control',extname(target)==='.html'?'no-cache':'public, max-age=3600');
    const range=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '');
    if (range && extname(target)==='.mp4') {
      const start=Number(range[1]), end=range[2]?Math.min(Number(range[2]),size-1):size-1;
      if (start>end) {res.writeHead(416,{'Content-Range':`bytes */${size}`});res.end();return;}
      res.writeHead(206,{'Accept-Ranges':'bytes','Content-Length':end-start+1,'Content-Range':`bytes ${start}-${end}/${size}`});
      if (req.method==='HEAD') res.end(); else createReadStream(target,{start,end}).pipe(res);
      return;
    }
    res.setHeader('Content-Length',size);
    if (req.method==='HEAD') res.end(); else createReadStream(target).pipe(res);
  } catch(error) {
    if (res.headersSent) { res.destroy(); return; }
    res.writeHead(error.status ?? 500,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
    res.end(JSON.stringify({error:error.status?error.message:'حدث خلل. حاول مرة أخرى.'}));
    if (!error.status) console.error(error.message);
  }
}).listen(Number(process.env.PORT ?? 3000),'0.0.0.0',()=>console.log('RUNAQ ready'));
