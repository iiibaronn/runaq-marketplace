import {createRemoteJWKSet,jwtVerify} from 'jose';
import { createHash, createHmac, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto';
import { categories, cities } from './catalog.mjs';
import { slideIndex, demoOnly, initialize, openDatabase } from './database.mjs';
import { MAX_PHOTO_LENGTH, MAX_PRODUCT_PHOTOS, variants } from './product-options.mjs';
import { asciiDigits, localPhone, validLocalPhone } from './phone.mjs';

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
function phoneNumber(value) {
  const raw=asciiDigits(value);
  const phone=localPhone(raw);
  if (!/^\+?[0-9\s().-]+$/.test(raw.trim()) || !validLocalPhone(phone)) fail(400,'أدخل رقم الشبكة (رقمان) ثم رقم المشترك (7 أرقام).');
  return '218'+phone;
}
const sha = value => createHash('sha256').update(value).digest('hex');
const hashPassword = (password,salt=randomBytes(16).toString('hex')) =>
  new Promise((resolve,reject)=>scrypt(password,salt,64,(error,key)=>
    error?reject(error):resolve(salt+':'+key.toString('hex'))));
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
async function startSession(res,account,remember) {
  const token = randomBytes(32).toString('hex');
  const age = 60*60*(remember?24*90:12);
  const [,session]=await database.batch([
    ['DELETE FROM @sessions WHERE expires<=?',Date.now()],
    ['INSERT INTO @sessions SELECT ?,id,? FROM @accounts WHERE id=? AND password=?',sha(token),Date.now()+age*1000,account.id,account.password],
  ]);
  if (!session.rowsAffected) fail(401,'أعد تسجيل الدخول.');
  const persistence=remember?`; Max-Age=${age}`:'';
  res.setHeader('Set-Cookie',`runaq=${token}; Path=/; HttpOnly; SameSite=Lax${persistence}${secureCookie}`);
}
const sellerStore = a => one('SELECT * FROM @stores WHERE owner=?',requireRole(a,'seller').id);
function storeView(store) {
  const display=store.display ?? store.name;
  const {slug,name,accent,story,logo,delivery,theme} = store;
  return {slug,name,accent,story,logo,theme,delivery:JSON.parse(delivery),display};
}
const productSummary='p.id,p.store,p.name,p.category,p.price,p.image,p.sizes,p.colors,p.description,p.hidden,p.published';
function productView(row) {
  const {gallery,...product}=row;
  const summary={...product,sizes:JSON.parse(row.sizes),colors:JSON.parse(row.colors)};
  if (gallery===undefined) return summary;
  const photos=JSON.parse(gallery);
  if (product.image && photos[0]?.src!==product.image) {
    photos.unshift(photos.find(item=>item.src===product.image) ?? {src:product.image,color:''});
  }
  const unique=[...new Map(photos.map(item=>[item.src,item])).values()];
  return {...summary,gallery:unique.slice(0,MAX_PRODUCT_PHOTOS)};
}
const activeStores='SELECT slug FROM @stores WHERE owner IS NOT NULL AND suspended=0';
const visible='hidden=0 AND deleted=0 AND blocked=0 AND store IN ('+activeStores+')';
const cardImage="CASE WHEN p.image LIKE 'data:%' THEN 'inline' ELSE p.image END AS image,p.slides";
const photoUrl=(id,i)=>'/api/photo?id='+id+'&slot='+i;
function card({slides,...row}){
  const images=JSON.parse(slides||'[]').map((item,i)=>({...item,src:item.src||photoUrl(row.id,i)}));
  return {...row,image:row.image==='inline'?photoUrl(row.id,0):row.image,images};
}
const storeProducts = async (slug,admin=false) => (await all('SELECT '+(admin?productSummary:productSummary.replace('p.image',cardImage))+' FROM @products p WHERE p.store=? AND '+(admin?'deleted=0':visible)+' ORDER BY p.id DESC',slug)).map(row=>productView(admin?row:card(row)));
function productId(value) {
  const id=Number(value);
  if (!Number.isSafeInteger(id) || id<1 || id>2147483647) fail(400,'معرّف المنتج غير صالح.');
  return id;
}
async function storeProduct(store,id,admin=false) {
  const row=await one('SELECT * FROM @products WHERE id=? AND store=? AND '+(admin?'deleted=0':visible),productId(id),store);
  if (!row) fail(404,'المنتج غير موجود.');
  const result=productView(row);
  delete result.slides;
  if(!admin){
    result.gallery=result.gallery.map((item,i)=>item.src.startsWith('data:')?{...item,src:photoUrl(row.id,i)}:item);
    result.image=result.gallery[0]?.src||'';
  }
  return result;
}
const storesWithDisplay = 'SELECT s.*,a.display FROM @stores s LEFT JOIN @accounts a ON a.id=s.owner';
const listOrders = (column,key) => all(`SELECT * FROM @orders WHERE ${column}=? AND status<>5 ORDER BY created DESC`,key);
const has = (obj,key) => Object.hasOwn(obj,key);
function photo(value) {
  if (!value) return '';
  if (typeof value!=='string') fail(400,'الصورة غير صالحة.');
  if (/^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(value) && value.length<=MAX_PHOTO_LENGTH) return value;
  if (/^\/media\/[a-z]+\.jpg$/.test(value)) return value;
  try { const url=new URL(value); if (url.protocol==='https:' && !url.username && !url.password && value.length<=600) return url.href; } catch {}
  fail(400,'الصورة غير صالحة. استخدم صورة صغيرة أو رابط HTTPS.');
}
function money(value, max=100000) {
  const n = Number(value);
  if (value==='' || value==null || !Number.isFinite(n) || n<0 || n>max) fail(400,'تحقق من قيمة السعر.');
  return Math.round(n*1000);
}
function productGallery(value,colors) {
  if (!Array.isArray(value) || value.length>MAX_PRODUCT_PHOTOS) fail(400,'أضف حتى 6 صور للمنتج.');
  const sources=new Set();
  const gallery=[];
  for (const item of value) {
    const src=photo(item?.src);
    const color=clean(item?.color,180);
    if (!src || sources.has(src)) fail(400,'تأكد من صحة الصور وعدم تكرارها.');
    if (color && !colors.includes(color)) fail(400,'اختر لكل صورة لونًا من ألوان المنتج.');
    sources.add(src);
    gallery.push({src,color,shape:clean(item.shape,45).replace(/[\r\n]/g,' ')});
  }
  return gallery;
}
async function body(req,maxLength=350000) {
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] ?? '')) fail(415,'صيغة الطلب غير مدعومة.');
  let length = 0;
  const chunks = [];
  for await (const chunk of req) {
    length+=chunk.length;
    if (length>maxLength) fail(413,'الملف كبير جدًا.');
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
// Keep password signup for sites that have not enrolled in WhatsApp verification.
const requireSignupCode=Boolean(meta.token||meta.sender||meta.template||process.env.RUNAQ_REQUIRE_OTP==='1');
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
const ownerPhone=()=>process.env.RUNAQ_OWNER_PHONE?.trim();
async function challenge(data,ip,purpose,issue){
  if(!resetAvailable) fail(503,'خدمة التحقق عبر واتساب غير مفعلة حاليًا.');
  const phone=phoneNumber(data.phone);
  const admin=purpose==='admin';
  const subject=sha((admin?'admin':'signup:'+roleValue(data.role))+':'+phone);
  await limit('otp:'+ip,25,600000);
  if(admin && phone!==ownerPhone()) fail(403,'تعذر التحقق من رقم الإدارة.');
  if(issue){
    await limit('send:'+phone,5,3600000);
    const now=Date.now(), code=String(randomInt(1000000)).padStart(6,'0');
    const key=digest(subject,code);
    await run('DELETE FROM @challenges WHERE expires<=?',now);
    const result=await run('INSERT INTO @challenges VALUES(?,?,?,0) ON CONFLICT(subject) DO NOTHING',subject,key,now+30000);
    if(!result.changes) fail(429,'انتظر انتهاء الرمز الحالي قبل طلب رمز جديد.');
    if(!await sendReset(phone,code)){
      await run('DELETE FROM @challenges WHERE subject=? AND digest=?',subject,key);
      fail(503,'تعذر إرسال الرمز. حاول مجددا.');
    }
    return {ok:true};
  }
  const code=asciiDigits(data.code).trim();
  if(/^\d{6}$/.test(code)){
    const row=await one('UPDATE @challenges SET attempts=attempts+1 WHERE subject=? AND expires>? AND attempts<5 RETURNING digest',subject,Date.now());
    if(row && equal(row.digest,digest(subject,code))){
      const used=await run('DELETE FROM @challenges WHERE subject=? AND digest=? AND expires>?',subject,row.digest,Date.now());
      if(used.changes) return;
    }
  }
  fail(400,'رمز التحقق غير صحيح أو انتهت صلاحيته.');
}
const adminKey=req=>sha(/(?:^|; *)rq_admin=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie||'')?.[1]||'');
async function requireAdmin(req){
  if(!ownerPhone() || !await one('SELECT 1 FROM @admins WHERE key=? AND owner=? AND expires>?',adminKey(req),sha(ownerPhone()),Date.now())) fail(401,'سجّل دخول الإدارة.');
}
async function reset(data,action,ip,defer) {
  if (!resetAvailable) fail(503,'إرسال رموز واتساب غير متاح حاليًا.');
  const role=roleValue(data.role);
  const phone=phoneNumber(data.phone);
  await limit('reset-ip:'+action+':'+ip,action==='request'?18:45,600000);
  await limit('reset-phone:'+action+':'+role+':'+phone,action==='request'?5:12,3600000);
  const a=await one('SELECT id FROM @accounts WHERE role=? AND phone=?',role,phone);
  const now=Date.now();
  const ttl=30_000;
  if (action==='request') {
    const challenge=randomBytes(24).toString('hex');
    const expiresAt=now+ttl;
    const code=String(randomInt(0,1000000)).padStart(6,'0');
    const key=digest(a?.id??0,'otp:'+challenge+':'+code);
    if (a) {
      const saved=await run(`INSERT INTO @resets VALUES(?,?,?,0,?)
        ON CONFLICT(account) DO UPDATE SET digest=excluded.digest,expires=excluded.expires,attempts=0,last=excluded.last
        WHERE resets.last<=? AND (resets.attempts>=0 OR resets.expires<=?)`,a.id,key,expiresAt,now,now-ttl,now);
      if (saved.changes) defer(sendReset(phone,code).then(async sent=>{
        if (!sent) await run('UPDATE @resets SET expires=0 WHERE account=? AND digest=?',a.id,key);
      }).catch(()=>console.error('RUNAQ reset delivery update failed')));
    }
    return {accepted:true,challenge,expiresAt,serverTime:Date.now()};
  }
  const invalidCode=()=>fail(400,'الرمز غير صالح أو انتهت صلاحيته.');
  if (data.phase==='verify') {
    const code=asciiDigits(data.code).trim();
    if (!/^\d{6}$/.test(code) || !/^[a-f0-9]{48}$/.test(data.challenge) || !a) invalidCode();
    const attempt=await one(`UPDATE @resets SET attempts=attempts+1
      WHERE account=? AND expires>? AND attempts BETWEEN 0 AND 4 RETURNING digest`,a.id,now);
    if (!attempt || !equal(digest(a.id,'otp:'+data.challenge+':'+code),attempt.digest)) invalidCode();
    // Exchange a valid OTP atomically for a one-use, account-bound password grant.
    const grant=randomBytes(32).toString('hex');
    const verified=await run(`UPDATE @resets SET digest=?,attempts=-1,expires=?
      WHERE account=? AND digest=? AND expires>? AND attempts BETWEEN 1 AND 5`,
      digest(a.id,'grant:'+grant),Date.now()+300000,a.id,attempt.digest,Date.now());
    if (!verified.changes) invalidCode();
    return {grant};
  }
  const password=passwordValue(data.password);
  if (!a || typeof data.grant!=='string' || !/^[a-f0-9]{64}$/.test(data.grant)) invalidCode();
  const key=digest(a.id,'grant:'+data.grant);
  const invalidGrant=()=>fail(400,'انتهت جلسة الاستعادة. اطلب رمزا جديدا.');
  if (!await one('SELECT account FROM @resets WHERE account=? AND digest=? AND attempts=-1 AND expires>?',a.id,key,now)) invalidGrant();
  const encoded=await hashPassword(password);
  const matching='EXISTS (SELECT 1 FROM @resets WHERE account=? AND digest=? AND attempts=-1 AND expires>?)';
  const args=[a.id,key,Date.now()];
  const results=await database.batch([
    ['UPDATE @accounts SET password=? WHERE id=? AND '+matching,encoded,a.id,...args],
    ['DELETE FROM @sessions WHERE account=? AND '+matching,a.id,...args],
    ['DELETE FROM @resets WHERE account=? AND digest=? AND attempts=-1 AND expires>?',...args],
  ]);
  if (!results[0].rowsAffected) invalidGrant();
  return {ok:true};
}

const week=7*24*60*60*1000;
// Monday midnight in Libya (UTC+2). Bucket visits before aggregation so
// a new-week visit cannot erase the same shopper's previous week.
const monday=Date.UTC(1970,0,4,22);
const weekStart=time=>monday+Math.floor((time-monday)/week)*week;
let nextCleanup=0;
async function interest(req,res,account,id,contact=false){
  // Per-product pseudonyms. Keep one rolling record rather than a click log.
  const now=Date.now();
  let token=/(?:^|; *)rq_visit=([a-f0-9]{48})(?:;|$)/.exec(req.headers.cookie??'')?.[1];
  if(!account && !token){
    token=randomBytes(24).toString('hex');
    res.setHeader('Set-Cookie','rq_visit='+token+'; Max-Age=604800; Path=/api; HttpOnly; SameSite=Lax'+secureCookie);
  }
  const visitor=sha(id+':'+(account?'member:'+account.id:'guest:'+token));
  if(now>=nextCleanup){
    nextCleanup=now+3600000;
    await run('DELETE FROM @interest WHERE viewed<=?',now-2*week);
  }
  await run(`INSERT INTO @week_visits(period,product,visitor,viewed,contacted)
    SELECT ?,p.id,?,?,? FROM @products p JOIN @stores s ON s.slug=p.store
    WHERE p.id=? AND s.owner<>? AND s.suspended=0 AND p.hidden=0 AND p.blocked=0 AND p.deleted=0
    ON CONFLICT(period,product,visitor) DO UPDATE SET
      viewed=CASE WHEN excluded.viewed>week_visits.viewed THEN excluded.viewed ELSE week_visits.viewed END,
      contacted=CASE WHEN excluded.contacted>week_visits.contacted THEN excluded.contacted ELSE week_visits.contacted END`,
    weekStart(now),visitor,now,contact?now:0,id,account?.id??-1);
}
// Include pre-migration visits until they age out. Count a returning
// visitor only once even when the rolling window spans two Mondays.
const visitsSql=`SELECT product,visitor,MAX(contacted) AS contacted FROM (
  SELECT product,visitor,contacted FROM @week_visits WHERE period>=? AND viewed>=? AND viewed<?
  UNION ALL SELECT product,visitor,contacted FROM @interest WHERE viewed>=? AND viewed<?
) events GROUP BY product,visitor`;
const visitRange=(from,to)=>[weekStart(from),from,to,from,to];
async function weeklyStats(store=null){
  const now=Date.now(), since=now-week;
  const rows=await all(`SELECT i.product,COUNT(*) AS views,
    SUM(CASE WHEN i.contacted>? THEN 1 ELSE 0 END) AS contacts
    FROM (${visitsSql}) i JOIN @products p ON i.product=p.id
    WHERE ${store?'p.store=? AND p.deleted=0':visible+' AND p.published=1'}
    GROUP BY i.product`,since,...visitRange(since+1,now+1),...(store?[store]:[]));
  return rows.map(row=>({product:row.product,views:Number(row.views),contacts:Number(row.contacts)}));
}

async function archiveWeek(){
  const end=weekStart(Date.now()), period=end-week;
  await database.batch([
    [`INSERT INTO @week_reports(period,store,product,title,visitors,contacts,confirmed)
      SELECT ?,p.store,p.id,p.name,COALESCE(v.visitors,0),COALESCE(v.contacts,0),COALESCE(o.confirmed,0)
      FROM @products p JOIN @stores s ON s.slug=p.store
      LEFT JOIN (SELECT product,COUNT(*) AS visitors,
        SUM(CASE WHEN contacted>=? AND contacted<? THEN 1 ELSE 0 END) AS contacts
        FROM (${visitsSql}) activity GROUP BY product) v ON v.product=p.id
      LEFT JOIN (SELECT product,COUNT(*) AS confirmed FROM @orders
        WHERE created>=? AND created<? AND status IN (1,2,3) GROUP BY product) o ON o.product=p.id
      WHERE s.owner IS NOT NULL
      ON CONFLICT(store,period,product) DO NOTHING`,period,period,end,...visitRange(period,end),period,end],
    ['DELETE FROM @orders WHERE status=5 AND created<=?',Date.now()-week],
    ['DELETE FROM @week_visits WHERE period<?',period],
    ['DELETE FROM @week_reports WHERE period<?',period-11*week],
  ]);
  return {ok:true};
}
async function pastWeeks(slug){
  const rows=await all(`SELECT period,product,title,visitors,contacts,confirmed FROM @week_reports
    WHERE store=? ORDER BY period DESC,contacts DESC,visitors DESC`,slug);
  return rows.map(r=>({...r,period:Number(r.period)}));
}
const score=row=>row.views+4*row.contacts;

// Only anonymous, visible card fields enter this short-lived per-process cache.
let snapshot;
const photos=new Map();
async function publicPhoto(id,slot){
  if(!Number.isInteger(slot)||slot<0||slot>=MAX_PRODUCT_PHOTOS)fail(404,'الصورة غير متاحة.');
  const key=id+':'+slot;
  const hit=photos.get(key);
  if(hit&&hit.until>Date.now())return hit.payload;
  if(photos.size>=40)photos.delete(photos.keys().next().value);
  const payload=Promise.resolve(one('SELECT '+(slot?'gallery':'image')+' FROM @products WHERE id=? AND '+visible,id)).then(row=>{
    const source=slot?JSON.parse(row?.gallery||'[]')[slot]?.src:row?.image;
    const match=/^data:image\/(webp|jpeg|png);base64,([a-zA-Z0-9+/=]+)$/.exec(source||'');
    if(!match)fail(404,'الصورة غير متاحة.');
    return {type:'image/'+match[1],bytes:Buffer.from(match[2],'base64')};
  });
  photos.set(key,{payload,until:Date.now()+3000});
  payload.catch(()=>photos.delete(key));
  return payload;
}
const normalize=text=>asciiDigits(text).normalize('NFKC').toLowerCase()
  .replace(/[ـً-ٰٟ]/g,'').replace(/[أإآٱ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه');
async function buildCards(){
  const products=(await all(`SELECT p.id,p.store,p.name,p.category,p.price,${cardImage},s.name AS shop
    FROM @products p JOIN (SELECT slug,name FROM @stores WHERE owner IS NOT NULL AND suspended=0) s ON s.slug=p.store
    WHERE p.hidden=0 AND p.deleted=0 AND p.blocked=0 AND p.published=1 ORDER BY p.id DESC`)).map(card);
  const byId=new Map(products.map(p=>[p.id,p]));
  const search=new Map(products.map(p=>[p.id,normalize([p.name,p.shop,categories[p.category],p.id].join(' '))]));
  const ranked=(await weeklyStats()).sort((a,b)=>score(b)-score(a)||b.contacts-a.contacts||b.product-a.product)
    .map(row=>byId.get(row.product)).filter(Boolean);
  return {products,ranked,search};
}
async function browse(params){
  if(!snapshot||snapshot.until<Date.now()){
    const current={until:Date.now()+5000,ready:buildCards()};
    snapshot=current;
    current.ready.catch(()=>{if(snapshot===current)snapshot=null;});
  }
  const {products,ranked,search}=await snapshot.ready;
  const mode=params.get('view');
  const category=params.get('category');
  const terms=normalize((params.get('q')||'').slice(0,100)).split(/\s+/).filter(Boolean);
  const page=Math.max(1,Math.min(100000,parseInt(params.get('page'),10)||1));
  let list=mode==='trending'?ranked:products;
  if(params.has('id'))list=list.filter(p=>p.id===Number(params.get('id')));
  if(category||terms.length)list=list.filter(p=>(!category||p.category===category)&&terms.every(t=>search.get(p.id).includes(t)));
  const leaders=mode==='home'?ranked.slice(0,8):[];
  const cards=mode==='home'?[...leaders,...products.slice(0,16).filter(p=>!leaders.includes(p)).slice(0,8)]:list.slice((page-1)*24,page*24);
  const shops=Array.from(new Map(cards.map(p=>[p.store,{slug:p.store,name:p.shop}])).values());
  return {products:cards,shops,page,total:list.length,trending:(mode==='home'?leaders:mode==='trending'?cards:[]).map(p=>p.id)};
}
const googleClient=process.env.GOOGLE_CLIENT_ID?.trim();
const googleKeys=createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
async function googleIdentity(req,token){
  if(!googleClient)fail(503,'تسجيل Google غير مفعّل حاليا.');
  const nonce=/(?:^|; *)rq_google=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie||'')?.[1];
  if(!nonce||typeof token!=='string'||token.length>8192)fail(401,'أعد فتح صفحة تسجيل الدخول.');
  try{
    const {payload}=await jwtVerify(token,googleKeys,{
      issuer:['accounts.google.com','https://accounts.google.com'],audience:googleClient,
      algorithms:['RS256'],requiredClaims:['sub','iat','exp','nonce'],maxTokenAge:'10m'
    });
    if(payload.nonce!==sha(nonce)||typeof payload.sub!=='string'||!payload.sub||payload.email_verified!==true||
      (payload.azp&&payload.azp!==googleClient))throw Error();
    return {subject:payload.sub,display:clean(payload.name,65)||'مستخدم رونق'};
  }catch{fail(401,'تعذر التحقق من حساب Google. حدّث الصفحة وحاول مجددًا.');}
}
async function api(req,res,path,defer) {
  if (demoOnly && req.method==='POST') {
    fail(503,'حسابات رونق تحتاج ربط قاعدة البيانات بخدمة الاستضافة.');
  }
  if(req.method==='POST' && req.headers['sec-fetch-site']==='cross-site') fail(403,'طلب غير مسموح.');
  if(req.method==='GET'&&path==='/api/browse'){
    return browse(new URL(req.url,'http://localhost').searchParams);
  }
  const account=demoOnly?null:await accountFrom(req);
  const ip=(process.env.VERCEL==='1' && req.headers['x-vercel-forwarded-for']) || req.socket?.remoteAddress || '';

  if (req.method==='GET') {
    const params=new URL(req.url,'http://localhost').searchParams;
    if(path==='/api/google-config'){
      if(!googleClient)return {enabled:false};
      const nonce=randomBytes(32).toString('hex');
      res.setHeader('Set-Cookie','rq_google='+nonce+'; Path=/api; Max-Age=600; HttpOnly; SameSite=Strict'+secureCookie);
      return {enabled:true,clientId:googleClient,nonce:sha(nonce)};
    }
    if (path==='/api/weekly-report') {
      const secret=process.env.CRON_SECRET;
      if(!secret || req.headers.authorization!=='Bearer '+secret) fail(401,'غير مصرح');
      return archiveWeek();
    }
    if(path==='/api/admin'){
      await requireAdmin(req);
      return {shops:await all('SELECT slug,name,suspended FROM @stores WHERE owner IS NOT NULL ORDER BY name'),
        products:await all('SELECT p.id,p.name,p.store,p.blocked,p.hidden,p.published FROM @products p JOIN @stores s ON p.store=s.slug WHERE s.owner IS NOT NULL AND p.deleted=0 ORDER BY p.id DESC')};
    }
    if (path==='/api/session') return {account:await publicAccount(account),verification:Boolean(resetAvailable)};
    if (path==='/api/catalog') {
      const shops=(await all(storesWithDisplay+' WHERE s.slug IN(SELECT store FROM @products WHERE '+visible+' AND published=1)')).map(storeView);
      const products=(await all(`SELECT ${productSummary} FROM @products p WHERE p.published=1 AND ${visible} ORDER BY p.id DESC`)).map(productView);
      const trending=(await weeklyStats()).sort((a,b)=>score(b)-score(a)||b.contacts-a.contacts||b.product-a.product).map(row=>row.product);
      return {shops,products,trending};
    }
    const member=/^\/api\/merchant\/([a-z0-9-]+)$/.exec(path);
    if (member) {
      const store=await one(storesWithDisplay+' WHERE s.slug=? AND s.owner IS NOT NULL AND s.suspended=0',member[1]);
      if (!store) fail(404,'حساب التاجر غير موجود.');
      if (params.has('product')) return {store:storeView(store),product:await storeProduct(store.slug,params.get('product'))};
      return {store:storeView(store),products:await storeProducts(store.slug),following:account?.role==='buyer' && Boolean(await one('SELECT 1 FROM @follows WHERE buyer=? AND merchant=?',account.id,store.slug))};
    }
    if (path==='/api/buyer') {
      const buyer=requireRole(account,'buyer');
      return {orders:await listOrders('buyer',buyer.id),follows:(await all(storesWithDisplay+' JOIN @follows f ON f.merchant=s.slug WHERE f.buyer=? AND s.owner IS NOT NULL AND s.suspended=0',buyer.id)).map(storeView)};
    }
    if (path==='/api/seller/product') {
      const store=await sellerStore(account);
      return {product:await storeProduct(store.slug,params.get('id'),true)};
    }
    if (path==='/api/seller') {
      const store=await sellerStore(account);
      return {archive:await pastWeeks(store.slug),weekly:await weeklyStats(store.slug),since:Date.now()-week,store:{...storeView({...store,display:account.display}),needsWhatsapp:account.phone.startsWith('google:'),whatsapp:store.whatsapp},products:await storeProducts(store.slug,true),orders:await listOrders('store',store.slug)};
    }
    fail(404,'الصفحة غير موجودة.');
  }
  if (req.method!=='POST') fail(405,'طريقة الطلب غير مدعومة.');
  const data=await body(req,path==='/api/seller/product'?1800000:350000);
  if(path==='/api/signup-code') return challenge(data,ip,'signup',true);
  if(path==='/api/admin/code') return challenge(data,ip,'admin',true);
  if(path==='/api/admin/login'){
    await challenge(data,ip,'admin',false);
    const token=randomBytes(32).toString('hex');
    await database.batch([['DELETE FROM @admins'],['INSERT INTO @admins VALUES(?,?,?)',sha(token),sha(ownerPhone()),Date.now()+1800000]]);
    res.setHeader('Set-Cookie','rq_admin='+token+'; Path=/api/admin; Max-Age=1800; HttpOnly; SameSite=Strict'+secureCookie);
    return {ok:true};
  }
  if(path==='/api/admin/logout'){
    await run('DELETE FROM @admins WHERE key=?',adminKey(req));
    res.setHeader('Set-Cookie','rq_admin=; Path=/api/admin; Max-Age=0; HttpOnly; SameSite=Strict'+secureCookie);
    return {ok:true};
  }
  if(path==='/api/admin/moderate'){
    await requireAdmin(req);
    if(typeof data.block!=='boolean') fail(400,'حدد الإجراء.');
    const changed=data.kind==='store'
      ? await run('UPDATE @stores SET suspended=? WHERE slug=? AND owner IS NOT NULL',Number(data.block),clean(data.id))
      : await run('UPDATE @products SET blocked=? WHERE id=? AND deleted=0',Number(data.block),productId(data.id));
    if(!changed.changes) fail(404,'العنصر غير موجود.');
    return {ok:true};
  }
  if(path==='/api/contact'){
    await limit('contact:'+ip,40,600000);
    const slug=clean(data.slug);
    const store=await one('SELECT s.name,s.whatsapp,a.phone FROM @stores s JOIN @accounts a ON a.id=s.owner WHERE s.slug=? AND s.slug IN ('+activeStores+')',slug);
    if(!store) fail(404,'المتجر غير متاح.');
    const recipient=store.whatsapp||store.phone;
    if(!recipient) fail(409,'رقم التواصل غير متاح.');
    let message='السلام عليكم، عندي استفسار عن متجر '+store.name+' على رونق.';
    if(data.product!=null){
      const product=await one('SELECT id,name,slides FROM @products WHERE store=? AND id=? AND '+visible,slug,productId(data.product));
      if(!product) fail(404,'المنتج غير متاح.');
      message='السلام عليكم، شفت «'+product.name+'» على رونق، رقم المنتج #'+product.id+'. هل ما زال متوفر؟';
      const picked=JSON.parse(product.slides||'[]').find(x=>x.shape===data.shape&&(!x.color||x.color===data.color));
      if(picked?.shape) message+=' الشكل: '+picked.shape;
      if(picked?.color) message+=' اللون: '+picked.color;
    }
    return {url:'https://wa.me/'+phoneNumber(recipient)+'?text='+encodeURIComponent(message)};
  }
  if (path==='/api/interest') {
    await limit('interest:'+ip,120,60000);
    await interest(req,res,account,productId(data.product));
    return {ok:true};
  }
  if(path==='/api/google-login'){
    await limit('auth:'+ip,40,600000);
    const role=roleValue(data.role);
    const {subject,display}=await googleIdentity(req,data.credential);
    const findUser=()=>one('SELECT a.* FROM @google_links g JOIN @accounts a ON a.id=g.account AND a.role=g.role WHERE g.subject=? AND g.role=?',subject,role);
    let user=await findUser();
    if(!user){
      if(data.create!==true)return {needsLink:true};
      const shop=clean(data.shop,65);
      if(role==='seller'&&!shop)return {needsShop:true};
      const whatsapp=role==='seller'?phoneNumber(data.whatsapp):'';
      // Legacy schema requires a unique non-null phone. This key cannot match a normalized phone.
      const key='google:'+randomBytes(24).toString('hex');
      const statements=[
        ['INSERT INTO @accounts(role,phone,display,password) VALUES(?,?,?,?)',role,key,display,'!'+randomBytes(32).toString('hex')],
        ['INSERT INTO @google_links(subject,role,account) SELECT ?,role,id FROM @accounts WHERE role=? AND phone=?',subject,role,key]
      ];
      if(role==='seller')statements.push([
        `INSERT INTO @stores(slug,owner,name,accent,story,logo,delivery,featured,whatsapp)
         SELECT ?,id,?,'#295947','','','{}',0,? FROM @accounts WHERE role=? AND phone=?`,
        'shop-'+randomBytes(6).toString('hex'),shop,whatsapp,role,key
      ]);
      try{await database.batch(statements);}
      catch(error){
        // A concurrent sign-in may have created the same identity first.
        user=await findUser();
        if(!user)throw error;
      }
      user??=await findUser();
    }
    await startSession(res,user,true);
    return {account:await publicAccount(user)};
  }
  if (path==='/api/signup' || path==='/api/login') {
    await limit('auth:'+ip,40,600000);
    const role=roleValue(data.role);
    const phone=phoneNumber(data.phone);
    const password=passwordValue(data.password);
    const subject=data.googleToken?(await googleIdentity(req,data.googleToken)).subject:null;
    const linkSql='INSERT INTO @google_links(subject,role,account) SELECT ?,role,id FROM @accounts WHERE role=? AND phone=?';
    let user=await one('SELECT * FROM @accounts WHERE role=? AND phone=?',role,phone);
    if (path==='/api/signup') {
      const display=clean(data.display,65);
      const shop=clean(data.shop,65);
      if (!display || (role==='seller' && !shop)) fail(400,'أكمل الاسم وبيانات الحساب المطلوبة.');
      if(requireSignupCode) await challenge(data,ip,'signup',false);
      if (user) fail(409,'يوجد حساب بهذا الرقم. جرّب تسجيل الدخول.');
      const encoded=await hashPassword(password);
      const statements=[['INSERT INTO @accounts(role,phone,display,password) VALUES(?,?,?,?)',role,phone,display,encoded]];
      if (role==='seller') statements.push([
        `INSERT INTO @stores(slug,owner,name,accent,story,logo,delivery,featured)
          SELECT ?,id,?,'#295947','','','{}',0 FROM @accounts WHERE role=? AND phone=?`,
        'shop-'+randomBytes(5).toString('hex'),shop,role,phone,
      ]);
      if(subject)statements.push([linkSql,subject,role,phone]);
      try { await database.batch(statements); }
      catch (error) {
        if (await one('SELECT 1 FROM @accounts WHERE role=? AND phone=?',role,phone)) fail(409,'يوجد حساب بهذا الرقم. جرّب تسجيل الدخول.');
        if(subject&&await one('SELECT 1 FROM @google_links WHERE subject=? AND role=?',subject,role))fail(409,'حساب Google مرتبط بالفعل. استخدم تسجيل الدخول.');
        throw error;
      }
      user=await one('SELECT * FROM @accounts WHERE role=? AND phone=?',role,phone);
    } else {
      const expected=user?.password ?? await dummyHash;
      if (!equal(await hashPassword(password,expected.split(':')[0]),expected) || !user) fail(401,'رقم الهاتف أو كلمة المرور غير صحيحين.');
      if(subject){
        const linked=await run(linkSql+' ON CONFLICT DO NOTHING',subject,role,phone);
        if(!linked.changes)fail(409,'تعذر الربط. أحد الحسابين مرتبط بالفعل.');
      }
    }
    await startSession(res,user,data.remember!==false);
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
    if (!await one('SELECT slug FROM @stores WHERE owner IS NOT NULL AND suspended=0 AND slug=?',slug)) fail(404,'حساب التاجر غير موجود.');
    if (data.follow) await run('INSERT INTO @follows VALUES(?,?) ON CONFLICT(buyer,merchant) DO NOTHING',buyer.id,slug);
    else await run('DELETE FROM @follows WHERE buyer=? AND merchant=?',buyer.id,slug);
    return {following:Boolean(data.follow)};
  }
  if (path==='/api/order') {
    await limit('order:'+ip,30,600000);
    const productId=Number(data.product);
    if (!Number.isSafeInteger(productId) || productId<1 || !/^[a-f0-9-]{36}$/i.test(data.checkout ?? '')) fail(400,'معرّف الطلب غير صالح.');
    const p=await one('SELECT * FROM @products WHERE id=? AND '+visible,productId);
    if (!p) fail(404,'المنتج غير متاح.');
    const store=await one('SELECT * FROM @stores WHERE slug=?',p.store);
    if (!store.owner) fail(409,'هذا المنتج للعرض التجريبي.');
    const recipient=store.whatsapp || (await one('SELECT phone FROM @accounts WHERE id=?',store.owner))?.phone;
    if (!recipient) fail(409,'المتجر لا يستقبل الطلبات عبر واتساب حاليًا.');
    const shipping=JSON.parse(store.delivery);
    const name=clean(data.name,65);
    const city=clean(data.city,45);
    const deliveryPending=Object.keys(shipping).length===0;
    const cityAllowed=deliveryPending?Boolean(city):has(shipping,city);
    const size=clean(data.size,180);
    const color=clean(data.color,180);
    const v=productView(p);
    if (!name || !cityAllowed || (v.sizes.length && !v.sizes.includes(size)) || (v.colors.length && !v.colors.includes(color))) fail(400,'أكمل الاسم والمدينة وخيارات المنتج.');
    if(has(data,'shownPrice')&&(data.shownPrice!==p.price||data.shownDelivery!==(deliveryPending?null:shipping[city])))
      fail(409,'تغير السعر أو التوصيل. حدّث الصفحة وراجع الإجمالي قبل الطلب.');
    const buyer=account?.role==='buyer'?account.id:null;
    const shape=clean(data.shape,45);
    if(shape&&!v.gallery.some(item=>item.shape===shape&&(!item.color||item.color===color)))fail(409,'راجع الشكل واللون المحددين.');
    const checkout=sha(JSON.stringify([data.checkout,buyer,p.id,name,city,size,color,shape]));
    const {id,item,price,delivery,delivery_pending}=await one(`INSERT INTO @orders(id,store,product,buyer,item,name,city,size,color,price,delivery,status,created,checkout,delivery_pending,shop_name,shape)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,5,?,?,?,?,?)
      ON CONFLICT(checkout) DO UPDATE SET checkout=excluded.checkout RETURNING id,item,price,delivery,delivery_pending`,
    randomBytes(6).toString('hex').toUpperCase(),p.store,p.id,buyer,p.name,name,city,size,color,p.price,deliveryPending?0:shipping[city],Date.now(),checkout,Number(deliveryPending),store.name,shape);
    const message=[
      `مرحبًا، أودّ طلب هذه القطعة من ${store.name} عبر رونق.`,
      '',
      `رقم الطلب: #${id}`,
      `الصنف: ${categories[p.category] ?? p.category}`,
      `القطعة: ${item}`,
      `رقم المنتج: #${p.id}`,
      ...(shape?['الشكل: '+shape]:[]),
      ...(size?[`المقاس: ${size}`]:[]),
      ...(color?[`اللون: ${color}`]:[]),
      '',
      `اسم الزبون: ${name}`,
      `المدينة: ${city}`,
      `سعر القطعة: ${price/1000} د.ل`,
      ...(delivery_pending?['التوصيل: بالتنسيق مع التاجر. السعر أعلاه للقطعة فقط.']:[
        `التوصيل: ${delivery/1000} د.ل`,
        `الإجمالي: ${(price+delivery)/1000} د.ل`,
      ]),
    ].join('\n');
    // A validated WhatsApp handoff is intent, not proof of a sent message.
    await interest(req,res,account,p.id,true).catch(()=>console.error('Interest recording unavailable'));
    return {id,url:'https://wa.me/'+recipient+'?text='+encodeURIComponent(message)};
  }
  if (path==='/api/seller/store') {
    const store=await sellerStore(account);
    const name=clean(data.name,65);
    if (!name || !/^#[0-9a-f]{6}$/i.test(data.accent)) fail(400,'تحقق من اسم المتجر واللون.');
    const theme=['natural','editorial','minimal'].includes(data.theme)?data.theme:store.theme;
    const shipping={};
    for (const city of cities) if (data.delivery?.[city]!=='' && data.delivery?.[city]!=null) shipping[city]=money(data.delivery[city],10000);
    const whatsapp=has(data,'whatsapp')?(clean(data.whatsapp)?phoneNumber(data.whatsapp):''):store.whatsapp;
    if(!whatsapp&&account.phone.startsWith('google:'))fail(400,'أدخل رقم واتساب لاستقبال الطلبات.');
    await run('UPDATE @stores SET name=?,accent=?,story=?,logo=?,delivery=COALESCE(?,delivery),theme=?,whatsapp=? WHERE slug=?',
      name,data.accent,clean(data.story,500),photo(data.logo),has(data,'delivery')?JSON.stringify(shipping):null,theme,whatsapp,store.slug);
    return {ok:true};
  }
  if (path==='/api/seller/product') {
    const store=await sellerStore(account);
    const name=clean(data.name,90);
    if (!name || !has(categories,data.category)) fail(400,'أكمل اسم المنتج والصنف.');
    const colors=variants(data.colors);
    const hasGallery=has(data,'gallery');
    const gallery=hasGallery?productGallery(data.gallery,colors):[];
    const image=hasGallery?gallery[0]?.src ?? '':photo(data.image);
    const values=[name,data.category,money(data.price),image,JSON.stringify(variants(data.sizes)),JSON.stringify(colors),clean(data.description,650),Number(Boolean(data.hidden)),Number(Boolean(data.published))];
    if (data.id) {
      const galleryAssignment=hasGallery?',gallery=?,slides=?':'';
      if (hasGallery) values.push(JSON.stringify(gallery),slideIndex(gallery));
      if (!(await run('UPDATE @products SET name=?,category=?,price=?,image=?,sizes=?,colors=?,description=?,hidden=?,published=?'+galleryAssignment+' WHERE id=? AND store=? AND deleted=0',...values,productId(data.id),store.slug)).changes) fail(404,'المنتج غير موجود.');
    } else {
      await run('INSERT INTO @products(store,name,category,price,image,sizes,colors,description,hidden,published,gallery,slides) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',store.slug,...values,JSON.stringify(gallery),slideIndex(gallery));
    }
    return {ok:true};
  }
  if(path==='/api/seller/delete'){
    const store=await sellerStore(account);
    const changed=await run('UPDATE @products SET deleted=1,hidden=1,published=0 WHERE id=? AND store=? AND deleted=0',productId(data.id),store.slug);
    if(!changed.changes) fail(404,'المنتج غير موجود.');
    return {ok:true};
  }
  if(path==='/api/seller/receive'){
    const store=await sellerStore(account);
    await limit('receive:'+store.slug,60,600000);
    const id=clean(data.id,32).replace(/^#/,'').toUpperCase();
    const changed=await run('UPDATE @orders SET status=1 WHERE id=? AND store=? AND status=5 AND created>? AND product IN (SELECT id FROM @products WHERE '+visible+')',id,store.slug,Date.now()-week);
    if(!changed.changes) fail(409,'تحقق من رقم الطلب وتوفر المنتج. تنتهي المسودة بعد أسبوع أو عند تأكيدها.');
    return {ok:true};
  }
  if (path==='/api/seller/order') {
    const store=await sellerStore(account);
    const order=await one('SELECT status,delivery_pending FROM @orders WHERE id=? AND store=?',clean(data.id),store.slug);
    if (!order) fail(404,'الطلب غير موجود.');
    const next=Number(data.status);
    const allowed=[[1,4],[2,4],[3,4],[4],[]];
    if (!allowed[order.status]?.includes(next)) fail(409,'أكد الطلب قبل تسليمه للمندوب.');
    const finalize=next===3 && order.delivery_pending;
    if(finalize && !/^\d+(?:[.]\d{1,3})?$/.test(String(data.delivery??''))) fail(400,'أدخل تكلفة التوصيل المتفق عليها.');
    const fields=finalize?',delivery=?,delivery_pending=0':'';
    const changed=await run('UPDATE @orders SET status=?'+fields+' WHERE id=? AND store=? AND status=?',next,...(finalize?[money(data.delivery,10000)]:[]),data.id,store.slug,order.status);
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
    const url=new URL(req.url,'http://localhost');
    let path=url.pathname;
    if(req.method==='POST'&&path==='/api/admin'){
      const op=url.searchParams.get('op');
      if(['login','code','logout','moderate'].includes(op))path+='/'+op;
    }
    try { await prepareDatabase(); }
    catch (error) {
      const diagnostic=databaseFailureCode(error);
      console.error('RUNAQ database startup',diagnostic,error.code ?? error.name);
      res.statusCode=503;
      res.end(JSON.stringify({error:'تعذّر الاتصال بقاعدة بيانات رونق مؤقتًا.',diagnostic}));
      return;
    }
    if(req.method==='GET'&&path==='/api/photo'){
      const id=productId(new URL(req.url,'http://localhost').searchParams.get('id'));
      const image=await publicPhoto(id,Number(new URL(req.url,'http://localhost').searchParams.get('slot')));
      res.setHeader('Content-Type',image.type);
      res.setHeader('Cache-Control','public, max-age=0, must-revalidate');
      return res.end(image.bytes);
    }
    const result=await api(req,res,path,defer);
    if(req.method==='POST'&&['/api/seller/store','/api/seller/product','/api/seller/delete','/api/admin/moderate'].includes(path)){snapshot=null;photos.clear();}
    res.statusCode=path==='/api/reset/request'?202:200;
    res.end(JSON.stringify(result));
  } catch (error) {
    res.statusCode=error instanceof HttpError?error.status:500;
    if (res.statusCode===500) console.error('RUNAQ API error',error.code ?? error.name);
    res.end(JSON.stringify({error:res.statusCode===500?'حدث خلل. حاول مرة أخرى.':error.message}));
  }
}
