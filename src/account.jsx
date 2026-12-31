import React, { useEffect, useState } from 'react';
import { ArrowLeft, Store, LockKeyhole, ChartColumn, Clipboard, ExternalLink, Eye, EyeOff, FileText, LogOut, Package, Plus, RefreshCw, Settings2, ShoppingBag, UserRound } from 'lucide-react';
import { asciiDigits, localPhone } from '../phone.mjs';
import { MAX_PHOTO_LENGTH, MAX_PRODUCT_PHOTOS, variants } from '../product-options.mjs';
import { categories, cities, statuses } from '../catalog.mjs';
import { api, Brand, Busy, Empty, ErrorText, formatPrice, Notice, PhoneField, useData } from './ui.jsx';

function nextPath(params,fallback) {
  const target=params.get('next')||'';
  return target.startsWith('/')&&!target.startsWith('//')&&!target.includes('\\')?target:fallback;
}
function AuthShell({title,subtitle,children}) {
  return <section className="wrap auth-page">
    <div className="auth-art"><div><Brand/><p>متاجر ليبية، أقرب إليك.</p></div></div>
    <div className="panel auth-panel"><h1>{title}</h1>{subtitle&&<p className="subtle">{subtitle}</p>}{children}</div>
  </section>;
}
function PasswordField({label='كلمة المرور', name='password', newPassword=false}) {
  const [visible,setVisible]=useState(false);
  return <label className="field">{label}<span className="password-field">
    <input name={name} required minLength={8} maxLength={128} type={visible?'text':'password'} autoComplete={newPassword?'new-password':'current-password'}/>
    <button type="button" className="icon-button" aria-label={visible?'أخفِ كلمة المرور':'أظهر كلمة المرور'} onClick={()=>setVisible(!visible)}>{visible?<EyeOff size={18}/>:<Eye size={18}/>}</button>
  </span></label>;
}
const values = e => Object.fromEntries(new FormData(e.currentTarget));
function useAction() {
  const [error,setError]=useState('');
  const [pending,setPending]=useState(false);
  async function action(fn) {
    setError('');setPending(true);
    try {await fn();}
    catch(e){setError(e.message);}
    finally{setPending(false);}
  }
  return {error,pending,action,clearError:()=>setError('')};
}
function Verification({phone,role,pending,action}){
  const [until,setUntil]=useState(0);
  const [left,setLeft]=useState(0);
  useEffect(()=>{
    if(!until)return;
    const timer=setInterval(()=>{
      const seconds=Math.max(0,Math.ceil((until-Date.now())/1000));
      setLeft(seconds);
      if(!seconds) clearInterval(timer);
    },250);
    return ()=>clearInterval(timer);
  },[until]);
  return <>
    <button type="button" className="button secondary" disabled={pending||left>0||phone.length!==9}
      onClick={()=>action(async()=>{
        const start=Date.now();
        await api(role==='admin'?'/admin?op=code':'/signup-code',{phone,role});
        setUntil(start+30000);setLeft(Math.ceil((start+30000-Date.now())/1000));
      })}>{left>0?'إعادة الإرسال بعد '+left+' ثانية':until?'أعد إرسال الرمز':'أرسل رمز واتساب'}</button>
    <label className="field">رمز التحقق من واتساب<input key={until} name="code" dir="ltr" autoComplete="one-time-code" inputMode="numeric" required pattern="[0-9٠-٩۰-۹]{6}" maxLength={6}/></label>
  </>;
}

export function Admin(){
  const [phone,setPhone]=useState('');
  const {pending,error,action}=useAction();
  const {data,reload,error:failure}=useData('/admin');
  const [query,setQuery]=useState('');
  useEffect(()=>{
    const timer=setInterval(reload,60000);
    return ()=>clearInterval(timer);
  },[reload]);
  if(!data&&!failure) return <Busy message="جارٍ التحميل…"/>;
  if(!data) return <AuthShell title="إدارة رونق" subtitle="الدخول برقم المالك المعتمد">
    <form className="form" onSubmit={event=>{
      event.preventDefault();const {code}=values(event);
      action(async()=>{await api('/admin?op=login',{phone,code});reload();});
    }}>
      <PhoneField value={phone} onChange={setPhone}/>
      <Verification key={phone} {...{phone,pending,action}} role="admin"/>
      <ErrorText>{error||(failure!=='سجّل دخول الإدارة.'?failure:'')}</ErrorText>
      <button className="button" disabled={pending}>دخول الإدارة</button>
    </form></AuthShell>;
  function toggle(kind,id,name,blocked){
    const label=blocked?'إعادة العرض':'إيقاف العرض';
    return <button className="button secondary" disabled={pending} onClick={()=>{
      if(window.confirm(label+' — '+name+'؟')) action(async()=>{
        await api('/admin?op=moderate',{kind,id,block:!blocked});reload();
      });
    }}>{label}</button>;
  }
  return <div className="wrap page">
    <div className="section-head"><h1>إدارة رونق</h1><button className="button secondary" onClick={()=>action(async()=>{await api('/admin?op=logout',{});setPhone('');reload();})}>خروج</button></div>
    <p>{data.shops.length} متجر · {data.products.length} منتج</p>
    <label className="field">بحث في المتاجر والمنتجات<input type="search" value={query} onChange={e=>setQuery(e.target.value)}/></label>
    <ErrorText>{error}</ErrorText>
    {data.shops.map(shop=>{
      const items=data.products.filter(p=>p.store===shop.slug&&(shop.name.includes(query)||p.name.includes(query)));
      if(!items.length&&!shop.name.includes(query)) return null;
      return <section key={shop.slug} className="panel section">
        <div className="section-head"><h2>{shop.name}{shop.suspended?' · موقوف':''}</h2>{toggle('store',shop.slug,shop.name,shop.suspended)}</div>
        {items.map(p=><div className="section-head" key={p.id}><p>{p.name} · {p.blocked?'موقوف':p.hidden?'مخفي':p.published?'منشور':'في المتجر فقط'}</p>{toggle('product',p.id,p.name,p.blocked)}</div>)}
      </section>;
    })}
  </div>;
}
let googleLibrary;
function GoogleSignIn({onToken}){
  const [status,setStatus]=useState('loading');
  const target=React.useRef(null);
  const handle=React.useRef(onToken);
  handle.current=onToken;
  useEffect(()=>{
    let live=true;
    async function render(){
      const config=await api('/google-config');
      if(!live)return;
      if(!config.enabled)throw Error();
      googleLibrary??=new Promise((resolve,reject)=>{
        const script=document.createElement('script');
        script.src='https://accounts.google.com/gsi/client';
        script.async=true;
        script.onload=resolve;script.onerror=reject;
        document.head.append(script);
      });
      await googleLibrary;
      if(!live)return;
      const gis=window.google.accounts.id;
      gis.initialize({client_id:config.clientId,nonce:config.nonce,auto_select:false,
        callback:response=>{if(live)handle.current(response.credential);}});
      gis.renderButton(target.current,{theme:'outline',size:'large',shape:'pill',locale:'ar',text:'continue_with',width:Math.min(target.current.clientWidth,400)});
      setStatus('ready');
    }
    const timeout=setTimeout(()=>{if(live)setStatus('failed');},12000);
    render().catch(()=>{googleLibrary=undefined;if(live)setStatus('failed');}).finally(()=>clearTimeout(timeout));
    return ()=>{live=false;clearTimeout(timeout);};
  },[]);
  return <>
    <div ref={target} style={{display:'grid',justifyItems:'center',minWidth:0}}/>
    {status==='loading'&&<span role="status">جارٍ تحميل Google…</span>}
    {status==='failed'&&<button type="button" className="text-link" onClick={()=>window.location.reload()}>تعذّر تحميل Google، أعد المحاولة</button>}
  </>;
}
const phoneAuthVisible=false;
export function Auth(props){
  return phoneAuthVisible?<PhoneAuth key={props.params.toString()} {...props}/>:<GoogleAccess {...props}/>;
}

function RoleSwitch({role,pending,Link,go}){
  const start=React.useRef(null);
  const href=id=>window.location.pathname+'?role='+id;
  function swipe(e){
    const point=start.current;
    start.current=null;
    if(!point||pending)return;
    const touch=e.changedTouches[0];
    const dx=touch.clientX-point.clientX;
    if(Math.abs(dx)<28||Math.abs(dx)<1.4*Math.abs(touch.clientY-point.clientY))return;
    if(e.cancelable)e.preventDefault();
    const target=dx<0?'seller':'buyer';
    if(target!==role)go(href(target),true);
  }
  return <nav className="rq-roles" data-role={role} aria-label="نوع الحساب"
    onTouchStart={e=>{start.current=e.touches.length===1?e.touches[0]:null;}}
    onTouchCancel={()=>{start.current=null;}} onTouchEnd={swipe}>
    {[['buyer','زبون',ShoppingBag],['seller','تاجر',Store]].map(([id,title,Icon])=>
      <Link key={id} to={href(id)} preserveScroll aria-current={id===role?'page':undefined}
        onClick={e=>{if(pending||id===role)e.preventDefault();}}>
        <Icon size={19} strokeWidth={1.8}/>{title}
      </Link>)}
  </nav>;
}

function GoogleAccess({params,setAccount,go,Link}){
  const role=params.get('role')==='seller'?'seller':'buyer';
  const seller=role==='seller';
  const [token,setToken]=useState('');
  const [whatsapp,setWhatsapp]=useState('');
  const {pending,error,action,clearError}=useAction();
  React.useLayoutEffect(()=>{
    setToken('');setWhatsapp('');clearError();
  },[role]);
  const next=nextPath(params,seller?'/dashboard':'/account');
  const login=(credential,shop)=>action(async()=>{
    const result=await api('/google-login',{role,credential,create:true,shop,whatsapp});
    if(result.needsShop){setToken(credential);return;}
    if(!result.account)throw Error('تعذّر تسجيل الدخول. حاول مرة أخرى.');
    setAccount(result.account);
    go(next);
  });
  return <section className="rq-access">
    <div className="rq-card">
      <div className="rq-silk">
        <Brand/>
      </div>
      <div className="rq-content">
        <h1>{token?'أكمل بيانات متجرك':'أهلاً بك في رونق'}</h1>
        {token?<p>يستقبل متجرك الطلبات على هذا الرقم.</p>:
          <p className="rq-caption" aria-live="polite">
            <span aria-hidden={seller}>تابع مشترياتك وفواتيرك ومتاجرك المفضلة.</span>
            <span aria-hidden={!seller}>أدر متجرك وطلباتك أو افتح متجرًا جديدًا.</span>
          </p>}
        {token?<form className="form" onSubmit={e=>{e.preventDefault();login(token,values(e).shop);}}>
          <label className="field">اسم المتجر<input name="shop" required pattern=".*[^ ].*" maxLength={65}/></label>
          <PhoneField name="whatsapp" label="واتساب الطلبات" value={whatsapp} onChange={setWhatsapp}/>
          <button className="button" disabled={pending}>{pending?'جارٍ إنشاء المتجر…':'افتح متجري'}<ArrowLeft size={18}/></button>
          <button type="button" className="text-link" disabled={pending} onClick={()=>{setToken('');setWhatsapp('');clearError();}}>رجوع</button>
        </form>:<>
          <RoleSwitch {...{role,pending,Link,go}}/>
          <div className="rq-google" inert={pending}><GoogleSignIn onToken={credential=>login(credential)}/></div>
          <small role="status"><LockKeyhole size={14}/>{pending?'جارٍ تسجيل الدخول…':'للدخول أو إنشاء حساب جديد'}</small>
        </>}
        <ErrorText>{error}</ErrorText>
      </div>
    </div>
  </section>;
}

function PhoneAuth({params,setAccount,go,Link,verification}) {
  const role=params.get('role')==='seller'?'seller':'buyer';
  const signup=params.get('mode')==='signup';
  const [phone,setPhone]=useState('');
  const {error,pending,action}=useAction();
  const next=nextPath(params,role==='seller'?'/dashboard':'/account');
  const suffix='&next='+encodeURIComponent(next);
  const mode=signup?'signup':'login';
  const [googleToken,setGoogleToken]=useState('');
  const googleLogin=credential=>action(async()=>{
    const result=await api('/google-login',{role,credential});
    if(result.needsLink){setGoogleToken(credential);return;}
    setAccount(result.account);go(next);
  });
  function submit(e) {
    e.preventDefault();const data=values(e);
    action(async()=>{
      const r=await api('/'+mode,{...data,role,googleToken,remember:signup||data.remember==='on'});
      setAccount(r.account);
      go(next);
    });
  }
  return <AuthShell title={signup?(role==='seller'?'افتح متجرك':'أنشئ حسابك'):'تسجيل الدخول'} subtitle={role==='seller'?'حساب التاجر في رونق.':'تصفّح مشترياتك وفواتيرك وتابع التجّار.'}>
    <div className="segmented"><Link className={role==='buyer'?'selected':''} to={'/auth?role=buyer&mode='+mode}>حساب الزبون</Link><Link className={role==='seller'?'selected':''} to={'/auth?role=seller&mode='+mode}>حساب التاجر</Link></div>
    {googleToken?<div className="form">
      <Notice>{signup?'أكمل بيانات الحساب لربطه بحساب Google.':'أدخل رقم الهاتف وكلمة المرور مرة واحدة لربط حسابك بحساب Google.'}</Notice>
      <button type="button" className="text-link" onClick={()=>setGoogleToken('')}>إلغاء الربط</button>
    </div>:<GoogleSignIn onToken={googleLogin}/>}
    <form className="form" onSubmit={submit}>
      {signup&&<label className="field">اسمك<input name="display" autoComplete="name" required maxLength={65}/></label>}
      {signup&&role==='seller'&&<label className="field">اسم المتجر<input name="shop" required maxLength={65}/></label>}
      <PhoneField value={phone} onChange={setPhone}/>
      <PasswordField newPassword={signup}/>
      {signup&&verification&&<Verification key={phone} {...{phone,role,pending,action}}/>}
      {!signup&&verification&&<Link className="text-link forgot-password" to={'/reset-password?role='+role+suffix}>نسيت كلمة المرور؟</Link>}
      {!signup&&<label className="check"><input type="checkbox" name="remember" defaultChecked/>ابقني مسجّل الدخول على هذا الجهاز</label>}
      <ErrorText>{error}</ErrorText>
      <button className="button" disabled={pending}>{pending?'لحظة…':googleToken?(signup?'إنشاء الحساب وربطه':'ربط الحساب والدخول'):signup?'إنشاء الحساب':'دخول'}<ArrowLeft size={17}/></button>
      <Link className="text-link" to={'/auth?role='+role+'&mode='+(signup?'login':'signup')+suffix}>{signup?'عندك حساب؟ سجّل الدخول':'أول مرة؟ أنشئ حسابك'}</Link>
    </form>
  </AuthShell>;
}
export function Reset(props){
  return phoneAuthVisible?<PhoneReset key={props.params.toString()} {...props}/>:<GoogleAccess {...props}/>;
}
function PhoneReset({params,Link}) {
  const role=params.get('role')==='seller'?'seller':'buyer';
  const [step,setStep]=useState('phone');
  const [phone,setPhone]=useState('');
  const [challenge,setChallenge]=useState('');
  const [grant,setGrant]=useState('');
  const [deadline,setDeadline]=useState(0);
  const [left,setLeft]=useState(0);
  const {error,pending,action}=useAction();
  const login='/auth?role='+role+'&next='+encodeURIComponent(nextPath(params,role==='seller'?'/dashboard':'/account'));
  useEffect(()=>{
    if(step!=='code'||!deadline) return;
    const tick=()=>{
      const seconds=Math.max(0,Math.ceil((deadline-Date.now())/1000));
      setLeft(seconds);
      if(!seconds) clearInterval(timer);
    };
    const timer=setInterval(tick,250);
    tick();
    return ()=>clearInterval(timer);
  },[step,deadline]);
  function send() {
    action(async()=>{
      const res=await api('/reset/request',{role,phone});
      const remaining=Math.max(0,res.expiresAt-res.serverTime);
      setLeft(Math.ceil(remaining/1000));
      setDeadline(Date.now()+remaining);
      setChallenge(res.challenge);
      setStep('code');
    });
  }
  function submit(e) {
    e.preventDefault();
    if(pending) return;
    if(step==='phone'){send();return;}
    const {code,password,confirmation}=values(e);
    action(async()=>{
      if(step==='code'){
        if(!left) return;
        const res=await api('/reset/complete',{role,phone,challenge,code,phase:'verify'});
        setGrant(res.grant);
        setChallenge('');
        setStep('password');
        return;
      }
      if(password!==confirmation) throw new Error('كلمتا المرور غير متطابقتين.');
      await api('/reset/complete',{role,phone,grant,password});
      setGrant('');
      setStep('done');
    });
  }
  function restart(){
    action(async()=>{setGrant('');setChallenge('');setDeadline(0);setStep('phone');});
  }
  return <AuthShell title="استعادة كلمة المرور" subtitle={role==='seller'?'حساب التاجر':'حساب الزبون'}>
    {step==='done'?<Notice>تم تغيير كلمة المرور وتسجيل الخروج من كل الأجهزة.</Notice>:
    <form className="form" onSubmit={submit}>
      {step==='phone'&&<><PhoneField value={phone} onChange={v=>{if(!pending)setPhone(v);}}/><p className="subtle">أدخل رقم واتساب المسجّل في حسابك. لا تشارك رمز التحقق مع أي شخص.</p></>}
      {step==='code'&&<>
        <p>إذا كان الرقم مرتبطا بحساب، سيصلك رمز واتساب من 6 أرقام. أدخله هنا في نفس الصفحة.</p>
        <label className="field">رمز التحقق<input key={challenge} name="code" autoFocus inputMode="numeric" autoComplete="one-time-code" dir="ltr" pattern="[0-9٠-٩۰-۹]{6}" required maxLength={6} disabled={!left}/></label>
        {left?<p role="timer">الوقت المتبقي <bdi>00:{String(left).padStart(2,'0')}</bdi></p>:<p role="status">انتهت صلاحية الرمز. يمكنك طلب رمز جديد.</p>}
      </>}
      {step==='password'&&<>
        <Notice>تم التحقق. لديك 5 دقائق لتعيين كلمة المرور.</Notice>
        <PasswordField label="كلمة المرور الجديدة" newPassword/>
        <PasswordField label="تأكيد كلمة المرور" name="confirmation" newPassword/>
      </>}
      <ErrorText>{error}</ErrorText>
      <button className="button" disabled={pending||(step==='code'&&!left)}>{pending?'لحظة…':step==='phone'?'أرسل رمز واتساب':step==='code'?'تحقق من الرمز':'احفظ كلمة المرور'}</button>
      {step!=='phone'&&<div className="inline">
        {step==='code'&&<button type="button" className="button secondary" onClick={send} disabled={pending||left>0}>طلب رمز جديد</button>}
        <button type="button" className="plain" disabled={pending} onClick={restart}>{step==='code'?'تغيير الرقم':'البدء من جديد'}</button>
      </div>}
    </form>}
    <Link className="text-link" to={login}>العودة لتسجيل الدخول <ArrowLeft size={16}/></Link>
  </AuthShell>;
}
function SignOut({account,setAccount,go}) {
  const {error,pending,action}=useAction();
  return <div><button className="button secondary" disabled={pending} onClick={()=>action(async()=>{await api('/logout',{});setAccount(null);go('/');})}><LogOut size={16}/>خروج</button><ErrorText>{error}</ErrorText></div>;
}
function OrderRows({orders,children}) {
  return orders.length?<div className="orders">{orders.map(o=><article key={o.id} className="order panel">
    <div><span className="subtle"><bdi>#{o.id}</bdi> · {new Date(o.created).toLocaleDateString('ar-LY')}</span><h3>{o.item}</h3><p>{o.name} · {o.city}{o.shape?' · '+o.shape:''}{o.size?' · '+o.size:''}{o.color?' · '+o.color:''}</p></div>
    <div><span className="status">{statuses[o.status]}</span><p>{o.delivery_pending?'سعر القطعة '+formatPrice(o.price):formatPrice(o.price+o.delivery)}</p>{o.delivery_pending&&<small>التوصيل بالتنسيق مع التاجر</small>}</div>
    {children?.(o)}
  </article>)}</div>:<Empty>لا توجد طلبات هنا حاليًا.</Empty>;
}
export function Account(props) {
  const {account,Link}=props;
  const buyer=useData(account?.role==='buyer'?'/buyer':null);
  const [tab,setTab]=useState('orders');
  const [invoice,setInvoice]=useState(null);
  if (account===undefined) return <div className="wrap page"><Busy message="جارٍ تحميل حسابك…"/></div>;
  if (!account&&!phoneAuthVisible) return <GoogleAccess {...props}/>;
  if (!account) return <AuthShell title="حسابي" subtitle="سجّل دخولك لتشوف مشترياتك وفواتيرك وحسابات التجّار اللي تتابعها."><div className="form"><Link to="/auth" className="button">سجّل الدخول</Link><Link to="/auth?mode=signup" className="button secondary">إنشاء حساب</Link></div></AuthShell>;
  return <div className="wrap page account-page">
    <div className="section-head page-head"><div><h1>حسابي</h1><p>أهلاً {account.display}</p></div><SignOut {...props}/></div>
    {account.role==='seller'?<Link to="/dashboard" className="button">لوحة التاجر <ArrowLeft size={16}/></Link>:<>
      <div className="segmented account-tabs">{[['orders','مشترياتي'],['invoices','فواتيري'],['follows','التجّار الذين أتابعهم']].map(([key,label])=><button key={key} className={key===tab?'selected':''} onClick={()=>{setTab(key);setInvoice(null);buyer.reload();}}>{label}</button>)}</div>
      {!buyer.data?<Busy error={buyer.error}/>:tab==='follows'?(buyer.data.follows.length?<div className="account-follows">{buyer.data.follows.map(s=><Link className="panel" key={s.slug} to={'/merchant/'+s.slug}><span className="follow-logo">{s.logo?<img src={s.logo} alt=""/>:<UserRound size={22}/>}</span><span><strong>{s.name}</strong><br/>{s.display}</span><ArrowLeft size={16}/></Link>)}</div>:<Empty>الحسابات التي تتابعها ستظهر هنا.</Empty>):tab==='invoices'&&invoice?<section className="panel invoice">
        <h2>فاتورة الطلب</h2><h3>{invoice.shop_name||invoice.store}</h3>
        <p>تاريخ الطلب {new Date(invoice.created).toLocaleDateString('ar-LY',{timeZone:'Africa/Tripoli'})} · تم التحصيل</p>
        <p>{invoice.name} · {invoice.city}</p>
        <p>{[invoice.shape,invoice.color,invoice.size].filter(Boolean).join(' · ')}</p><p><bdi>#{invoice.id}</bdi></p><p>{invoice.item} — {formatPrice(invoice.price)}</p><p>التوصيل — {invoice.delivery_pending?'بالتنسيق مع التاجر':formatPrice(invoice.delivery)}</p>{!invoice.delivery_pending&&<p><strong>الإجمالي {formatPrice(invoice.price+invoice.delivery)}</strong></p>}
        <div className="inline no-print"><button className="button" onClick={()=>print()}>طباعة الفاتورة</button><button className="button secondary" onClick={()=>setInvoice(null)}>كل الفواتير</button></div>
      </section>:<OrderRows orders={tab==='invoices'?buyer.data.orders.filter(o=>o.status===3):buyer.data.orders}>{tab==='invoices'?o=><button className="button secondary" onClick={()=>setInvoice(o)}><FileText size={16}/>عرض الفاتورة</button>:null}</OrderRows>}
    </>}
  </div>;
}
function validatePhoto(file) {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error('اختر صورة JPG أو PNG أو WEBP.');
  if (file.size>15*1024*1024) throw new Error('اختر صورة أصغر من 15 ميغابايت.');
}
async function encodePhoto(file,position) {
  validatePhoto(file);
  const bitmap=await createImageBitmap(file);
  const canvas=document.createElement('canvas');
  try {
    const {width,height}=bitmap;
    const side=Math.min(width,height);
    const crop=position!==undefined;
    const sourceWidth=crop?side:width;
    const sourceHeight=crop?side:height;
    const scale=Math.min(1,650/Math.max(sourceWidth,sourceHeight));
    canvas.width=Math.max(1,Math.round(sourceWidth*scale));
    canvas.height=Math.max(1,Math.round(sourceHeight*scale));
    const offset=(position ?? 0)/100;
    canvas.getContext('2d').drawImage(bitmap,(width-sourceWidth)*offset,(height-sourceHeight)*offset,
      sourceWidth,sourceHeight,0,0,canvas.width,canvas.height);
  } finally {
    bitmap.close();
  }
  const encoded=canvas.toDataURL('image/webp',.74);
  if (encoded.length>MAX_PHOTO_LENGTH) throw new Error('الصورة كبيرة. جرّب صورة أصغر.');
  return encoded;
}

function PhotoField({value,setValue,label,onBusy}) {
  const [error,setError]=useState('');
  const [loading,setLoading]=useState(false);
  async function upload(e) {
    const file=e.target.files?.[0];
    e.target.value='';
    if (!file) return;
    setError('');
    setLoading(true);
    onBusy(true);
    try {setValue(await encodePhoto(file));}
    catch(e) {setError(e.message);}
    finally {setLoading(false);onBusy(false);}
  }
  return <div className="form photo-field" aria-busy={loading}>
    <label className="field">{label}<input type="file" accept="image/jpeg,image/png,image/webp" onChange={upload} disabled={loading}/></label>
    <label className="field">أو رابط الشعار<input type="url" dir="ltr" placeholder="https://" value={value.startsWith('https:')?value:''} onChange={e=>setValue(e.target.value)} disabled={loading}/></label>
    {value&&<button type="button" className="plain" disabled={loading} onClick={()=>setValue('')}>إزالة الشعار</button>}
    <ErrorText>{error}</ErrorText>
  </div>;
}

function PhotoCrop({file,remaining,onConfirm,onSkip}) {
  const [preview,setPreview]=useState('');
  const [shape,setShape]=useState(null);
  const [position,setPosition]=useState(50);
  const [pending,setPending]=useState(false);
  const [error,setError]=useState('');
  useEffect(()=>{
    const source=URL.createObjectURL(file);
    setPreview(source);
    return ()=>URL.revokeObjectURL(source);
  },[file]);
  async function confirm() {
    setPending(true);
    setError('');
    try {onConfirm(await encodePhoto(file,position));}
    catch {setError('تعذّر تجهيز الصورة. جرّب صورة أخرى.');}
    finally {setPending(false);}
  }
  const vertical=shape==='vertical';
  const positions=vertical?['أعلى','منتصف','أسفل']:['يسار','منتصف','يمين'];
  return <div className="photo-crop" role="group" aria-label="اقتصاص صورة المنتج">
    <div><strong>اضبط الصورة قبل إضافتها</strong>{remaining>1&&<small className="subtle"> · {remaining} صور بانتظار المعاينة</small>}</div>
    <div className="photo-crop-preview">{preview&&<img src={preview} alt="معاينة الصورة المربعة"
      style={{objectPosition:vertical?`50% ${position}%`:`${position}% 50%`}}
      onLoad={({currentTarget:img})=>setShape(img.naturalWidth===img.naturalHeight?'square':img.naturalWidth<img.naturalHeight?'vertical':'horizontal')}
      onError={()=>setError('تعذّر فتح الصورة. اختر صورة أخرى.')}/>}</div>
    {shape&&shape!=='square'&&<>
      <div className="photo-crop-positions" dir={vertical?'rtl':'ltr'}>
        {positions.map((label,index)=><button key={label} type="button" className="button secondary"
          aria-pressed={position===index*50} disabled={pending} onClick={()=>setPosition(index*50)}>{label}</button>)}
      </div>
      <label className="field">ضبط موضع الصورة
        <input type="range" dir="ltr" min="0" max="100" value={position} disabled={pending}
          onChange={e=>setPosition(e.target.valueAsNumber)}/>
      </label>
    </>}
    <ErrorText>{error}</ErrorText>
    <div className="inline">
      <button type="button" className="button" onClick={confirm} disabled={pending||!shape}>اعتمد القص</button>
      <button type="button" className="button secondary" onClick={onSkip} disabled={pending}>تخطّ الصورة</button>
    </div>
  </div>;
}

function ProductGalleryField({gallery,setGallery,colors,setLoading,pending}) {
  const [error,setError]=useState('');
  const [url,setUrl]=useState('');
  const [files,setFiles]=useState([]);
  function appendPhotos(sources) {
    setGallery(previous=>{
      const unique=[...new Set(sources)].filter(src=>!previous.some(photo=>photo.src===src));
      return [...previous,...unique.map(src=>({src,color:''}))].slice(0,MAX_PRODUCT_PHOTOS);
    });
  }
  function upload(e) {
    const files=Array.from(e.target.files);
    e.target.value='';
    if (!files.length) return;
    setError('');
    if (files.length+gallery.length>MAX_PRODUCT_PHOTOS) {setError('أضف حتى 6 صور للمنتج.');return;}
    try {
      files.forEach(validatePhoto);
      setFiles(files);
      setLoading(true);
    } catch(e) {setError(e.message);}
  }
  function nextPhoto(source) {
    if (source) appendPhotos([source]);
    setFiles(files.slice(1));
    if (files.length===1) setLoading(false);
  }
  function addUrl() {
    setError('');
    try {
      const parsed=new URL(url.trim());
      if (parsed.protocol!=='https:' || parsed.username || parsed.password || parsed.href.length>600) throw new Error();
      if (gallery.some(photo=>photo.src===parsed.href)) {setError('هذه الصورة مضافة بالفعل.');return;}
      appendPhotos([parsed.href]);
      setUrl('');
    } catch {setError('أدخل رابط صورة يبدأ بـ https://.');}
  }
  const change=(index,alter)=>setGallery(items=>alter(items,index));
  return <fieldset className="gallery-field" disabled={pending}>
    <legend>صور المنتج</legend>
    <p className="subtle">أضف حتى 6 صور. اختر الصورة الرئيسية ورتّب البقية. يمكنك تحديد الشكل واللون لكل صورة.</p>
    {gallery.length>0&&<div className="gallery-editor">{gallery.map((photo,index)=><div className="gallery-entry" key={photo.src}>
      <img src={photo.src} alt={index===0?'معاينة الغلاف':'معاينة الصورة'}/>
      <label className="field">الشكل (اختياري)<input maxLength={45} placeholder="مثلا دائري" value={photo.shape||''} onChange={e=>{
        const shape=e.target.value;
        change(index,(items,i)=>items.map((item,n)=>i===n?{...item,shape}:item));
      }}/></label>
      {colors.length>0&&<label className="field">لون الصورة
        <select value={colors.includes(photo.color)?photo.color:''} onChange={e=>{
          const color=e.target.value;
          change(index,(items,i)=>items.map((item,n)=>i===n?{...item,color}:item));
        }}><option value="">كل الألوان</option>{colors.map(color=><option key={color}>{color}</option>)}</select>
      </label>}
      <div className="gallery-actions">
        <span>صورة {index+1}</span>
        {[-1,1].map(step=>gallery[index+step]&&<button key={step} type="button" className="plain" onClick={()=>change(index,(items,i)=>{
          const sorted=[...items];
          sorted.splice(i+step,0,...sorted.splice(i,1));
          return sorted;
        })}>{step<0?'تقديم':'تأخير'}</button>)}
        {index===0?<small>الرئيسية</small>:<button type="button" className="plain" onClick={()=>change(index,(items,i)=>[items[i],...items.filter((_,n)=>n!==i)])}>اجعلها الرئيسية</button>}
        <button type="button" className="plain" onClick={()=>change(index,(items,i)=>items.filter((_,n)=>n!==i))}>إزالة</button>
      </div>
    </div>)}</div>}
    {files.length>0?<PhotoCrop key={files.length} file={files[0]} remaining={files.length} onConfirm={nextPhoto} onSkip={()=>nextPhoto()}/>:gallery.length<MAX_PRODUCT_PHOTOS&&<>
      <label className="field">ارفع صورًا<input type="file" multiple accept="image/jpeg,image/png,image/webp" onChange={upload}/></label>
      <div className="gallery-url">
        <label className="field">أو أضف رابط صورة<input type="text" inputMode="url" dir="ltr" placeholder="https://" value={url}
          onChange={e=>setUrl(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();addUrl();}}}/></label>
        <button type="button" className="button secondary" onClick={addUrl} disabled={!url.trim()}>أضف الرابط</button>
      </div>
    </>}
    <ErrorText>{error}</ErrorText>
  </fieldset>;
}

function ProductEditor({id,reload,close}) {
  const state=useData(id?'/seller/product?id='+id:null);
  if (id && !state.data) return <><Busy error={state.error}/><button type="button" className="button secondary" onClick={close}>إلغاء</button></>;
  return <ProductForm product={state.data?.product} reload={reload} close={close}/>;
}

function ProductForm({product,reload,close}) {
  const [gallery,setGallery]=useState(product?.gallery ?? []);
  const [colorText,setColorText]=useState(product?.colors.join('، ') ?? '');
  const [loading,setLoading]=useState(false);
  const {error,pending,action}=useAction();
  const colors=variants(colorText);
  function submit(e) {
    e.preventDefault();const data=values(e);
    if (loading || pending) return;
    action(async()=>{
      const photos=gallery.map(photo=>({...photo,color:colors.includes(photo.color)?photo.color:''}));
      await api('/seller/product',{...data,gallery:photos,id:product?.id,hidden:data.hidden==='on',published:data.published==='on'});
      reload();close();
    });
  }
  return <section className="panel"><h2>{product?'تعديل المنتج':'أضف منتجًا'}</h2><form className="form" onSubmit={submit}>
    <label className="field">اسم المنتج<input name="name" defaultValue={product?.name} required maxLength={90}/></label>
    <div className="form-grid"><label className="field">الصنف<select name="category" defaultValue={product?.category||'fashion'}>{Object.entries(categories).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label><label className="field">السعر بالدينار الليبي<input name="price" type="number" step=".001" min="0" max="100000" defaultValue={product?product.price/1000:''} required/></label></div>
    <div className="form-grid"><label className="field">المقاسات، مفصولة بفواصل<input name="sizes" placeholder="S, M, L" defaultValue={product?.sizes.join(', ')}/></label><label className="field">الألوان، مفصولة بفواصل<input name="colors" placeholder="أخضر، أسود" value={colorText} onChange={e=>setColorText(e.target.value)} maxLength={180}/></label></div>
    <ProductGalleryField {...{gallery,setGallery,colors,setLoading,pending}}/>
    <label className="field">الوصف<textarea name="description" rows={3} maxLength={650} defaultValue={product?.description}/></label>
    <label className="check"><input name="published" type="checkbox" defaultChecked={product?Boolean(product.published):true}/>انشره في العرض الرئيسي والأقسام</label>
    <label className="check"><input name="hidden" type="checkbox" defaultChecked={Boolean(product?.hidden)}/>إخفاء المنتج من المتجر</label>
    <ErrorText>{error}</ErrorText><div className="inline"><button className="button" disabled={pending||loading}>احفظ المنتج</button><button type="button" className="button secondary" onClick={close}>إلغاء</button></div>
  </form></section>;
}
function ShopForm({store,reload}) {
  const [logo,setLogo]=useState(store.logo);
  const [storeName,setStoreName]=useState(store.name);
  const [whatsapp,setWhatsapp]=useState(localPhone(store.whatsapp));
  const [uploading,setUploading]=useState(false);
  const [accent,setAccent]=useState(store.accent);
  const [notice,setNotice]=useState('');
  const [saveAtTop,setSaveAtTop]=useState(false);
  const {error,pending,action}=useAction();
  function submit(e) {
    e.preventDefault();const data=values(e);
    if (uploading || pending) return;
    setNotice('');
    setSaveAtTop(e.nativeEvent.submitter?.value==='delivery');
    action(async()=>{
      const delivery=Object.fromEntries(cities.map(city=>[city,data['city-'+city]]));
      await api('/seller/store',{name:data.name,accent,story:data.story,logo,delivery,theme:data.theme,whatsapp});
      setNotice('تم حفظ إعدادات متجرك، بما فيها رقم واتساب وأسعار التوصيل.');
      reload();
    });
  }
  const feedback=<><ErrorText>{error}</ErrorText>{notice&&<Notice>{notice}</Notice>}</>;
  return <form className="panel form" onSubmit={submit}>
    <h2>هوية المتجر</h2>
    <div className="store-brand-preview" style={{'--shop-accent':accent}}>
      <span className="merchant-avatar">{logo?<img src={logo} alt="معاينة شعار المتجر"/>:<Package size={28}/>}</span>
      <div><small>معاينة اسم المتجر وشعاره</small><strong>{storeName || 'اسم المتجر'}</strong></div>
    </div>
    <div className="form-grid"><label className="field">اسم المتجر<input name="name" value={storeName} onChange={e=>setStoreName(e.target.value)} required maxLength={65}/></label><label className="field">لون المتجر<input type="color" value={accent} onChange={e=>setAccent(e.target.value)}/></label></div>
    <label className="field">تصميم واجهة المتجر<select name="theme" defaultValue={store.theme}><option value="natural">طبيعي</option><option value="editorial">داكن</option><option value="minimal">هادئ</option></select></label>
    <label className="field">نبذة عن المتجر<textarea name="story" rows={3} maxLength={500} defaultValue={store.story}/></label>
    <PhotoField value={logo} setValue={setLogo} label="شعار المتجر" onBusy={setUploading}/>
    <h2>استقبال الطلبات</h2>
    <PhoneField name="whatsapp" label="رقم واتساب لاستقبال الطلبات" value={whatsapp} onChange={setWhatsapp} required={store.needsWhatsapp}/>
    <p className="subtle">تُفتح رسائل الطلبات الجاهزة على هذا الرقم. {!store.needsWhatsapp&&'إذا تركته فارغًا، تُفتح على رقم تسجيل التاجر.'}</p>
    <h2>أسعار التوصيل</h2><p className="subtle">تُستخدم الأسعار المحفوظة ورقم واتساب تلقائيًا مع كل منتجاتك. اكتب 0 للتوصيل المجاني. إذا تركت كل المدن فارغة، يتفق الزبون معك على التوصيل عبر واتساب.</p>
    <button type="submit" value="delivery" disabled={pending||uploading} className="button">{pending&&saveAtTop?'جارٍ الحفظ…':'احفظ رقم واتساب وأسعار التوصيل'}</button>
    {saveAtTop&&feedback}
    <div className="city-list">{cities.map(city=><label className="field" key={city}>{city}<input type="number" step=".001" min="0" max="10000" name={'city-'+city} defaultValue={store.delivery[city]!==undefined?store.delivery[city]/1000:''}/></label>)}</div>
    {!saveAtTop&&feedback}
    <button disabled={pending||uploading} className="button">{pending&&!saveAtTop?'جارٍ الحفظ…':'احفظ الإعدادات'}</button>
  </form>;
}
export function Dashboard(props) {
  const {account,Link}=props;
  const data=useData(account?.role==='seller'?'/seller':null);
  const [tab,setTab]=useState('orders');
  const [edit,setEdit]=useState(null);
  const [filter,setFilter]=useState('');
  const [copied,setCopied]=useState(false);
  const {error,pending,action}=useAction();
  const reloadSeller=data.reload;
  useEffect(()=>{
    if (account?.role!=='seller' || tab!=='orders') return;
    const refresh=()=>{if (!document.hidden) reloadSeller();};
    const timer=setInterval(refresh,25000);
    document.addEventListener('visibilitychange',refresh);
    return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',refresh);};
  },[account?.role,tab,reloadSeller]);
  if (account===undefined) return <div className="wrap page"><Busy message="جارٍ تحميل لوحة التاجر…"/></div>;
  if (account?.role!=='seller') return <AuthShell title="لوحة التاجر"><Link className="button" to="/auth?role=seller">دخول التاجر</Link></AuthShell>;
  if (!data.data) return <div className="wrap page"><Busy error={data.error}/></div>;
  const {store,products,orders}=data.data;
  const transition=[[1,4],[2,4],[3,4],[4],[]];
  return <div className="wrap page">
    <div className="section-head page-head"><div><h1>لوحة {store.name}</h1><p>تابع الطلبات، حدّث المنتجات وخصص متجرك.</p></div><SignOut {...props}/></div>
    <div className="dashboard-actions">
      <Link className="button secondary" to={'/store/'+store.slug}><ExternalLink size={16}/>صفحة المتجر</Link>
      <button className="button secondary" onClick={()=>action(async()=>{await navigator.clipboard.writeText(new URL('/store/'+store.slug,window.location.origin).href);setCopied(true);})}><Clipboard size={16}/>{copied?'تم النسخ':'انسخ رابط المتجر'}</button>
      <button className="button" onClick={()=>{setEdit({});setTab('products');}}><Plus size={18}/>أضف منتجًا</button>
    </div>
    <div className="segmented account-tabs">{[['orders','الطلبات',ShoppingBag],['products','المنتجات',Package],['weekly','آخر ٧ أيام',ChartColumn],['store','هوية المتجر والتوصيل',Settings2]].map(([key,label,Icon])=><button key={key} className={key===tab?'selected':''} onClick={()=>{setTab(key);setEdit(null);data.reload();}}><Icon size={16}/>{label}</button>)}</div>
    <ErrorText>{error}</ErrorText>
    {tab==='orders'&&<>
      <form className="form panel" onSubmit={event=>{
        event.preventDefault();const form=event.currentTarget;const {id}=values(event);
        action(async()=>{await api('/seller/receive',{id});form.reset();setFilter('1');data.reload();});
      }}>
        <label className="field">رقم الطلب من رسالة واتساب<input name="id" dir="ltr" required placeholder="#ABC123456789" maxLength={14}/></label>
        <small>أدخل الرقم بعد استلام الرسالة. تظهر الطلبات المؤكدة هنا. تنتهي المسودة بعد ٧ أيام.</small>
        <button className="button" disabled={pending}>تأكيد استلام الطلب</button>
      </form>
      <div className="section-head"><label className="field order-filter">الحالة<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="">كل الطلبات</option>{statuses.map((s,i)=><option key={s} value={i}>{s}</option>)}</select></label><button className="button secondary" onClick={data.reload}><RefreshCw size={16}/>تحديث الطلبات</button></div>
      <OrderRows orders={orders.filter(o=>!filter||o.status===Number(filter))}>{o=>transition[o.status].length>0&&<label className="field">تغيير الحالة<select value={o.status} disabled={pending} onChange={e=>{const status=e.target.value;
        const delivery=status==='3'&&o.delivery_pending?window.prompt('تكلفة التوصيل المتفق عليها بالدينار، اكتب 0 إذا كانت مجانية'):undefined;
        if(delivery===null)return;
        action(async()=>{await api('/seller/order',{id:o.id,status,delivery:delivery===undefined?undefined:asciiDigits(delivery).trim().replace(/[٫,]/,'.')});data.reload();});}}><option value={o.status}>{statuses[o.status]}</option>{transition[o.status].map(i=><option key={i} value={i}>{statuses[i]}</option>)}</select></label>}</OrderRows>
    </>}
    {tab==='weekly'&&<WeeklyReport products={products} orders={orders} data={data.data}/>}
    {tab==='products'&&(edit?<ProductEditor key={edit.id||'new'} id={edit.id} reload={data.reload} close={()=>setEdit(null)}/>:products.length?<div className="dashboard-products">{products.map(p=><article className="panel" key={p.id}>{p.image?<img src={p.image} alt=""/>:<Package/>}<div><h3>{p.name}</h3><p>{formatPrice(p.price)} · {p.hidden?'مخفي':p.published?'منشور في السوق':'في المتجر فقط'}</p></div><div className="item-actions"><button className="button secondary" onClick={()=>setEdit({id:p.id})}>تعديل</button>
      <button className="button remove-item" disabled={pending} onClick={()=>{
        if(window.confirm('حذف «'+p.name+'» من المتجر ولوحتك؟ ستبقى الفواتير والطلبات السابقة محفوظة.')) action(async()=>{
          await api('/seller/delete',{id:p.id});data.reload();
        });
      }}>حذف المنتج</button></div></article>)}</div>:<Empty>أضف منتجك الأول ليظهر في صفحة متجرك.</Empty>)}
    {tab==='store'&&<ShopForm store={store} reload={data.reload}/>}
  </div>;
}

function WeeklyReport({products,orders,data}){
  const [period,select]=useState(0);
  const archive=data.archive??[];
  const weeks=[...new Set(archive.map(row=>row.period))];
  const date=stamp=>new Date(stamp).toLocaleDateString('ar-LY',{timeZone:'Africa/Tripoli',day:'numeric',month:'short'});
  const activity=new Map(data.weekly?.map(row=>[row.product,row]));
  const confirmed=new Map();
  for(const o of orders){
    if(o.created>data.since && [1,2,3].includes(o.status))
      confirmed.set(o.product,(confirmed.get(o.product)??0)+1);
  }
  const rows=period?archive.filter(r=>r.period===period).map(r=>({id:r.product,name:r.title,views:r.visitors,contacts:r.contacts,orders:r.confirmed})):
    products.map(p=>({id:p.id,name:p.name,views:0,contacts:0,...activity.get(p.id),orders:confirmed.get(p.id)??0}));
  rows.sort((a,b)=>b.contacts-a.contacts||b.views-a.views);
  return <section className="panel">
    <h2>تحليل اهتمام الزبائن</h2>
    <label className="field">فترة التقرير
      <select value={period} onChange={e=>select(Number(e.target.value))}>
        <option value={0}>آخر ٧ أيام · مباشر</option>
        {weeks.map(w=><option key={w} value={w}>{date(w)} – {date(w+604800000-1)}</option>)}
      </select>
    </label>
    <p className="subtle">يُحفظ تقرير الأسبوع السابق كل اثنين بتوقيت ليبيا. نحتفظ بآخر ١٢ تقريرًا.</p>
    {rows[0]?.contacts>0&&<h3>الأكثر تجهيزًا لروابط واتساب · {rows[0].name} ({rows[0].contacts})</h3>}
    <p>نحسب الزائر مرة لكل منتج. نحسب تجهيز رابط واتساب مرة لكل زائر ومنتج، ولا يؤكد إرسال الرسالة. الطلبات المؤكدة تشمل ما أكّدته أو سلّمته للمندوب أو حصّلت قيمته.</p>
    {rows.length?<div style={{overflowX:'auto',marginTop:18}}>
      <table style={{width:'100%',textAlign:'right',borderSpacing:'8px 12px'}}>
        <thead><tr><th>المنتج</th><th>زوّار</th><th>روابط واتساب</th><th>طلبات مؤكدة</th></tr></thead>
        <tbody>{rows.map(r=><tr key={r.id}><th scope="row">{r.name}</th><td>{r.views}</td><td>{r.contacts}</td><td>{r.orders}</td></tr>)}</tbody>
      </table>
    </div>:<p>أضف منتجات لمتابعة اهتمام الزبائن بها.</p>}
  </section>;
}
