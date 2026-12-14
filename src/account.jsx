import React, { useEffect, useState } from 'react';
import { ArrowLeft, Clipboard, ExternalLink, Eye, EyeOff, FileText, LogOut, Package, Plus, RefreshCw, Settings2, ShoppingBag, UserRound } from 'lucide-react';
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
  return {error,pending,action};
}
export function Auth({params,setAccount,go,Link}) {
  const role=params.get('role')==='seller'?'seller':'buyer';
  const signup=params.get('mode')==='signup';
  const [phone,setPhone]=useState('');
  const {error,pending,action}=useAction();
  const next=nextPath(params,role==='seller'?'/dashboard':'/account');
  const suffix='&next='+encodeURIComponent(next);
  const mode=signup?'signup':'login';
  function submit(e) {
    e.preventDefault();const data=values(e);
    action(async()=>{
      const r=await api('/'+mode,{...data,role});
      setAccount(r.account);
      go(next);
    });
  }
  return <AuthShell title={signup?(role==='seller'?'افتح متجرك':'أنشئ حسابك'):'تسجيل الدخول'} subtitle={role==='seller'?'حساب التاجر في رونق.':'تصفّح مشترياتك وفواتيرك وتابع التجّار.'}>
    <div className="segmented"><Link className={role==='buyer'?'selected':''} to={'/auth?role=buyer&mode='+mode}>حساب الزبون</Link><Link className={role==='seller'?'selected':''} to={'/auth?role=seller&mode='+mode}>حساب التاجر</Link></div>
    <form className="form" onSubmit={submit}>
      {signup&&<label className="field">اسمك<input name="display" autoComplete="name" required maxLength={65}/></label>}
      {signup&&role==='seller'&&<label className="field">اسم المتجر<input name="shop" required maxLength={65}/></label>}
      <PhoneField value={phone} onChange={e=>setPhone(e.target.value)}/>
      <PasswordField newPassword={signup}/>
      <ErrorText>{error}</ErrorText>
      <button className="button" disabled={pending}>{pending?'لحظة…':signup?'إنشاء الحساب':'دخول'}<ArrowLeft size={17}/></button>
      {!signup&&<Link className="text-link" to={'/reset-password?role='+role+suffix}>نسيت كلمة المرور؟</Link>}
      <Link className="text-link" to={'/auth?role='+role+'&mode='+(signup?'login':'signup')+suffix}>{signup?'عندك حساب؟ سجّل الدخول':'أول مرة؟ أنشئ حسابك'}</Link>
    </form>
  </AuthShell>;
}
export function Reset({params,Link}) {
  const role=params.get('role')==='seller'?'seller':'buyer';
  const [step,setStep]=useState('phone');
  const [phone,setPhone]=useState('');
  const [notice,setNotice]=useState('');
  const {error,pending,action}=useAction();
  const login='/auth?role='+role+'&next='+encodeURIComponent(nextPath(params,role==='seller'?'/dashboard':'/account'));
  function send() {
    action(async()=>{
      await api('/reset/request',{role,phone});
      setNotice('إذا كان الرقم مرتبطًا بحساب، يصلك رمز مكوّن من 6 أرقام على واتساب.');
      setStep('code');
    });
  }
  function submit(e) {
    e.preventDefault();
    if (step==='phone') {send();return;}
    const {code,password,confirmation}=values(e);
    action(async()=>{
      if (password!==confirmation) throw new Error('كلمتا المرور غير متطابقتين.');
      await api('/reset/complete',{role,phone,code,password});
      setNotice('تم تغيير كلمة المرور.');
      setStep('done');
    });
  }
  return <AuthShell title="استعادة كلمة المرور" subtitle={role==='seller'?'حساب التاجر':'حساب الزبون'}>
    {notice&&<Notice>{notice}</Notice>}
    {step!=='done'&&<form className="form" onSubmit={submit}>
      {step==='phone'?<PhoneField value={phone} onChange={e=>setPhone(e.target.value)}/>:<>
        <label className="field">رمز واتساب<input name="code" inputMode="numeric" autoComplete="one-time-code" dir="ltr" pattern="[0-9٠-٩۰-۹]{6}" required maxLength={6}/></label>
        <PasswordField label="كلمة المرور الجديدة" newPassword/>
        <PasswordField label="تأكيد كلمة المرور" name="confirmation" newPassword/>
      </>}
      <ErrorText>{error}</ErrorText><button className="button" disabled={pending}>{pending?'لحظة…':step==='phone'?'أرسل رمز واتساب':'احفظ كلمة المرور'}</button>
      {step==='code'&&<div className="inline"><button type="button" className="plain" onClick={send} disabled={pending}>إعادة إرسال</button><button type="button" className="plain" onClick={()=>{setStep('phone');setNotice('');}}>تغيير الرقم</button></div>}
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
    <div><span className="subtle"><bdi>#{o.id}</bdi> · {new Date(o.created).toLocaleDateString('ar-LY')}</span><h3>{o.item}</h3><p>{o.name} · {o.city}{o.size?' · '+o.size:''}{o.color?' · '+o.color:''}</p></div>
    <div><span className="status">{statuses[o.status]}</span><p>{formatPrice(o.price+o.delivery)}</p></div>
    {children?.(o)}
  </article>)}</div>:<Empty>لا توجد طلبات هنا حاليًا.</Empty>;
}
export function Account(props) {
  const {account,Link}=props;
  const buyer=useData(account?.role==='buyer'?'/buyer':null);
  const [tab,setTab]=useState('orders');
  const [invoice,setInvoice]=useState(null);
  if (account===undefined) return <Busy/>;
  if (!account) return <AuthShell title="حسابي" subtitle="سجّل دخولك لتشوف مشترياتك وفواتيرك وحسابات التجّار اللي تتابعها."><div className="form"><Link to="/auth" className="button">سجّل الدخول</Link><Link to="/auth?mode=signup" className="button secondary">إنشاء حساب</Link></div></AuthShell>;
  return <div className="wrap page account-page">
    <div className="section-head page-head"><div><h1>حسابي</h1><p>أهلاً {account.display}</p></div><SignOut {...props}/></div>
    {account.role==='seller'?<Link to="/dashboard" className="button">لوحة التاجر <ArrowLeft size={16}/></Link>:<>
      <div className="segmented account-tabs">{[['orders','مشترياتي'],['invoices','فواتيري'],['follows','التجّار الذين أتابعهم']].map(([key,label])=><button key={key} className={key===tab?'selected':''} onClick={()=>{setTab(key);setInvoice(null);buyer.reload();}}>{label}</button>)}</div>
      {!buyer.data?<Busy error={buyer.error}/>:tab==='follows'?(buyer.data.follows.length?<div className="account-follows">{buyer.data.follows.map(s=><Link className="panel" key={s.slug} to={'/merchant/'+s.slug}><UserRound size={22}/><span><strong>{s.display}</strong><br/>{s.name}</span><ArrowLeft size={16}/></Link>)}</div>:<Empty>الحسابات التي تتابعها ستظهر هنا.</Empty>):tab==='invoices'&&invoice?<section className="panel invoice">
        <h2>فاتورة الطلب</h2><p><bdi>#{invoice.id}</bdi></p><p>{invoice.item} — {formatPrice(invoice.price)}</p><p>التوصيل — {formatPrice(invoice.delivery)}</p><p><strong>الإجمالي {formatPrice(invoice.price+invoice.delivery)}</strong></p>
        <div className="inline no-print"><button className="button" onClick={()=>print()}>طباعة الفاتورة</button><button className="button secondary" onClick={()=>setInvoice(null)}>كل الفواتير</button></div>
      </section>:<OrderRows orders={tab==='invoices'?buyer.data.orders.filter(o=>o.status===3):buyer.data.orders}>{tab==='invoices'?o=><button className="button secondary" onClick={()=>setInvoice(o)}><FileText size={16}/>عرض الفاتورة</button>:null}</OrderRows>}
    </>}
  </div>;
}
function PhotoField({value,setValue,label='صورة المنتج'}) {
  const [error,setError]=useState('');
  async function upload(e) {
    const file=e.target.files?.[0];
    setError('');
    if (!file) return;
    try {
      if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error('اختر صورة JPG أو PNG أو WEBP.');
      if (file.size>15*1024*1024) throw new Error('اختر صورة أصغر من 15 ميغابايت.');
      const bitmap=await createImageBitmap(file);
      const canvas=document.createElement('canvas');
      const ratio=Math.min(1,650/Math.max(bitmap.width,bitmap.height));
      canvas.width=Math.max(1,Math.round(bitmap.width*ratio));
      canvas.height=Math.max(1,Math.round(bitmap.height*ratio));
      canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
      bitmap.close();
      const encoded=canvas.toDataURL('image/webp',.74);
      if (encoded.length>280000) throw new Error('الصورة كبيرة. جرّب صورة أصغر.');
      setValue(encoded);
    } catch(e) {setError(e.message);}
  }
  return <div className="form photo-field">
    {value&&<img alt="معاينة الصورة" src={value}/>}
    <label className="field">{label}<input type="file" accept="image/jpeg,image/png,image/webp" onChange={upload}/></label>
    <label className="field">أو رابط الصورة<input type="url" dir="ltr" placeholder="https://" value={value.startsWith('https:')?value:''} onChange={e=>setValue(e.target.value)}/></label>
    {value&&<button type="button" className="plain" onClick={()=>setValue('')}>إزالة الصورة</button>}
    <ErrorText>{error}</ErrorText>
  </div>;
}
function ProductForm({product,reload,close}) {
  const [image,setImage]=useState(product?.image||'');
  const {error,pending,action}=useAction();
  function submit(e) {
    e.preventDefault();const data=values(e);
    action(async()=>{
      await api('/seller/product',{...data,image,id:product?.id,hidden:data.hidden==='on',published:data.published==='on'});
      reload();close();
    });
  }
  return <section className="panel"><h2>{product?'تعديل المنتج':'أضف منتجًا'}</h2><form className="form" onSubmit={submit}>
    <label className="field">اسم المنتج<input name="name" defaultValue={product?.name} required maxLength={90}/></label>
    <div className="form-grid"><label className="field">الصنف<select name="category" defaultValue={product?.category||'fashion'}>{Object.entries(categories).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label><label className="field">السعر بالدينار الليبي<input name="price" type="number" step=".001" min="0" max="100000" defaultValue={product?product.price/1000:''} required/></label></div>
    <PhotoField value={image} setValue={setImage}/>
    <div className="form-grid"><label className="field">المقاسات، مفصولة بفواصل<input name="sizes" placeholder="S, M, L" defaultValue={product?.sizes.join(', ')}/></label><label className="field">الألوان، مفصولة بفواصل<input name="colors" placeholder="أخضر، أسود" defaultValue={product?.colors.join('، ')}/></label></div>
    <label className="field">الوصف<textarea name="description" rows={3} maxLength={650} defaultValue={product?.description}/></label>
    <label className="check"><input name="published" type="checkbox" defaultChecked={product?Boolean(product.published):true}/>انشره في العرض الرئيسي والأقسام</label>
    <label className="check"><input name="hidden" type="checkbox" defaultChecked={Boolean(product?.hidden)}/>إخفاء المنتج من المتجر</label>
    <ErrorText>{error}</ErrorText><div className="inline"><button className="button" disabled={pending}>احفظ المنتج</button><button type="button" className="button secondary" onClick={close}>إلغاء</button></div>
  </form></section>;
}
function ShopForm({store,reload}) {
  const [logo,setLogo]=useState(store.logo);
  const [accent,setAccent]=useState(store.accent);
  const [notice,setNotice]=useState('');
  const {error,pending,action}=useAction();
  function submit(e) {
    e.preventDefault();const data=values(e);
    setNotice('');
    action(async()=>{
      const delivery=Object.fromEntries(cities.map(city=>[city,data['city-'+city]]));
      await api('/seller/store',{name:data.name,accent,story:data.story,logo,delivery,theme:data.theme});
      setNotice('تم حفظ إعدادات المتجر.');
      reload();
    });
  }
  return <form className="panel form" onSubmit={submit}>
    <h2>مظهر المتجر</h2>
    <div className="form-grid"><label className="field">اسم المتجر<input name="name" defaultValue={store.name} required maxLength={65}/></label><label className="field">لون المتجر<input type="color" value={accent} onChange={e=>setAccent(e.target.value)}/></label></div>
    <label className="field">تصميم واجهة المتجر<select name="theme" defaultValue={store.theme}><option value="natural">طبيعي</option><option value="editorial">داكن</option><option value="minimal">هادئ</option></select></label>
    <label className="field">نبذة عن المتجر<textarea name="story" rows={3} maxLength={500} defaultValue={store.story}/></label>
    <PhotoField value={logo} setValue={setLogo} label="شعار المتجر"/>
    <h2>أسعار التوصيل</h2><p className="subtle">اترك الحقل فارغًا للمدن التي لا توصل إليها. اكتب 0 للتوصيل المجاني.</p>
    <div className="city-list">{cities.map(city=><label className="field" key={city}>{city}<input type="number" step=".001" min="0" max="10000" name={'city-'+city} defaultValue={store.delivery[city]!==undefined?store.delivery[city]/1000:''}/></label>)}</div>
    <ErrorText>{error}</ErrorText>{notice&&<Notice>{notice}</Notice>}<button disabled={pending} className="button">احفظ الإعدادات</button>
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
  if (account===undefined) return <Busy/>;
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
    <div className="segmented account-tabs">{[['orders','الطلبات',ShoppingBag],['products','المنتجات',Package],['store','التخصيص والتوصيل',Settings2]].map(([key,label,Icon])=><button key={key} className={key===tab?'selected':''} onClick={()=>{setTab(key);setEdit(null);data.reload();}}><Icon size={16}/>{label}</button>)}</div>
    <ErrorText>{error}</ErrorText>
    {tab==='orders'&&<>
      <div className="section-head"><label className="field order-filter">الحالة<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="">كل الطلبات</option>{statuses.map((s,i)=><option key={s} value={i}>{s}</option>)}</select></label><button className="button secondary" onClick={data.reload}><RefreshCw size={16}/>تحديث الطلبات</button></div>
      <OrderRows orders={orders.filter(o=>!filter||o.status===Number(filter))}>{o=>transition[o.status].length>0&&<label className="field">تغيير الحالة<select value={o.status} disabled={pending} onChange={e=>{const status=e.target.value;action(async()=>{await api('/seller/order',{id:o.id,status});data.reload();});}}><option value={o.status}>{statuses[o.status]}</option>{transition[o.status].map(i=><option key={i} value={i}>{statuses[i]}</option>)}</select></label>}</OrderRows>
    </>}
    {tab==='products'&&(edit?<ProductForm key={edit.product?.id||'new'} product={edit.product} reload={data.reload} close={()=>setEdit(null)}/>:products.length?<div className="dashboard-products">{products.map(p=><article className="panel" key={p.id}>{p.image?<img src={p.image} alt=""/>:<Package/>}<div><h3>{p.name}</h3><p>{formatPrice(p.price)} · {p.hidden?'مخفي':p.published?'منشور في السوق':'في المتجر فقط'}</p></div><button className="button secondary" onClick={()=>setEdit({product:p})}>تعديل</button></article>)}</div>:<Empty>أضف منتجك الأول ليظهر في صفحة متجرك.</Empty>)}
    {tab==='store'&&<ShopForm store={store} reload={data.reload}/>}
  </div>;
}
