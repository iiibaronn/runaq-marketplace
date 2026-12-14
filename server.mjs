import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { createHash, createHmac, randomBytes, randomInt, scryptSync, timingSafeEqual } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { categories, cities, statuses, demoStores, demoProducts } from './catalog.mjs';

const file = resolve(process.env.RUNAQ_DB || 'data/runaq.sqlite');
mkdirSync(dirname(file), { recursive:true });
const db = new DatabaseSync(file);
db.exec(`
  PRAGMA journal_mode=WAL;
  PRAGMA foreign_keys=ON;
  CREATE TABLE IF NOT EXISTS accounts(id INTEGER PRIMARY KEY, role TEXT NOT NULL, phone TEXT NOT NULL, display TEXT NOT NULL, password TEXT NOT NULL, UNIQUE(role,phone));
  CREATE TABLE IF NOT EXISTS sessions(key TEXT PRIMARY KEY, account INTEGER NOT NULL REFERENCES accounts(id), expires INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS stores(slug TEXT PRIMARY KEY, owner INTEGER UNIQUE REFERENCES accounts(id), name TEXT NOT NULL, accent TEXT NOT NULL, story TEXT NOT NULL, logo TEXT NOT NULL, delivery TEXT NOT NULL, featured INTEGER NOT NULL DEFAULT 0);
  CREATE TABLE IF NOT EXISTS products(id INTEGER PRIMARY KEY, store TEXT NOT NULL REFERENCES stores(slug), name TEXT NOT NULL, category TEXT NOT NULL, price INTEGER NOT NULL, image TEXT NOT NULL, sizes TEXT NOT NULL, colors TEXT NOT NULL, description TEXT NOT NULL, hidden INTEGER NOT NULL, published INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, store TEXT NOT NULL REFERENCES stores(slug), product INTEGER NOT NULL REFERENCES products(id), buyer INTEGER REFERENCES accounts(id), item TEXT NOT NULL, name TEXT NOT NULL, city TEXT NOT NULL, size TEXT NOT NULL, color TEXT NOT NULL, price INTEGER NOT NULL, delivery INTEGER NOT NULL, status INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS follows(buyer INTEGER REFERENCES accounts(id), merchant TEXT REFERENCES stores(slug), PRIMARY KEY(buyer,merchant));
  CREATE TABLE IF NOT EXISTS resets(account INTEGER PRIMARY KEY REFERENCES accounts(id), digest TEXT NOT NULL, expires INTEGER NOT NULL, attempts INTEGER NOT NULL, last INTEGER NOT NULL);
`);
const run = (sql,...args) => db.prepare(sql).run(...args);
const one = (sql,...args) => db.prepare(sql).get(...args);
const all = (sql,...args) => db.prepare(sql).all(...args);
if (!all('PRAGMA table_info(stores)').some(column=>column.name==='theme')) db.exec("ALTER TABLE stores ADD COLUMN theme TEXT NOT NULL DEFAULT 'natural'");
if (!all('PRAGMA table_info(orders)').some(column=>column.name==='checkout')) db.exec('ALTER TABLE orders ADD COLUMN checkout TEXT');
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS unique_checkout ON orders(checkout)');
if (!one('SELECT slug FROM stores LIMIT 1')) {
  db.exec('BEGIN');
  for (const store of demoStores) run('INSERT INTO stores(slug,owner,name,accent,story,logo,delivery,featured) VALUES(?,NULL,?,?,?,?,?,?)',store.slug,store.name,store.accent,store.story,'',JSON.stringify(Object.fromEntries(cities.map((city,i)=>[city,i ? 20000 : 10000]))),store.featured);
  for (const [name,img,category,price,store] of demoProducts) run('INSERT INTO products VALUES(NULL,?,?,?,?,?,?,?,?,0,1)',store,name,category,price*1000,'/media/'+img+'.jpg',category==='fashion'?'["S","M","L"]':'[]','[]','');
  db.exec('COMMIT');
}

class HttpError extends Error { constructor(status,message) { super(message); this.status=status; } }
const fail = (status,message) => { throw new HttpError(status,message); };
const clean = (value, limit=100) => String(value ?? '').trim().slice(0,limit);
const digits = value => String(value ?? '').replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)%16)).replace(/[^0-9]/g,'');
function phoneNumber(value) {
  const n = digits(value).replace(/^00218|^218|^0/, '');
  if (!/^9\d{8}$/.test(n)) fail(400,'أدخل رقم هاتف ليبي صحيحًا.');
  return '218'+n;
}
const sha = value => createHash('sha256').update(value).digest('hex');
const hashPassword = (password,salt=randomBytes(16).toString('hex')) => salt+':'+scryptSync(password,salt,64).toString('hex');
const equal = (a,b) => a.length===b.length && timingSafeEqual(Buffer.from(a),Buffer.from(b));
const dummyHash = hashPassword('runaq-invalid-account');
function passwordValue(value) {
  if (typeof value!=='string' || value.length<8 || value.length>128) fail(400,'اكتب كلمة مرور من 8 إلى 128 خانة.');
  return value;
}
const roleValue = value => value==='seller' || value==='buyer' ? value : fail(400,'نوع الحساب غير صالح.');
const publicAccount = a => a ? {role:a.role, display:a.display, slug:one('SELECT slug FROM stores WHERE owner=?',a.id)?.slug} : null;
function accountFrom(req) {
  const key = /(?:^|; *)runaq=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie ?? '')?.[1];
  return key && one('SELECT a.* FROM accounts a JOIN sessions s ON s.account=a.id WHERE s.key=? AND s.expires>?',sha(key),Date.now());
}
function requireRole(account,role) {
  if (account?.role!==role) fail(401,'سجّل الدخول للمتابعة.');
  return account;
}
function startSession(res,account) {
  const token = randomBytes(32).toString('hex');
  const age = 60*60*24*14;
  run('DELETE FROM sessions WHERE expires<=?',Date.now());
  run('INSERT INTO sessions VALUES(?,?,?)',sha(token),account.id,Date.now()+age*1000);
  res.setHeader('Set-Cookie',`runaq=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${process.env.RUNAQ_SECURE_COOKIE==='1'?'; Secure':''}`);
}
const sellerStore = a => one('SELECT * FROM stores WHERE owner=?',requireRole(a,'seller').id);
function storeView(store) {
  const owner = store.owner ? one('SELECT display FROM accounts WHERE id=?',store.owner) : demoStores.find(s=>s.slug===store.slug);
  const {slug,name,accent,story,logo,featured,delivery,theme} = store;
  return {slug,name,accent,story,logo,featured,theme,delivery:JSON.parse(delivery),display:owner?.display ?? name};
}
const productView = p => ({...p,sizes:JSON.parse(p.sizes),colors:JSON.parse(p.colors)});
const storeProducts = (slug,admin=false) => all('SELECT * FROM products WHERE store=?'+(admin?'':' AND hidden=0')+' ORDER BY id DESC',slug).map(productView);
const listOrders = (column,key) => all(`SELECT * FROM orders WHERE ${column}=? ORDER BY created DESC`,key);
const has = (obj,key) => Object.hasOwn(obj,key);
function photo(value) {
  if (!value) return '';
  if (/^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(value) && value.length<=280000) return value;
  if (/^\/media\/[a-z]+\.jpg$/.test(value)) return value;
  try { const url=new URL(value); if (url.protocol==='https:' && !url.username && !url.password && value.length<=600) return url.href; } catch {}
  fail(400,'الصورة غير صالحة. استخدم صورة صغيرة أو رابط HTTPS.');
}
function money(value, max=100000) {
  const n = Number(value);
  if (value==='' || value==null || !Number.isFinite(n) || n<0 || n>max) fail(400,'تحقق من قيمة السعر.');
  return Math.round(n*1000);
}
const variants = value => [...new Set(clean(value,180).split(/[,،]/).map(s=>s.trim()).filter(Boolean))].slice(0,12);
async function body(req) {
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] ?? '')) fail(415,'صيغة الطلب غير مدعومة.');
  let length = 0;
  const chunks = [];
  for await (const chunk of req) {
    length+=chunk.length;
    if (length>350000) fail(413,'الملف كبير جدًا.');
    chunks.push(chunk);
  }
  try {
    const data=JSON.parse(Buffer.concat(chunks));
    if (!data || typeof data!=='object' || Array.isArray(data)) throw new Error();
    return data;
  } catch { fail(400,'البيانات غير صالحة.'); }
}

const limits = new Map();
function limit(key,count,ms) {
  const now=Date.now();
  if (limits.size>4000) for (const [old,v] of limits) if (v.until<=now) limits.delete(old);
  const state=limits.get(key);
  if (state?.until>now) {
    if (state.count>=count) fail(429,'محاولات كثيرة. حاول مرة أخرى لاحقًا.');
    state.count++;
  } else {
    if (limits.size>=5000) fail(429,'حاول مرة أخرى لاحقًا.');
    limits.set(key,{count:1,until:now+ms});
  }
}
const meta = {
  token:process.env.WHATSAPP_ACCESS_TOKEN,
  sender:process.env.WHATSAPP_PHONE_NUMBER_ID,
  template:process.env.WHATSAPP_AUTH_TEMPLATE,
  language:process.env.WHATSAPP_TEMPLATE_LANGUAGE || 'ar',
  secret:process.env.RUNAQ_RESET_SECRET,
};
const digest = (id,code) => createHmac('sha256',meta.secret).update(id+':'+code).digest('hex');
const resetAvailable = meta.token && /^\d+$/.test(meta.sender ?? '') && meta.template && meta.secret?.length>=32;
async function sendReset(phone,code) {
  try {
    const response=await fetch(`https://graph.facebook.com/v23.0/${meta.sender}/messages`,{
      method:'POST', headers:{Authorization:'Bearer '+meta.token,'Content-Type':'application/json'},
      body:JSON.stringify({messaging_product:'whatsapp',to:phone,type:'template',template:{
        name:meta.template, language:{code:meta.language}, components:[
          {type:'body',parameters:[{type:'text',text:code}]},
          {type:'button',sub_type:'url',index:'0',parameters:[{type:'text',text:code}]},
        ],
      }}), signal:AbortSignal.timeout(8000),
    });
    await response.body?.cancel();
    return response.ok;
  } catch { return false; }
}
function reset(data,action,ip) {
  if (!resetAvailable) fail(503,'إرسال رموز واتساب غير متاح حاليًا.');
  const role=roleValue(data.role);
  const phone=phoneNumber(data.phone);
  limit('reset-ip:'+action+':'+ip,action==='request'?18:45,600000);
  limit('reset-phone:'+action+':'+role+':'+phone,action==='request'?5:12,3600000);
  const a=one('SELECT id FROM accounts WHERE role=? AND phone=?',role,phone);
  const old=a && one('SELECT * FROM resets WHERE account=?',a.id);
  if (action==='request') {
    const now=Date.now();
    if (a && (!old || now-old.last>=60000)) {
      const code=String(randomInt(0,1000000)).padStart(6,'0');
      const key=digest(a.id,code);
      run('INSERT OR REPLACE INTO resets VALUES(?,?,?,0,?)',a.id,key,now+600000,now);
      void sendReset(phone,code).then(sent=>{
        if (!sent) run('UPDATE resets SET expires=0 WHERE account=? AND digest=?',a.id,key);
      });
    }
    return {accepted:true};
  }
  if (action!=='complete') fail(404,'غير موجود.');
  const password=passwordValue(data.password);
  const code=digits(data.code);
  if (!/^\d{6}$/.test(code) || !old || old.expires<=Date.now() || old.attempts>=5) fail(400,'الرمز غير صالح أو انتهت صلاحيته.');
  run('UPDATE resets SET attempts=attempts+1 WHERE account=?',a.id);
  if (!equal(digest(a.id,code),old.digest)) fail(400,'الرمز غير صالح أو انتهت صلاحيته.');
  const nextHash=hashPassword(password);
  db.exec('BEGIN');
  try {
    run('UPDATE accounts SET password=? WHERE id=?',nextHash,a.id);
    run('DELETE FROM resets WHERE account=?',a.id);
    run('DELETE FROM sessions WHERE account=?',a.id);
    db.exec('COMMIT');
  } catch(error) { db.exec('ROLLBACK'); throw error; }
  return {ok:true};
}

async function api(req,res,path) {
  const account=accountFrom(req);
  const ip=req.socket.remoteAddress ?? '';
  if (req.method==='GET') {
    if (path==='/api/session') return {account:publicAccount(account)};
    if (path==='/api/catalog') {
      const shops=all('SELECT * FROM stores WHERE slug IN(SELECT store FROM products WHERE hidden=0 AND published=1)').map(storeView);
      const products=all(`SELECT p.* FROM products p JOIN stores s ON p.store=s.slug WHERE p.published=1 AND p.hidden=0
        ORDER BY s.featured DESC,(SELECT COUNT(*) FROM orders o WHERE o.product=p.id AND o.status IN (1,2,3)) DESC,p.id DESC`).map(productView);
      return {shops,products};
    }
    const member=/^\/api\/merchant\/([a-z0-9-]+)$/.exec(path);
    if (member) {
      const store=one('SELECT * FROM stores WHERE slug=?',member[1]);
      if (!store) fail(404,'حساب التاجر غير موجود.');
      return {store:storeView(store),products:storeProducts(store.slug),following:account?.role==='buyer' && Boolean(one('SELECT 1 FROM follows WHERE buyer=? AND merchant=?',account.id,store.slug))};
    }
    if (path==='/api/buyer') {
      const buyer=requireRole(account,'buyer');
      return {orders:listOrders('buyer',buyer.id),follows:all('SELECT s.* FROM stores s JOIN follows f ON f.merchant=s.slug WHERE f.buyer=?',buyer.id).map(storeView)};
    }
    if (path==='/api/seller') {
      const store=sellerStore(account);
      return {store:storeView(store),products:storeProducts(store.slug,true),orders:listOrders('store',store.slug)};
    }
    fail(404,'الصفحة غير موجودة.');
  }
  if (req.method!=='POST') fail(405,'طريقة الطلب غير مدعومة.');
  const data=await body(req);
  if (path==='/api/signup' || path==='/api/login') {
    limit('auth:'+ip,40,600000);
    const role=roleValue(data.role);
    const phone=phoneNumber(data.phone);
    const password=passwordValue(data.password);
    let user=one('SELECT * FROM accounts WHERE role=? AND phone=?',role,phone);
    if (path==='/api/signup') {
      const display=clean(data.display,65);
      const shop=clean(data.shop,65);
      if (!display || (role==='seller' && !shop)) fail(400,'أكمل الاسم وبيانات الحساب المطلوبة.');
      if (user) fail(409,'يوجد حساب بهذا الرقم. جرّب تسجيل الدخول.');
      const encoded=hashPassword(password);
      db.exec('BEGIN');
      try {
        const id=Number(run('INSERT INTO accounts VALUES(NULL,?,?,?,?)',role,phone,display,encoded).lastInsertRowid);
        if (role==='seller') run('INSERT INTO stores(slug,owner,name,accent,story,logo,delivery,featured) VALUES(?,?,?,?,?,?,?,0)','shop-'+randomBytes(5).toString('hex'),id,shop,'#295947','','','{}');
        db.exec('COMMIT');
        user=one('SELECT * FROM accounts WHERE id=?',id);
      } catch(error) { db.exec('ROLLBACK'); throw error; }
    } else {
      const expected=user?.password ?? dummyHash;
      if (!equal(hashPassword(password,expected.split(':')[0]),expected) || !user) fail(401,'رقم الهاتف أو كلمة المرور غير صحيحين.');
    }
    startSession(res,user);
    return {account:publicAccount(user)};
  }
  if (path==='/api/logout') {
    const key=/(?:^|; *)runaq=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie ?? '')?.[1];
    if (key) run('DELETE FROM sessions WHERE key=?',sha(key));
    res.setHeader('Set-Cookie','runaq=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
    return {ok:true};
  }
  if (path==='/api/reset/request' || path==='/api/reset/complete') return reset(data,path.split('/').at(-1),ip);
  if (path==='/api/follow') {
    const buyer=requireRole(account,'buyer');
    const slug=clean(data.slug);
    if (!one('SELECT slug FROM stores WHERE slug=?',slug)) fail(404,'حساب التاجر غير موجود.');
    if (data.follow) run('INSERT OR IGNORE INTO follows VALUES(?,?)',buyer.id,slug);
    else run('DELETE FROM follows WHERE buyer=? AND merchant=?',buyer.id,slug);
    return {following:Boolean(data.follow)};
  }
  if (path==='/api/order') {
    limit('order:'+ip,30,600000);
    const productId=Number(data.product);
    if (!Number.isSafeInteger(productId) || productId<1 || !/^[a-f0-9-]{36}$/i.test(data.checkout ?? '')) fail(400,'معرّف الطلب غير صالح.');
    const p=one('SELECT * FROM products WHERE id=? AND hidden=0',productId);
    if (!p) fail(404,'المنتج غير متاح.');
    const store=one('SELECT * FROM stores WHERE slug=?',p.store);
    const owner=store.owner && one('SELECT phone FROM accounts WHERE id=?',store.owner);
    const shipping=JSON.parse(store.delivery);
    const name=clean(data.name,65);
    const city=clean(data.city,45);
    const size=clean(data.size,50);
    const color=clean(data.color,50);
    const v=productView(p);
    if (!name || !has(shipping,city) || (v.sizes.length && !v.sizes.includes(size)) || (v.colors.length && !v.colors.includes(color))) fail(400,'أكمل الاسم والمدينة وخيارات المنتج.');
    if (!owner) fail(409,'هذا المنتج للعرض التجريبي.');
    const buyer=account?.role==='buyer'?account.id:null;
    const checkout=sha(JSON.stringify([data.checkout,buyer,p.id,name,city,size,color]));
    const old=one('SELECT id,price,delivery FROM orders WHERE checkout=?',checkout);
    const id=old?.id ?? randomBytes(6).toString('hex').toUpperCase();
    const price=old?.price ?? p.price;
    const delivery=old?.delivery ?? shipping[city];
    if (!old) run('INSERT INTO orders(id,store,product,buyer,item,name,city,size,color,price,delivery,status,created,checkout) VALUES(?,?,?,?,?,?,?,?,?,?,?,0,?,?)',id,p.store,p.id,buyer,p.name,name,city,size,color,price,delivery,Date.now(),checkout);
    const message=[`مرحبًا، أريد تأكيد الطلب #${id}`,p.name,size&&'المقاس '+size,color&&'اللون '+color,'الاسم '+name,'المدينة '+city,`سعر المنتج ${price/1000} د.ل`,`التوصيل ${delivery/1000} د.ل`,`الإجمالي ${(price+delivery)/1000} د.ل`].filter(Boolean).join('\n');
    return {id,url:'https://wa.me/'+owner.phone+'?text='+encodeURIComponent(message)};
  }
  if (path==='/api/seller/store') {
    const store=sellerStore(account);
    const name=clean(data.name,65);
    if (!name || !/^#[0-9a-f]{6}$/i.test(data.accent)) fail(400,'تحقق من اسم المتجر واللون.');
    const theme=['natural','editorial','minimal'].includes(data.theme)?data.theme:store.theme;
    const shipping={};
    for (const city of cities) if (data.delivery?.[city]!=='' && data.delivery?.[city]!=null) shipping[city]=money(data.delivery[city],10000);
    run('UPDATE stores SET name=?,accent=?,story=?,logo=?,delivery=?,theme=? WHERE slug=?',name,data.accent,clean(data.story,500),photo(data.logo),JSON.stringify(shipping),theme,store.slug);
    return {ok:true};
  }
  if (path==='/api/seller/product') {
    const store=sellerStore(account);
    const name=clean(data.name,90);
    if (!name || !has(categories,data.category)) fail(400,'أكمل اسم المنتج والصنف.');
    const values=[name,data.category,money(data.price),photo(data.image),JSON.stringify(variants(data.sizes)),JSON.stringify(variants(data.colors)),clean(data.description,650),Number(Boolean(data.hidden)),Number(Boolean(data.published))];
    if (data.id) {
      if (!run('UPDATE products SET name=?,category=?,price=?,image=?,sizes=?,colors=?,description=?,hidden=?,published=? WHERE id=? AND store=?',...values,Number(data.id),store.slug).changes) fail(404,'المنتج غير موجود.');
    } else run('INSERT INTO products VALUES(NULL,?,?,?,?,?,?,?,?,?,?)',store.slug,...values);
    return {ok:true};
  }
  if (path==='/api/seller/order') {
    const store=sellerStore(account);
    const order=one('SELECT status FROM orders WHERE id=? AND store=?',clean(data.id),store.slug);
    if (!order) fail(404,'الطلب غير موجود.');
    const next=Number(data.status);
    const allowed=[[1,4],[2,4],[3,4],[4],[]];
    if (!allowed[order.status].includes(next)) fail(409,'أكد الطلب قبل تسليمه للمندوب.');
    run('UPDATE orders SET status=? WHERE id=? AND store=?',next,data.id,store.slug);
    return {ok:true};
  }
  fail(404,'الصفحة غير موجودة.');
}

const root=resolve('dist');
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.jpg':'image/jpeg','.webp':'image/webp','.png':'image/png','.woff2':'font/woff2','.mp4':'video/mp4','.svg':'image/svg+xml'};
createServer(async(req,res)=>{
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');
  try {
    const path=new URL(req.url,'http://localhost').pathname;
    if (path.startsWith('/api/')) {
      res.setHeader('Cache-Control','no-store');
      res.setHeader('Content-Type','application/json; charset=utf-8');
      const result=await api(req,res,path);
      res.statusCode=path==='/api/reset/request'?202:200;
      res.end(JSON.stringify(result));
      return;
    }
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
