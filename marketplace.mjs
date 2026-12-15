import { createHash, createHmac, randomBytes, randomInt, scryptSync, timingSafeEqual } from 'node:crypto';
import { categories, cities, demoStores } from './catalog.mjs';
import { demoOnly, initialize, openDatabase } from './database.mjs';

let database;
let ready;
function prepareDatabase() {
  if (!ready) {
    database=openDatabase();
    ready=initialize(database).catch(async error=>{
      try { await database.close(); } catch {}
      ready=undefined;
      throw error;
    });
  }
  return ready;
}
const run = (sql,...args) => database.run(sql,...args);
const one = (sql,...args) => database.one(sql,...args);
const all = (sql,...args) => database.all(sql,...args);

export class HttpError extends Error { constructor(status,message) { super(message); this.status=status; } }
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
async function publicAccount(account) {
  if (!account) return null;
  const store=account.role==='seller' && await one('SELECT slug FROM @stores WHERE owner=?',account.id);
  return {role:account.role,display:account.display,slug:store?.slug};
}
function accountFrom(req) {
  const key = /(?:^|; *)runaq=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie ?? '')?.[1];
  return key && one('SELECT a.* FROM @accounts a JOIN @sessions s ON s.account=a.id WHERE s.key=? AND s.expires>?',sha(key),Date.now());
}
function requireRole(account,role) {
  if (account?.role!==role) fail(401,'سجّل الدخول للمتابعة.');
  return account;
}
const secureCookie = process.env.VERCEL==='1' || process.env.RUNAQ_SECURE_COOKIE==='1' ? '; Secure' : '';
async function startSession(res,account) {
  const token = randomBytes(32).toString('hex');
  const age = 60*60*24*14;
  const [,session]=await database.batch([
    ['DELETE FROM @sessions WHERE expires<=?',Date.now()],
    ['INSERT INTO @sessions SELECT ?,id,? FROM @accounts WHERE id=? AND password=?',sha(token),Date.now()+age*1000,account.id,account.password],
  ]);
  if (!session.rowsAffected) fail(401,'أعد تسجيل الدخول.');
  res.setHeader('Set-Cookie',`runaq=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${secureCookie}`);
}
const sellerStore = a => one('SELECT * FROM @stores WHERE owner=?',requireRole(a,'seller').id);
function storeView(store) {
  const display=store.display ?? demoStores.find(s=>s.slug===store.slug)?.display ?? store.name;
  const {slug,name,accent,story,logo,featured,delivery,theme} = store;
  return {slug,name,accent,story,logo,featured,theme,delivery:JSON.parse(delivery),display};
}
const productView = p => ({...p,sizes:JSON.parse(p.sizes),colors:JSON.parse(p.colors)});
const storeProducts = async (slug,admin=false) => (await all('SELECT * FROM @products WHERE store=?'+(admin?'':' AND hidden=0')+' ORDER BY id DESC',slug)).map(productView);
const storesWithDisplay = 'SELECT s.*,a.display FROM @stores s LEFT JOIN @accounts a ON a.id=s.owner';
const listOrders = (column,key) => all(`SELECT * FROM @orders WHERE ${column}=? ORDER BY created DESC`,key);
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

let nextLimitCleanup=0;
async function limit(key,count,ms) {
  const now=Date.now();
  if (now>=nextLimitCleanup) {
    nextLimitCleanup=now+600000;
    await run('DELETE FROM @rate_limits WHERE expires<=?',now);
  }
  const state=await one(`INSERT INTO @rate_limits VALUES(?,1,?)
    ON CONFLICT(key) DO UPDATE SET
      count=CASE WHEN rate_limits.expires<=? THEN 1 WHEN rate_limits.count>=? THEN rate_limits.count ELSE rate_limits.count+1 END,
      expires=CASE WHEN rate_limits.expires<=? THEN excluded.expires ELSE rate_limits.expires END
    RETURNING count`,sha(key),now+ms,now,count+1,now);
  if (state.count>count) fail(429,'محاولات كثيرة. حاول مرة أخرى لاحقًا.');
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
async function reset(data,action,ip,defer) {
  if (!resetAvailable) fail(503,'إرسال رموز واتساب غير متاح حاليًا.');
  const role=roleValue(data.role);
  const phone=phoneNumber(data.phone);
  await limit('reset-ip:'+action+':'+ip,action==='request'?18:45,600000);
  await limit('reset-phone:'+action+':'+role+':'+phone,action==='request'?5:12,3600000);
  const a=await one('SELECT id FROM @accounts WHERE role=? AND phone=?',role,phone);
  const now=Date.now();
  if (action==='request') {
    if (a) {
      const code=String(randomInt(0,1000000)).padStart(6,'0');
      const key=digest(a.id,code);
      const saved=await run(`INSERT INTO @resets VALUES(?,?,?,0,?)
        ON CONFLICT(account) DO UPDATE SET digest=excluded.digest,expires=excluded.expires,attempts=0,last=excluded.last
        WHERE resets.last<=?`,a.id,key,now+600000,now,now-60000);
      if (saved.changes) defer(sendReset(phone,code).then(async sent=>{
        if (!sent) await run('UPDATE @resets SET expires=0 WHERE account=? AND digest=?',a.id,key);
      }).catch(()=>console.error('RUNAQ reset delivery update failed')));
    }
    return {accepted:true};
  }
  const password=passwordValue(data.password);
  const code=digits(data.code);
  const invalidCode=()=>fail(400,'الرمز غير صالح أو انتهت صلاحيته.');
  if (!/^\d{6}$/.test(code) || !a) invalidCode();
  const attempt=await one(`UPDATE @resets SET attempts=attempts+1
    WHERE account=? AND expires>? AND attempts<5 RETURNING digest`,a.id,now);
  if (!attempt || !equal(digest(a.id,code),attempt.digest)) invalidCode();
  const matching='EXISTS (SELECT 1 FROM @resets WHERE account=? AND digest=? AND expires>?)';
  const args=[a.id,attempt.digest,Date.now()];
  const results=await database.batch([
    ['UPDATE @accounts SET password=? WHERE id=? AND '+matching,hashPassword(password),a.id,...args],
    ['DELETE FROM @sessions WHERE account=? AND '+matching,a.id,...args],
    ['DELETE FROM @resets WHERE account=? AND digest=? AND expires>?',...args],
  ]);
  if (!results[0].rowsAffected) invalidCode();
  return {ok:true};
}

async function api(req,res,path,defer) {
  if (demoOnly && req.method==='POST') {
    fail(503,'حسابات رونق تحتاج ربط قاعدة البيانات بخدمة الاستضافة.');
  }
  const account=demoOnly?null:await accountFrom(req);
  const ip=(process.env.VERCEL==='1' && req.headers['x-vercel-forwarded-for']) || req.socket?.remoteAddress || '';

  if (req.method==='GET') {
    if (path==='/api/session') return {account:await publicAccount(account)};
    if (path==='/api/catalog') {
      const shops=(await all(storesWithDisplay+' WHERE s.slug IN(SELECT store FROM @products WHERE hidden=0 AND published=1)')).map(storeView);
      const products=(await all(`SELECT p.* FROM @products p JOIN @stores s ON p.store=s.slug WHERE p.published=1 AND p.hidden=0
        ORDER BY s.featured DESC,(SELECT COUNT(*) FROM @orders o WHERE o.product=p.id AND o.status IN (1,2,3)) DESC,p.id DESC`)).map(productView);
      return {shops,products};
    }
    const member=/^\/api\/merchant\/([a-z0-9-]+)$/.exec(path);
    if (member) {
      const store=await one(storesWithDisplay+' WHERE s.slug=?',member[1]);
      if (!store) fail(404,'حساب التاجر غير موجود.');
      return {store:storeView(store),products:await storeProducts(store.slug),following:account?.role==='buyer' && Boolean(await one('SELECT 1 FROM @follows WHERE buyer=? AND merchant=?',account.id,store.slug))};
    }
    if (path==='/api/buyer') {
      const buyer=requireRole(account,'buyer');
      return {orders:await listOrders('buyer',buyer.id),follows:(await all(storesWithDisplay+' JOIN @follows f ON f.merchant=s.slug WHERE f.buyer=?',buyer.id)).map(storeView)};
    }
    if (path==='/api/seller') {
      const store=await sellerStore(account);
      return {store:storeView({...store,display:account.display}),products:await storeProducts(store.slug,true),orders:await listOrders('store',store.slug)};
    }
    fail(404,'الصفحة غير موجودة.');
  }
  if (req.method!=='POST') fail(405,'طريقة الطلب غير مدعومة.');
  const data=await body(req);
  if (path==='/api/signup' || path==='/api/login') {
    await limit('auth:'+ip,40,600000);
    const role=roleValue(data.role);
    const phone=phoneNumber(data.phone);
    const password=passwordValue(data.password);
    let user=await one('SELECT * FROM @accounts WHERE role=? AND phone=?',role,phone);
    if (path==='/api/signup') {
      const display=clean(data.display,65);
      const shop=clean(data.shop,65);
      if (!display || (role==='seller' && !shop)) fail(400,'أكمل الاسم وبيانات الحساب المطلوبة.');
      if (user) fail(409,'يوجد حساب بهذا الرقم. جرّب تسجيل الدخول.');
      const encoded=hashPassword(password);
      const statements=[['INSERT INTO @accounts(role,phone,display,password) VALUES(?,?,?,?)',role,phone,display,encoded]];
      if (role==='seller') statements.push([
        `INSERT INTO @stores(slug,owner,name,accent,story,logo,delivery,featured)
          SELECT ?,id,?,'#295947','','','{}',0 FROM @accounts WHERE role=? AND phone=?`,
        'shop-'+randomBytes(5).toString('hex'),shop,role,phone,
      ]);
      try { await database.batch(statements); }
      catch (error) {
        if (await one('SELECT 1 FROM @accounts WHERE role=? AND phone=?',role,phone)) fail(409,'يوجد حساب بهذا الرقم. جرّب تسجيل الدخول.');
        throw error;
      }
      user=await one('SELECT * FROM @accounts WHERE role=? AND phone=?',role,phone);
    } else {
      const expected=user?.password ?? dummyHash;
      if (!equal(hashPassword(password,expected.split(':')[0]),expected) || !user) fail(401,'رقم الهاتف أو كلمة المرور غير صحيحين.');
    }
    await startSession(res,user);
    return {account:await publicAccount(user)};
  }
  if (path==='/api/logout') {
    const key=/(?:^|; *)runaq=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie ?? '')?.[1];
    if (key) await run('DELETE FROM @sessions WHERE key=?',sha(key));
    res.setHeader('Set-Cookie','runaq=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0'+secureCookie);
    return {ok:true};
  }
  if (path==='/api/reset/request' || path==='/api/reset/complete') return reset(data,path.split('/').at(-1),ip,defer);
  if (path==='/api/follow') {
    const buyer=requireRole(account,'buyer');
    const slug=clean(data.slug);
    if (!await one('SELECT slug FROM @stores WHERE slug=?',slug)) fail(404,'حساب التاجر غير موجود.');
    if (data.follow) await run('INSERT INTO @follows VALUES(?,?) ON CONFLICT(buyer,merchant) DO NOTHING',buyer.id,slug);
    else await run('DELETE FROM @follows WHERE buyer=? AND merchant=?',buyer.id,slug);
    return {following:Boolean(data.follow)};
  }
  if (path==='/api/order') {
    await limit('order:'+ip,30,600000);
    const productId=Number(data.product);
    if (!Number.isSafeInteger(productId) || productId<1 || !/^[a-f0-9-]{36}$/i.test(data.checkout ?? '')) fail(400,'معرّف الطلب غير صالح.');
    const p=await one('SELECT * FROM @products WHERE id=? AND hidden=0',productId);
    if (!p) fail(404,'المنتج غير متاح.');
    const store=await one('SELECT * FROM @stores WHERE slug=?',p.store);
    const owner=store.owner && await one('SELECT phone FROM @accounts WHERE id=?',store.owner);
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
    const {id,price,delivery}=await one(`INSERT INTO @orders(id,store,product,buyer,item,name,city,size,color,price,delivery,status,created,checkout)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,0,?,?)
      ON CONFLICT(checkout) DO UPDATE SET checkout=excluded.checkout RETURNING id,price,delivery`,
    randomBytes(6).toString('hex').toUpperCase(),p.store,p.id,buyer,p.name,name,city,size,color,p.price,shipping[city],Date.now(),checkout);
    const message=[`مرحبًا، أريد تأكيد الطلب #${id}`,p.name,size&&'المقاس '+size,color&&'اللون '+color,'الاسم '+name,'المدينة '+city,`سعر المنتج ${price/1000} د.ل`,`التوصيل ${delivery/1000} د.ل`,`الإجمالي ${(price+delivery)/1000} د.ل`].filter(Boolean).join('\n');
    return {id,url:'https://wa.me/'+owner.phone+'?text='+encodeURIComponent(message)};
  }
  if (path==='/api/seller/store') {
    const store=await sellerStore(account);
    const name=clean(data.name,65);
    if (!name || !/^#[0-9a-f]{6}$/i.test(data.accent)) fail(400,'تحقق من اسم المتجر واللون.');
    const theme=['natural','editorial','minimal'].includes(data.theme)?data.theme:store.theme;
    const shipping={};
    for (const city of cities) if (data.delivery?.[city]!=='' && data.delivery?.[city]!=null) shipping[city]=money(data.delivery[city],10000);
    await run('UPDATE @stores SET name=?,accent=?,story=?,logo=?,delivery=?,theme=? WHERE slug=?',name,data.accent,clean(data.story,500),photo(data.logo),JSON.stringify(shipping),theme,store.slug);
    return {ok:true};
  }
  if (path==='/api/seller/product') {
    const store=await sellerStore(account);
    const name=clean(data.name,90);
    if (!name || !has(categories,data.category)) fail(400,'أكمل اسم المنتج والصنف.');
    const values=[name,data.category,money(data.price),photo(data.image),JSON.stringify(variants(data.sizes)),JSON.stringify(variants(data.colors)),clean(data.description,650),Number(Boolean(data.hidden)),Number(Boolean(data.published))];
    if (data.id) {
      if (!(await run('UPDATE @products SET name=?,category=?,price=?,image=?,sizes=?,colors=?,description=?,hidden=?,published=? WHERE id=? AND store=?',...values,Number(data.id),store.slug)).changes) fail(404,'المنتج غير موجود.');
    } else await run('INSERT INTO @products(store,name,category,price,image,sizes,colors,description,hidden,published) VALUES(?,?,?,?,?,?,?,?,?,?)',store.slug,...values);
    return {ok:true};
  }
  if (path==='/api/seller/order') {
    const store=await sellerStore(account);
    const order=await one('SELECT status FROM @orders WHERE id=? AND store=?',clean(data.id),store.slug);
    if (!order) fail(404,'الطلب غير موجود.');
    const next=Number(data.status);
    const allowed=[[1,4],[2,4],[3,4],[4],[]];
    if (!allowed[order.status].includes(next)) fail(409,'أكد الطلب قبل تسليمه للمندوب.');
    const changed=await run('UPDATE @orders SET status=? WHERE id=? AND store=? AND status=?',next,data.id,store.slug,order.status);
    if (!changed.changes) fail(409,'تغيّرت حالة الطلب. حدّث القائمة وحاول مرة أخرى.');
    return {ok:true};
  }
  fail(404,'الصفحة غير موجودة.');
}

function databaseFailureCode(error) {
  const code=String(error.code ?? '');
  const message=String(error.message ?? '');
  if (code==='RUNAQ_DB_URL' || code==='ERR_INVALID_URL') return 'DB_URL';
  if (code.startsWith('28') || /authentication failed|password.*failed|sasl.*password/i.test(message)) return 'DB_AUTH';
  if (/tenant or user not found|tenant.*not found/i.test(message)) return 'DB_USER';
  if (/CERT|SELF_SIGNED|TLS|SSL/.test(code) || /certificate|ssl handshake|tls/i.test(message)) return 'DB_TLS';
  if (/^E(CONN|HOST|NET|TIMEDOUT|NODATA|NOTFOUND|AI_AGAIN)/.test(code) || /timeout|connection terminated/i.test(message)) return 'DB_NETWORK';
  if (code==='42501') return 'DB_PERMISSION';
  if (/^[2345F][A-Z0-9]{4}$/.test(code)) return 'DB_SETUP';
  return 'DB_UNKNOWN';
}

export async function handleApi(req,res,defer=()=>{}) {
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Content-Type','application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options','nosniff');
  try {
    const path=new URL(req.url,'http://localhost').pathname;
    try { await prepareDatabase(); }
    catch (error) {
      const diagnostic=databaseFailureCode(error);
      console.error('RUNAQ database startup',diagnostic,error.code ?? error.name);
      res.statusCode=503;
      res.end(JSON.stringify({error:'تعذّر الاتصال بقاعدة بيانات رونق مؤقتًا.',diagnostic}));
      return;
    }
    const result=await api(req,res,path,defer);
    res.statusCode=path==='/api/reset/request'?202:200;
    res.end(JSON.stringify(result));
  } catch (error) {
    res.statusCode=error instanceof HttpError?error.status:500;
    if (res.statusCode===500) console.error('RUNAQ API error',error.code ?? error.name);
    res.end(JSON.stringify({error:res.statusCode===500?'حدث خلل. حاول مرة أخرى.':error.message}));
  }
}
