import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { TabBar } from 'glisse';
import 'glisse/styles.css';
import {
  ArrowLeft, Smartphone, Laptop, Lamp, ChevronRight, CircleUserRound, Gem, Heart, House,
  LayoutGrid, Maximize2, ZoomIn, ZoomOut, Lightbulb, Mail, MapPin, MessageCircle, Search, Shirt, ShoppingBag, Sparkles, Store, UserRound, X,
} from 'lucide-react';
import { categories, cities } from '../catalog.mjs';
import { waSupport, api, Brand, RunaqMark, Busy, Empty, ErrorText, Footer, formatPrice, LoadingLines, LoadingProducts, Notice, ProductCard, Reveal, useData } from './ui.jsx';
import { Account, Admin, Auth, Dashboard, Reset } from './account.jsx';
import { ProductOffers } from './offers.jsx';
import './style.css';

let routeTo;
function Link({to,children,onClick,preserveScroll=false,...props}) {
  return <a href={to} onClick={e=>{
    onClick?.(e);
    if (!e.defaultPrevented && e.button===0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      routeTo(to,preserveScroll);
    }
  }} {...props}>{children}</a>;
}
const navItems = [
  {value:'/account',label:'حسابي',icon:<UserRound/>},
  {value:'/trending',label:'الرائج',icon:<Sparkles/>},
  {value:'/catalog',label:'الأقسام',icon:<LayoutGrid/>},
  {value:'/',label:'الرئيسية',icon:<House/>},
];
const filters={fashion:Shirt,gifts:Gem,phones:Smartphone,tech:Laptop,beauty:Sparkles,home:Lamp};

// Visual feedback only. Native clicks, links and scrolling keep their usual timing.
function installPressFeedback() {
  const motion=window.matchMedia('(prefers-reduced-motion: no-preference)');
  const selector='button,a[href],[role="tab"],.product-colors label';
  let press=null;
  function control(event) {
    const el=event.target.closest?.(selector);
    if(!el || el.closest('.rq-roles') || el.matches(':disabled,[aria-disabled="true"]')) return null;
    return el.closest('.product') || el.querySelector('.lg-tab-icon') || el;
  }
  function release() {
    if(!press) return;
    press.el.removeAttribute('data-press');
    press=null;
  }
  function down(event) {
    release();
    if(!event.isPrimary || event.button!==0) return;
    const el=control(event);
    if(!el) return;
    press={el,x:event.clientX,y:event.clientY};
    el.dataset.press='';
  }
  function move(event) {
    if(press && Math.hypot(event.clientX-press.x,event.clientY-press.y)>9) release();
  }
  function activate(event) {
    if(!motion.matches || event.target.matches?.('.product-colors input')) return;
    const el=control(event);
    if(!el?.animate) return;
    const large=el.matches('.product,.offer-stage-link');
    el.animate([{scale:large?'0.978':'0.94'},{scale:large?'1.008':'1.025',offset:.6},{scale:'1'}],
      {duration:250,easing:'cubic-bezier(.22,.7,.25,1)'});
  }
  const handlers={pointerdown:down,pointermove:move,pointerup:release,pointercancel:release,blur:release,click:activate};
  for(const [type,fn] of Object.entries(handlers)) window.addEventListener(type,fn,{passive:true,capture:true});
  return ()=>{
    release();
    for(const [type,fn] of Object.entries(handlers)) window.removeEventListener(type,fn,true);
  };
}

function Suggestions({dialog}) {
  const [idea,setIdea]=useState('');
  const text=idea.trim();
  const subject='اقتراح لتطوير رونق';
  const message=encodeURIComponent(subject+'\n\n'+text);
  return <dialog ref={dialog} className="suggestions" aria-labelledby="idea-title"
    onClick={e=>{if(e.target===e.currentTarget) dialog.current.close();}}>
    <div className="idea-body">
      <div className="idea-top">
        <span><Lightbulb size={24}/></span>
        <button className="circle" type="button" aria-label="إغلاق الاقتراح" onClick={()=>dialog.current.close()}><X size={19}/></button>
      </div>
      <h2 id="idea-title">شن تحب نطوّر في رونق؟</h2>
      <p>فكرتك تساعدنا نخلي التسوّق أسهل للكل.</p>
      <label className="field" htmlFor="idea-text">اقتراحك</label>
      <textarea id="idea-text" rows={4} maxLength={500} dir="auto" value={idea}
        placeholder="مثلا، نبي نحفظ المنتجات اللي تعجبني في قائمة واحدة…"
        onChange={e=>setIdea(e.target.value)} />
      <small dir="ltr">{idea.length} / 500</small>
      <div className="idea-actions">
        {text ? <>
          <a className="button" href={waSupport+'?text='+message} target="_blank" rel="noopener noreferrer"><MessageCircle size={18}/>متابعة عبر واتساب</a>
          <a className="button secondary" href={'mailto:runaqstoree@gmail.com?subject='+encodeURIComponent(subject)+'&body='+encodeURIComponent(text)}><Mail size={18}/>البريد</a>
        </> : <>
          <button type="button" className="button" disabled><MessageCircle size={18}/>متابعة عبر واتساب</button>
          <button type="button" className="button secondary" disabled><Mail size={18}/>البريد</button>
        </>}
      </div>
      <p className="idea-note">راجع رسالتك واضغط إرسال في واتساب أو تطبيق البريد لتصل لفريق رونق.</p>
    </div>
  </dialog>;
}

function App() {
  const suggestions=useRef(null);
  const suggest=()=>suggestions.current.showModal();
  useEffect(installPressFeedback,[]);
  const [location,setLocation]=useState(window.location.pathname+window.location.search);
  const [account,setAccount]=useState(undefined);
  const [verification,setVerification]=useState(false);
  const [searchOpen,setSearchOpen]=useState(false);
  const [query,setQuery]=useState('');
  useEffect(()=>{
    api('/session').then(r=>{
      setVerification(Boolean(r.verification));
      setAccount(current=>current===undefined?r.account:current);
    },()=>setAccount(current=>current===undefined?null:current));
    const pop=()=>{setLocation(window.location.pathname+window.location.search);setSearchOpen(false);};
    window.addEventListener('popstate',pop);
    return ()=>window.removeEventListener('popstate',pop);
  },[]);
  routeTo=(to,preserveScroll=false)=>{
    if (to===location) { window.scrollTo({top:0});setSearchOpen(false);return; }
    history.pushState(null,'',to);
    setLocation(to);
    setSearchOpen(false);
    if(!preserveScroll)window.scrollTo({top:0,behavior:'instant'});
  };
  const url=new URL(location,window.location.origin);
  const path=url.pathname;
  const params=url.searchParams;
  const category=Object.hasOwn(categories,params.get('category'))?params.get('category'):'';
  const browseParams=new URLSearchParams({view:path==='/'?'home':path.slice(1),category,q:params.get('q')||'',page:params.get('page')||'1'});
  const catalog=useData(['/','/catalog','/trending'].includes(path)?'/browse?'+browseParams:
    path.startsWith('/product/')&&!params.get('store')?'/browse?id='+encodeURIComponent(path.split('/')[2]):null);
  const active=path==='/'||path==='/trending'?path:path.startsWith('/account')||['/auth','/dashboard','/reset-password'].includes(path)?'/account':'/catalog';
  const accountProps={account,setAccount,verification,go:routeTo,Link,params};
  let page;
  if (path==='/') page=<Home data={catalog}/>;
  else if (['/catalog','/trending'].includes(path)) page=<Catalog data={catalog} category={category} query={params.get('q')||''} trending={path==='/trending'}/>;
  else if (path.startsWith('/merchant/')) page=<Merchant key={path} slug={path.split('/')[2]} profile account={account}/>;
  else if (path.startsWith('/store/')) page=<Merchant key={path} slug={path.split('/')[2]} account={account}/>;
  else if (path.startsWith('/product/')) page=<Product key={path} id={Number(path.split('/')[2])} storeSlug={params.get('store')} data={catalog} account={account} current={location}/>;
  else if (path==='/about') page=<About/>;
  else if (path==='/auth') page=<Auth {...accountProps}/>;
  else if (path==='/reset-password') page=<Reset {...accountProps}/>;
  else if (path==='/account') page=<Account {...accountProps}/>;
  else if (path==='/admin') page=<Admin/>;
  else if (path==='/dashboard') page=<Dashboard {...accountProps}/>;
  else page=<div className="wrap page"><Empty>الصفحة غير موجودة.</Empty><Link className="button" to="/">العودة للرئيسية</Link></div>;
  return <>
    <header className="header"><div className="wrap header-row">
      <Link to="/" aria-label="رونق الرئيسية"><Brand/></Link>
      <nav className="header-nav" aria-label="روابط الموقع"><Link to="/catalog">الأقسام</Link><Link to="/trending">الأكثر رواجًا</Link><Link to="/about">من نحن</Link></nav>
      <div className="header-actions">
        <button className="circle idea-trigger" aria-label="اقترح تطويرا لرونق" title="شاركنا اقتراحك" aria-haspopup="dialog" onClick={suggest}><Lightbulb size={19}/></button>
        <button className="circle" aria-label={searchOpen?'إغلاق البحث':'فتح البحث'} aria-expanded={searchOpen} onClick={()=>setSearchOpen(!searchOpen)}>{searchOpen?<X size={18}/>:<Search size={18}/>}</button>
        <Link to="/account" className="circle header-account" aria-label="حسابي"><CircleUserRound size={19}/></Link>
        <Link to={account?.role==='seller'?'/dashboard':'/auth?role=seller&mode=signup'} className="button small merchant-action"><Store size={16}/>للتجّار</Link>
      </div>
    </div>{searchOpen&&<form className="wrap quick-search" onSubmit={e=>{e.preventDefault();routeTo('/catalog?q='+encodeURIComponent(query.trim()));}}><input aria-label="ابحث في رونق" autoFocus value={query} onChange={e=>setQuery(e.target.value)} placeholder="شن تدور عليه؟"/><button className="button">بحث</button></form>}</header>
    <main id="content">{page}</main>
    <Footer Link={Link} onSuggest={suggest}/>
    <Suggestions dialog={suggestions}/>
    <nav className="dock" aria-label="التنقل السريع" data-theme="light">
      <TabBar className="dock-tab-bar" dir="ltr" aria-label="أقسام رونق" items={navItems} value={active} onValueChange={routeTo}/>
    </nav>
  </>;
}

function Hero() {
  return <section className="hero" aria-labelledby="welcome-heading">
    <div className="hero-mark"><RunaqMark/></div>
    <div className="hero-signature" dir="ltr" aria-hidden="true">RUNAQ</div>
    <h1 id="welcome-heading"><span>جمعنالك كل شيء</span>{' '}<span>في مكان واحد.</span></h1>
    <p>أزياء وإكسسوارات وإلكترونيات من محلات ليبية</p>
    <Link to="/catalog" className="button">تسوّق الآن <ArrowLeft size={20}/></Link>
  </section>;
}

function CategoryList({selected, catalog=false,query=''}) {
  const strip=useRef(null);
  useEffect(()=>{
    const current=strip.current?.querySelector('[aria-current="page"]');
    if(current){
      const rail=strip.current;
      const rect=current.getBoundingClientRect(), bounds=rail.getBoundingClientRect();
      if(rect.left<bounds.left+6||rect.right>bounds.right-6){
        rail.scrollBy({left:rect.left-bounds.left+(rect.width-bounds.width)/2,
          behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
      }
    }
  },[selected]);
  return <nav className={catalog?'category-list':'wrap category-list'} ref={strip} aria-label="أقسام المنتجات">
    {catalog&&<Link className={selected?'category':'category current'} to={query?"/catalog?q="+encodeURIComponent(query):"/catalog"} aria-current={selected?undefined:'page'}><LayoutGrid size={19}/><span>الكل</span></Link>}
    {Object.entries(categories).map(([key,label])=>{
      const Icon=filters[key];
      return <Link className={selected===key?'category current':'category'} key={key} to={'/catalog?category='+key+(query?'&q='+encodeURIComponent(query):'')} aria-current={selected===key?'page':undefined}><Icon size={21} strokeWidth={1.55}/><span>{label}</span></Link>;
    })}
  </nav>;
}
function Grid({products,shops}) {
  const bySlug=Object.fromEntries(shops.map(shop=>[shop.slug,shop]));
  return products.length?<div className="products">{products.map(product=><ProductCard key={product.id} {...{product,Link}} store={bySlug[product.store]}/>)}</div>:<Empty>ما فيش منتجات مطابقة.</Empty>;
}
function rankedProducts(data) {
  const products=new Map(data?.products.map(p=>[p.id,p]));
  return (data?.trending??[]).map(id=>products.get(id)).filter(Boolean);
}
function StoryBackdrop(){
  const ribbon=useRef(null);
  const route=useRef(null), line=useRef(null), dot=useRef(null);
  const curve='M202 20 C158 -8 140 46 104 20 S48 0 2 20';
  useEffect(()=>{
    const el=ribbon.current;
    const path=line.current, length=path.getTotalLength();
    const reduced=matchMedia('(prefers-reduced-motion: reduce)');
    const clamp=value=>Math.max(0,Math.min(1,value));
    let frame=0, previous=0, dirty=true;
    let progress, travel, target=0, destination=0;
    let viewport=innerHeight, width=innerWidth;
    function paint(time){
      frame=0;
      if(dirty){
        dirty=false;
        // Keep the range stable while the mobile address bar slides away.
        if(width!==innerWidth || Math.abs(viewport-innerHeight)>160 || !matchMedia('(pointer:coarse)').matches){
          viewport=innerHeight;
          width=innerWidth;
        }
        const {top,height}=el.getBoundingClientRect();
        const y=route.current.getBoundingClientRect().top;
        target=clamp((viewport-top-50)/Math.min(height,viewport*.48));
        destination=clamp((viewport*.81-y)/Math.min(240,viewport*.29));
      }
      const dt=previous?Math.min(36,time-previous):16;
      previous=time;
      const ease=1-Math.exp(-dt/65);
      function approach(value,goal){
        if(reduced.matches) return 1;
        if(value===undefined || Math.abs(goal-value)<.001) return goal;
        return value+(goal-value)*ease;
      }
      const next=approach(progress,target), position=approach(travel,destination);
      if(next!==progress){
        progress=next;
        el.style.setProperty('--progress',(100*progress).toFixed(3)+'%');
      }
      if(position!==travel){
        travel=position;
        const point=path.getPointAtLength(length*travel);
        path.style.strokeDashoffset=String(length*(1-travel));
        dot.current.setAttribute('transform','translate('+point.x+' '+point.y+')');
        const arrived=String(travel>=.99);
        if(route.current.dataset.arrived!==arrived) route.current.dataset.arrived=arrived;
      }
      if(!reduced.matches && (progress!==target || travel!==destination))
        frame=requestAnimationFrame(paint);
    }
    path.style.strokeDasharray=String(length);
    function schedule(){
      dirty=true;
      if(!frame) frame=requestAnimationFrame(paint);
    }
    paint(performance.now());
    window.addEventListener('scroll',schedule,{passive:true});
    window.addEventListener('resize',schedule);
    reduced.addEventListener('change',schedule);
    const observer=new ResizeObserver(schedule);
    observer.observe(document.body);
    return ()=>{
      window.removeEventListener('scroll',schedule);
      window.removeEventListener('resize',schedule);
      reduced.removeEventListener('change',schedule);
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  },[]);
  return <>
    <div className="story-route" dir="rtl" ref={route} aria-hidden="true">
      <span><Store size={21} strokeWidth={1.7}/></span>
      <svg viewBox="0 0 204 40" fill="none" strokeLinecap="round">
        <path d={curve} stroke="#719e8b" strokeWidth="2" strokeDasharray="2 6"/>
        <path ref={line} d={curve} stroke="#147457" strokeWidth="2.6"/>
        <g ref={dot}>
          <circle r="8" fill="#319b6940"/>
          <circle r="4.5" fill="#107152" stroke="white" strokeWidth="1.6"/>
        </g>
      </svg>
      <span className="route-home"><House size={21} strokeWidth={1.7}/></span>
    </div>
    <div className="story-visual">
    <div ref={ribbon} className="story-ribbon" aria-hidden="true">
      <svg viewBox="0 0 1000 500" preserveAspectRatio="none">
        <defs>
          <linearGradient id="jade-fold" x1="35%" y1="0%" x2="60%" y2="100%">
            <stop stopColor="#082e29"/><stop offset=".24" stopColor="#0f5243"/>
            <stop offset=".49" stopColor="#398668"/><stop offset=".73" stopColor="#14604c"/>
            <stop offset="1" stopColor="#082e29"/>
          </linearGradient>
          <linearGradient id="jade-rim">
            <stop stopColor="#bcead0" stopOpacity=".25"/><stop offset=".24" stopColor="#edffdf"/>
            <stop offset=".5" stopColor="#8cc6a0" stopOpacity=".25"/>
            <stop offset=".82" stopColor="#efffe5"/><stop offset="1" stopColor="#8acdae" stopOpacity=".3"/>
          </linearGradient>
          <path id="jade-band" d="M-5 244 C290 54 700 185 1005 6 L1005 256 C710 446 300 315 -5 494 Z"/>
        </defs>
        <use href="#jade-band" fill="#093b30" y="6"/>
        <use href="#jade-band" fill="url(#jade-fold)" stroke="url(#jade-rim)" strokeWidth="1.7" vectorEffect="non-scaling-stroke"/>
        <path d="M-5 249 C290 59 700 190 1005 11" stroke="url(#jade-rim)" opacity=".34" strokeWidth="7" fill="none"/>
      </svg>
    </div>
    <div className="story-store" aria-hidden="true"/>
    </div>
  </>;
}

function Home({data}) {
  const leaders=rankedProducts(data.data).slice(0,8);
  const rest=data.data?.products.filter(p=>!leaders.includes(p));
  return <>
    <Hero/>
    <div className="wrap landing"><ProductOffers Link={Link}/></div>
    <div className="wrap section">
      <Reveal className="section-head"><h2 id="browse-heading">تسوّق حسب القسم</h2><Link to="/catalog" className="text-link">كل المنتجات <ArrowLeft size={16}/></Link></Reveal>
    </div>
    <CategoryList/>
    <section className="wrap section" aria-labelledby="trends-heading">
      <Reveal className="section-head"><div><h2 id="trends-heading">الأكثر رواجًا</h2><p>حسب زيارات المنتجات وتجهيز روابط واتساب خلال آخر ٧ أيام.</p></div><Link to="/trending" className="text-link">شوف التشكيلة <ArrowLeft size={16}/></Link></Reveal>
      {data.data?leaders.length?<Grid products={leaders} shops={data.data.shops}/>:<p>ما زلنا نجمع تفاعل هذا الأسبوع. تصفّح الأقسام لاكتشاف المنتجات المتاحة.</p>:<Busy error={data.error} message="جارٍ تحميل المنتجات…"><LoadingProducts/></Busy>}
    </section>
    <section className="story-feature" aria-labelledby="story-title">
      <div className="story-stage">
        <h2 id="story-title"><span>من تجّار بلادنا</span>{' '}<span>إلى باب بيتك</span></h2>
        <StoryBackdrop/>
      </div>
      <p className="story-copy">جمعنالك محلات ليبية في مكان واحد، باش تلقى اللي تبيه وتتواصل مع التاجر من بيتك.</p>
      <Link to="/about" className="button">اقرأ قصتنا <ArrowLeft size={18}/></Link>
    </section>
    {rest?.length>0&&<section className="wrap section more-products"><Reveal className="section-head"><h2>اكتشف المزيد</h2><Link to="/catalog" className="text-link">عرض الكل <ArrowLeft size={16}/></Link></Reveal>{data.data&&<Grid products={rest.slice(0,8)} shops={data.data.shops}/>}</section>}
  </>;
}
function Catalog({data,category,query,trending}) {
  const [search,setSearch]=useState(query);
  useEffect(()=>setSearch(query),[query]);
  const filtered=data.data?.products;
  const page=data.data?.page||1;
  const pageUrl=n=>(trending?'/trending':'/catalog')+'?'+new URLSearchParams({page:n,q:query,category});
  return <div className="wrap page">
    <div className="page-head"><h1>{trending?'الأكثر رواجًا':categories[category]||'تسوّق في رونق'}</h1><p>{trending?'حسب اهتمام الزبائن خلال آخر ٧ أيام. طلب واتساب له وزن أكبر من المشاهدة، والظهور مجاني لكل المتاجر.':'اكتشف المنتجات، أو تصفّح حسب الصنف.'}</p></div>
    <form className="catalog-search" onSubmit={e=>{e.preventDefault();const p=new URLSearchParams();if(category)p.set('category',category);if(search.trim())p.set('q',search.trim());routeTo((trending?'/trending':'/catalog')+(p.size?'?'+p:''));}}><input aria-label="بحث عن منتج" value={search} onChange={e=>setSearch(e.target.value)} placeholder="اسم المنتج أو المتجر أو رقمه" maxLength={100}/><button className="button"><Search size={17}/>بحث</button></form>
    {!trending&&<CategoryList catalog selected={category} query={query}/>}
    {data.data&&<p role="status">{data.data.total} نتيجة</p>}
    <div className="catalog-grid">{data.data?trending&&!query&&!filtered.length?<p>ما زلنا نجمع تفاعل هذا الأسبوع. <Link className="text-link" to="/catalog">تصفّح كل المنتجات</Link></p>:<Grid products={filtered} shops={data.data.shops}/>:<Busy error={data.error} message="جارٍ تحميل المنتجات…"><LoadingProducts/></Busy>}</div>
    {data.data&&(page>1||data.data.total>24)&&<nav className="inline" aria-label="صفحات المنتجات">
      {page>1&&<Link className="button secondary" to={pageUrl(page-1)}>السابق</Link>}
      <span>صفحة {page}</span>
      {page*24<data.data.total&&<Link className="button" to={pageUrl(page+1)}>التالي</Link>}
    </nav>}
  </div>;
}
function ContactMerchant({slug,product,shape,color}){
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  async function contact(){
    setBusy(true);setError('');
    try{
      const {url}=await api('/contact',{slug,product,shape,color});
      window.location.assign(url);
    }catch(e){setError(e.message);}
    finally{setBusy(false);}
  }
  return <div className="form">
    <button type="button" className="button secondary" onClick={contact} disabled={busy}>
      <MessageCircle size={18}/>{busy?'جارٍ فتح واتساب…':'تواصل مع التاجر'}
    </button>
    <ErrorText>{error}</ErrorText>
  </div>;
}
function Merchant({slug,profile,account}) {
  const state=useData('/merchant/'+encodeURIComponent(slug||''));
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  if (!state.data) return <div className="wrap page"><Busy error={state.error} message="جارٍ تحميل المتجر…">
    <div className="merchant-profile" aria-hidden="true">
      <div className="merchant-avatar loading-fill"/><LoadingLines/>
    </div>
    <LoadingProducts/>
  </Busy></div>;
  const {store,products,following}=state.data;
  async function follow() {
    if (account?.role!=='buyer') {routeTo('/auth?next='+encodeURIComponent('/merchant/'+slug));return;}
    setBusy(true);setError('');
    try {await api('/follow',{slug,follow:!following});state.reload();}
    catch(e){setError(e.message);}
    finally {setBusy(false);}
  }
  return <div className="wrap page">
    <section className={'merchant-profile theme-'+store.theme} style={{'--shop-accent':store.accent}}>
      <div className="merchant-avatar">{store.logo?<img src={store.logo} alt={'شعار '+store.name}/>:<Store size={32}/>}</div>
      <div className="merchant-identity">
        <h1>{store.name}</h1>
        <p className="merchant-owner"><UserRound size={17}/> {profile?'حساب التاجر':'التاجر'} {store.display}</p>
        {store.story&&<p>{store.story}</p>}
      </div>
      <div className="profile-actions">
        <ContactMerchant slug={slug}/>
        {account?.slug!==slug&&<button className="button" disabled={busy} onClick={follow}><Heart size={18} fill={following?'currentColor':'none'}/>{following?'إلغاء المتابعة':'تابع حساب التاجر'}</button>}
        <Link className="button secondary" to={(profile?'/store/':'/merchant/')+slug}>{profile?'صفحة المتجر':'حساب التاجر'}<ArrowLeft size={17}/></Link>
      </div>
    </section><ErrorText>{error}</ErrorText>
    <div className="section-head"><h2>المنتجات</h2></div><Grid products={products} shops={[store]}/>
  </div>;
}
function ProductGallery({photos,index,choose,name,expand}) {
  useEffect(()=>{if(expand&&viewer.current&&!viewer.current.open)viewer.current.showModal();},[]);
  const viewer=useRef(null);
  const imagePane=useRef(null);
  const touch=useRef(null);
  const [zoom,setZoom]=useState(false);
  useEffect(()=>{
    const pane=imagePane.current;
    if(zoom&&pane) pane.scrollTo((pane.scrollWidth-pane.clientWidth)/2,(pane.scrollHeight-pane.clientHeight)/2);
  },[zoom]);
  const photo=photos[index];
  const alt=[name,photo?.shape,photo?.color].filter(Boolean).join(' · ');
  function step(delta) {
    if(photos.length>1) choose((index+delta+photos.length)%photos.length);
  }
  function start(e) {
    touch.current=e.touches.length===1?e.touches[0]:null;
  }
  function end(e) {
    const origin=touch.current;
    touch.current=null;
    if(!origin || zoom) return;
    const dx=e.changedTouches[0].clientX-origin.clientX;
    const dy=e.changedTouches[0].clientY-origin.clientY;
    if(Math.abs(dx)>45 && Math.abs(dx)>Math.abs(dy)*1.5) step(dx>0?1:-1);
  }
  const swipe=photos.length>1?{onTouchStart:start,onTouchEnd:end,onTouchCancel:()=>{touch.current=null;}}:{};
  const thumbs=photos.length>1&&<div className="gallery-thumbs" role="group" aria-label="صور المنتج">
    {photos.map((item,i)=><button type="button" key={i} aria-pressed={index===i}
      aria-label={'الصورة '+(i+1)+(item.color?'، '+item.color:'')} onClick={()=>choose(i)}><img src={item.src} alt="" loading="lazy"/></button>)}
  </div>;
  return <div className="product-gallery">
    <div className="photo-frame">
      {photo?<button type="button" className="detail-photo" aria-label="عرض الصورة بحجم كبير" {...swipe} onClick={()=>viewer.current.showModal()}>
        <img key={index} src={photo.src} alt={alt} fetchPriority="high"/>
        <span className="photo-expand"><Maximize2 size={19}/></span>
        {photos.length>1&&<bdi className="photo-count">{index+1} / {photos.length}</bdi>}
      </button>:<div className="detail-photo"><ShoppingBag size={50}/></div>}
    </div>
    {thumbs}
    {photo?.shape&&<p className="shape-caption">الشكل المختار · {photo.shape}</p>}
    {photo&&<dialog ref={viewer} className="photo-viewer" aria-label={name} onClose={()=>setZoom(false)}
      onKeyDown={e=>{if(!zoom&&['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();step(e.key==='ArrowLeft'?1:-1);}}}>
      <div className="viewer-bar">
        <button type="button" className="circle" aria-label="إغلاق الصورة" onClick={()=>viewer.current.close()}><X size={20}/></button>
        <span>{alt}</span>
        <button type="button" className="circle" aria-label={zoom?'تصغير':'تكبير'} onClick={()=>setZoom(!zoom)}>{zoom?<ZoomOut size={20}/>:<ZoomIn size={20}/>}</button>
      </div>
      <div ref={imagePane} className={zoom?'viewer-image enlarged':'viewer-image'} key={String(zoom)+index} {...swipe}>
        <img src={photo.src} alt={alt}/>
      </div>
      {!zoom&&thumbs}
    </dialog>}
  </div>;
}

function Product({id,storeSlug,data,account,current}) {
  const common=data.data?.products.find(p=>p.id===id);
  const slug=common?.store||storeSlug;
  const merchant=useData(slug?'/merchant/'+encodeURIComponent(slug)+'?product='+id:null);
  const product=merchant.data?.product;
  useEffect(()=>{
    if(product?.id===id) api('/interest',{product:id}).catch(()=>{});
  },[product?.id,id]);
  const store=merchant.data?.store;
  const [selection,setSelection]=useState({name:account?.role==='buyer'?account.display:'',city:'',size:'',color:''});
  useEffect(()=>{
    if(account?.role==='buyer')setSelection(old=>old.name?old:{...old,name:account.display});
  },[account]);
  const [customCity,setCustomCity]=useState(false);
  const params=new URL(current,window.location.origin).searchParams;
  const [photoIndex,setPhotoIndex]=useState(null);
  useEffect(()=>{
    const index=Number(params.get('photo'));
    if(params.has('photo')&&product?.gallery?.[index]) choosePhoto(index);
  },[product?.id]);
  const [order,setOrder]=useState(null);
  const [checkout]=useState(()=>crypto.randomUUID());
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  if (!product || !store) return <div className="wrap page"><Busy
    error={merchant.error||data.error||(merchant.data||data.data&&!common&&!storeSlug?'المنتج غير متاح.':null)}
    message="جارٍ تحميل تفاصيل المنتج…">
    <div className="product-detail" aria-hidden="true">
      <div className="detail-photo loading-fill"/>
      <div className="panel loading-detail-info"><LoadingLines/><LoadingLines/></div>
    </div>
  </Busy></div>;
  const configuredCities=Object.keys(store.delivery);
  const deliveryPending=configuredCities.length===0;
  const ship=store.delivery[selection.city];

  const photos=product.gallery ?? [];
  const matchedPhoto=selection.color?photos.findIndex(photo=>photo.color===selection.color):-1;
  const currentPhoto=photoIndex ?? Math.max(matchedPhoto,0);

  const update=e=>setSelection(old=>({...old,[e.target.name]:e.target.value}));
  function chooseCity(e) {
    const city=e.target.value;
    setCustomCity(city==='other');
    setSelection(old=>({...old,city:city==='other'?'':city}));
  }
  function chooseColor(color) {
    setSelection(old=>({...old,color}));
    setPhotoIndex(null);
  }
  function choosePhoto(index) {
    const color=photos[index]?.color;
    if (color && product.colors.includes(color)) setSelection(old=>({...old,color}));
    setPhotoIndex(index);
  }
  async function submit(e) {
    e.preventDefault();setBusy(true);setError('');
    try {
      const result=await api('/order',{...selection,product:id,checkout,shape:photos[currentPhoto]?.shape||'',shownPrice:product.price,shownDelivery:deliveryPending?null:ship});
      setOrder(result);
      window.location.assign(result.url);
    } catch(e){setError(e.message);}
    finally{setBusy(false);}
  }
  return <div className="wrap page product-page">
    <div className="product-trail">
      <Link to={'/store/'+store.slug} className="text-link"><ChevronRight size={18}/>متجر {store.name}</Link>
      <Link to={'/merchant/'+store.slug} className="product-store">{store.logo&&<img src={store.logo} alt=""/>}حساب التاجر</Link>
    </div>
    <div className="product-detail">
      <ProductGallery expand={params.get('expand')==='1'} photos={photos} index={currentPhoto} choose={choosePhoto} name={product.name}/>
      <section className="panel product-info">
        <header className="product-title">
          <h1>{product.name}</h1>
          <p className="price" aria-label={'السعر '+formatPrice(product.price)}>{formatPrice(product.price)}</p>
        </header>
        <ContactMerchant slug={store.slug} product={product.id} shape={photos[currentPhoto]?.shape} color={selection.color}/>
        {product.description&&<div className="product-description"><h2>وصف المنتج</h2><p>{product.description}</p></div>}
        {order?<div className="form"><Notice>رسالة الطلب رقم {order.id} جاهزة. اضغط «إرسال» داخل واتساب. سيظهر الطلب بعد تأكيد التاجر.</Notice><a className="button" href={order.url}>افتح الرسالة في واتساب <MessageCircle size={18}/></a></div>:<form className="form" onSubmit={submit}>
          {product.sizes.length>0&&<label className="field">المقاس<select name="size" value={selection.size} onChange={update} required><option value="">اختر المقاس</option>{product.sizes.map(s=><option key={s}>{s}</option>)}</select></label>}
          {product.colors.length>0&&<fieldset className="product-colors">
            <legend>اختر اللون</legend>
            <div>{product.colors.map(color=><label key={color}>
              <input type="radio" name="color" value={color} required checked={selection.color===color} onChange={()=>chooseColor(color)}/>
              <span>{color}</span>
            </label>)}</div>
          </fieldset>}
          <h2 className="delivery-heading">بيانات التوصيل</h2>
          <label className="field">اسمك<input name="name" autoComplete="name" required value={selection.name} onChange={update}/></label>
          <label className="field">المدينة
            <select name="city" value={deliveryPending&&customCity?'other':selection.city} onChange={chooseCity} required>
              <option value="">اختر المدينة</option>
              {(deliveryPending?cities:configuredCities).map(city=><option key={city} value={city}>{city}</option>)}
              {deliveryPending&&<option value="other">مدينة أو منطقة أخرى</option>}
            </select>
          </label>
          {deliveryPending&&customCity&&<label className="field">اسم المدينة أو المنطقة
            <input name="city" value={selection.city} onChange={update} autoComplete="address-level2" maxLength={45} required/>
          </label>}
          {deliveryPending?<div className="total"><span>التوصيل بالتنسيق مع التاجر</span><strong>سعر القطعة {formatPrice(product.price)}</strong></div>:ship!==undefined&&<div className="total"><span>التوصيل {formatPrice(ship)}</span><strong>الإجمالي {formatPrice(product.price+ship)}</strong></div>}
          <ErrorText>{error}</ErrorText>
          <button className="button" disabled={busy}><MessageCircle size={19}/>{busy?'جارٍ تجهيز الطلب…':'اطلب عبر واتساب'}</button>
          {account?.role!=='buyer'&&<Link className="text-link" to={'/auth?next='+encodeURIComponent(current)}>سجّل الدخول لحفظ طلباتك وفواتيرك</Link>}
        </form>}
      </section>
    </div>
  </div>;
}
function About() {
  return <div className="wrap page about">
    <div className="page-head"><h1>قصّة رونق</h1><p>جمعنالك كل شيء في مكان واحد.</p></div>
    <div className="about-layout"><img src="/media/runaq-welcome.webp" alt="رونق RUNAQ"/><section className="panel"><h2>من نحن</h2><p>بدأ رونق من موقف يعرفه كل واحد فينا: تبي تشتري حاجة من محل ليبي، وتلقى روحك بين صفحات كثيرة وتسأل عن السعر والمقاس والتوصيل. حبّينا نجمع هالتفاصيل في مكان واحد، ونخلي الوصول للمحلات اللي نحبّوها أسهل.</p><p>اليوم، في رونق تقدر تتسوق من بيتك، تختار اللي يناسبك وتشوف سعر التوصيل قبل ما تطلب. توصّل طلبك للتاجر في رسالة واتساب واضحة، والمنتج يوصلك لعندك حسب مدينة التوصيل اللي يحددها المتجر.</p><Link className="button" to="/catalog">اكتشف سوق رونق <ArrowLeft size={18}/></Link></section></div>
    <div className="about-points"><div><Store/><h3>متاجر ليبية</h3></div><div><MapPin/><h3>توصيل حسب المدينة</h3></div><div><MessageCircle/><h3>طلبات عبر واتساب</h3></div></div>
  </div>;
}

createRoot(document.getElementById('root')).render(<App/>);
