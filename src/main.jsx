import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { TabBar } from 'glisse';
import 'glisse/styles.css';
import {
  ArrowLeft, ArrowUpLeft, Camera, ChevronDown, ChevronRight, ChevronUp, CircleUserRound, Gem, Heart, House,
  LayoutGrid, Leaf, MapPin, MessageCircle, Search, Shirt, ShoppingBag, Sparkles, Store, UserRound, X,
} from 'lucide-react';
import { categories } from '../catalog.mjs';
import { api, Brand, Busy, Empty, ErrorText, Footer, formatPrice, Notice, ProductCard, Reveal, useData } from './ui.jsx';
import { Account, Auth, Dashboard, Reset } from './account.jsx';
import './style.css';

let routeTo;
function Link({to,children,onClick,...props}) {
  return <a href={to} onClick={e=>{
    onClick?.(e);
    if (!e.defaultPrevented && e.button===0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      routeTo(to);
    }
  }} {...props}>{children}</a>;
}
const navItems = [
  {value:'/account',label:'حسابي',icon:<UserRound/>},
  {value:'/trending',label:'الرائج',icon:<Sparkles/>},
  {value:'/catalog',label:'الأقسام',icon:<LayoutGrid/>},
  {value:'/',label:'الرئيسية',icon:<House/>},
];
const filters={fashion:Shirt,beauty:Sparkles,home:House,tech:Camera,gifts:Gem};

function App() {
  const [location,setLocation]=useState(window.location.pathname+window.location.search);
  const [account,setAccount]=useState(undefined);
  const [searchOpen,setSearchOpen]=useState(false);
  const [query,setQuery]=useState('');
  useEffect(()=>{
    api('/session').then(r=>setAccount(r.account),()=>setAccount(null));
    const pop=()=>{setLocation(window.location.pathname+window.location.search);setSearchOpen(false);};
    window.addEventListener('popstate',pop);
    return ()=>window.removeEventListener('popstate',pop);
  },[]);
  routeTo=to=>{
    if (to===location) { window.scrollTo({top:0});setSearchOpen(false);return; }
    history.pushState(null,'',to);
    setLocation(to);
    setSearchOpen(false);
    window.scrollTo({top:0,behavior:'instant'});
  };
  const url=new URL(location,window.location.origin);
  const path=url.pathname;
  const params=url.searchParams;
  const catalog=useData(['/','/catalog','/trending'].includes(path)||path.startsWith('/product/')?'/catalog':null);
  const active=path==='/'||path==='/trending'?path:path.startsWith('/account')||['/auth','/dashboard','/reset-password'].includes(path)?'/account':'/catalog';
  const accountProps={account,setAccount,go:routeTo,Link,params};
  let page;
  if (path==='/') page=<Home data={catalog}/>;
  else if (['/catalog','/trending'].includes(path)) page=<Catalog data={catalog} category={params.get('category')} query={params.get('q')||''} trending={path==='/trending'}/>;
  else if (path.startsWith('/merchant/')) page=<Merchant key={path} slug={path.split('/')[2]} profile account={account}/>;
  else if (path.startsWith('/store/')) page=<Merchant key={path} slug={path.split('/')[2]} account={account}/>;
  else if (path.startsWith('/product/')) page=<Product key={path} id={Number(path.split('/')[2])} storeSlug={params.get('store')} data={catalog} account={account} current={location}/>;
  else if (path==='/about') page=<About/>;
  else if (path==='/auth') page=<Auth key={location} {...accountProps}/>;
  else if (path==='/reset-password') page=<Reset key={location} {...accountProps}/>;
  else if (path==='/account') page=<Account {...accountProps}/>;
  else if (path==='/dashboard') page=<Dashboard {...accountProps}/>;
  else page=<div className="wrap page"><Empty>الصفحة غير موجودة.</Empty><Link className="button" to="/">العودة للرئيسية</Link></div>;
  return <>
    <div className="welcome">أهلاً بيك في رونق، سوقك الليبي من بيتك <Leaf size={13}/></div>
    <header className="header"><div className="wrap header-row">
      <Link to="/" aria-label="رونق الرئيسية"><Brand/></Link>
      <nav className="header-nav" aria-label="روابط الموقع"><Link to="/catalog">الأقسام</Link><Link to="/trending">الأكثر رواجًا</Link><Link to="/about">من نحن</Link></nav>
      <div className="header-actions">
        <button className="circle" aria-label={searchOpen?'إغلاق البحث':'فتح البحث'} aria-expanded={searchOpen} onClick={()=>setSearchOpen(!searchOpen)}>{searchOpen?<X size={18}/>:<Search size={18}/>}</button>
        <Link to="/account" className="circle header-account" aria-label="حسابي"><CircleUserRound size={19}/></Link>
        <Link to={account?.role==='seller'?'/dashboard':'/auth?role=seller&mode=signup'} className="button small merchant-action"><Store size={16}/>للتجّار</Link>
      </div>
    </div>{searchOpen&&<form className="wrap quick-search" onSubmit={e=>{e.preventDefault();routeTo('/catalog?q='+encodeURIComponent(query.trim()));}}><input aria-label="ابحث في رونق" autoFocus value={query} onChange={e=>setQuery(e.target.value)} placeholder="شن تدور عليه؟"/><button className="button">بحث</button></form>}</header>
    <main id="content">{page}</main>
    <Footer Link={Link}/>
    <nav className="dock" aria-label="التنقل السريع" data-theme="light">
      <TabBar className="dock-tab-bar" dir="ltr" aria-label="أقسام رونق" items={navItems} value={active} onValueChange={routeTo}/>
    </nav>
  </>;
}

function Hero() {
  const video=useRef(null);
  useEffect(()=>{
    const media=video.current;
    const reduced=matchMedia('(prefers-reduced-motion: reduce)');
    let visible=false;
    const playback=()=>{
      if (visible && !reduced.matches && !document.hidden) media.play().catch(()=>{});
      else media.pause();
    };
    const observer=new IntersectionObserver(([entry])=>{
      visible=entry.isIntersecting;
      playback();
    },{threshold:.05});
    observer.observe(media);
    reduced.addEventListener('change',playback);
    document.addEventListener('visibilitychange',playback);
    return ()=>{
      observer.disconnect();
      reduced.removeEventListener('change',playback);
      document.removeEventListener('visibilitychange',playback);
      media.pause();
    };
  },[]);
  return <section className="hero" aria-labelledby="welcome-heading">
    <div className="campaign-media">
      <img src="/media/runaq-welcome.webp" alt="رونق RUNAQ" width="1200" height="900" fetchPriority="high"/>
      <video ref={video} muted loop playsInline preload="none" poster="/media/runaq-welcome.webp" aria-hidden="true">
        <source src="/media/runaq-welcome.mp4" type="video/mp4"/>
      </video>
    </div>
    <div className="hero-stripe">
      <div><h1 id="welcome-heading">جمعنالك كل شيء<br/>في مكان واحد.</h1>
        <p>تسوّق من بيتك من متاجر ليبية، وكل شيء يوصلك لعندك.</p>
      </div>
      <Link to="/catalog" className="button">تسوّق الآن <ArrowLeft size={19}/></Link>
    </div>
  </section>;
}

function ProductOffers({data}) {
  const rail=useRef(null);
  const [atStart,setAtStart]=useState(true);
  const [atEnd,setAtEnd]=useState(true);
  const available=data?.products ?? [];
  const priority=new Map();
  for (const product of available) {
    if (!priority.has(product.category)) priority.set(product.category,product);
  }
  const picks=[...priority.values(),...available.filter(p=>priority.get(p.category)?.id!==p.id)].slice(0,8);

  useEffect(()=>{
    const list=rail.current;
    if (!list?.firstElementChild) return;
    const first=list.firstElementChild;
    const last=list.lastElementChild;
    const observer=new IntersectionObserver(entries=>{
      for (const entry of entries) {
        if (entry.target===first) setAtStart(entry.intersectionRatio>=.98);
        if (entry.target===last) setAtEnd(entry.intersectionRatio>=.98);
      }
    },{root:list,threshold:.98});
    observer.observe(first);
    observer.observe(last);
    return ()=>observer.disconnect();
  },[data]);

  function move(direction) {
    const list=rail.current;
    const item=list.firstElementChild;
    const horizontal=list.scrollWidth>list.clientWidth+2;
    const gap=parseFloat(getComputedStyle(list).gap);
    const distance=(horizontal?item.offsetWidth:item.offsetHeight)+gap;
    list.scrollBy({
      left:horizontal?-distance*direction:0,
      top:horizontal?0:distance*direction,
      behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',
    });
  }

  return <aside className="offers" aria-labelledby="offers-title">
    <div className="offers-head">
      <h2 id="offers-title">اختيارات رونق</h2>
      {picks.length>1&&<div className="offers-controls">
        <button type="button" className="circle" aria-label="المنتج السابق" aria-controls="runaq-offers" aria-disabled={atStart} onClick={()=>!atStart&&move(-1)}><ChevronUp size={16}/></button>
        <button type="button" className="circle" aria-label="المنتج التالي" aria-controls="runaq-offers" aria-disabled={atEnd} onClick={()=>!atEnd&&move(1)}><ChevronDown size={16}/></button>
      </div>}
    </div>
    {picks.length>0?<ul className="offers-scroll" ref={rail} id="runaq-offers">
      {picks.map(p=><li key={p.id}><Link className="offer-card" to={'/product/'+p.id+'?store='+encodeURIComponent(p.store)}>
        <div className="offer-image">
          {p.image?<img src={p.image} alt="" loading="lazy" decoding="async"/>:<ShoppingBag size={28} strokeWidth={1.4}/>}
        </div>
        <span className="offer-info"><span>{p.name}</span><strong>{formatPrice(p.price)}</strong></span>
        <ArrowUpLeft className="offer-arrow" size={16}/>
      </Link></li>)}
    </ul>:<Link to="/catalog" className="offers-empty text-link">تصفّح المنتجات <ArrowLeft size={16}/></Link>}
  </aside>;
}
function CategoryList({selected}) {
  return <div className="category-list">
    {Object.entries(categories).map(([key,label])=>{
      const Icon=filters[key];
      return <Link className={selected===key?'category current':'category'} key={key} to={'/catalog?category='+key} aria-current={selected===key?'page':undefined}><Icon size={21} strokeWidth={1.55}/><span>{label}</span><ArrowUpLeft size={15} className="category-arrow"/></Link>;
    })}
  </div>;
}
function Grid({products,shops}) {
  const bySlug=Object.fromEntries(shops.map(shop=>[shop.slug,shop]));
  return products.length?<div className="products">{products.map(product=><ProductCard key={product.id} {...{product,Link}} store={bySlug[product.store]}/>)}</div>:<Empty>ما فيش منتجات مطابقة.</Empty>;
}
function Home({data}) {
  return <>
    <div className="wrap landing"><Hero/><ProductOffers data={data.data}/></div>
    <section className="wrap section" aria-labelledby="browse-heading">
      <Reveal className="section-head"><h2 id="browse-heading">تسوّق حسب القسم</h2><Link to="/catalog" className="text-link">كل المنتجات <ArrowLeft size={16}/></Link></Reveal>
      <CategoryList/>
    </section>
    <section className="wrap section" aria-labelledby="trends-heading">
      <Reveal className="section-head"><div><h2 id="trends-heading">الأكثر رواجًا</h2><p>تشكيلة من المتاجر الليبية، في مكان واحد.</p></div><Link to="/trending" className="text-link">شوف التشكيلة <ArrowLeft size={16}/></Link></Reveal>
      {data.data?<Grid products={data.data.products.slice(0,8)} shops={data.data.shops}/>:<Busy error={data.error}/>}
    </section>
    <section className="story-feature">
      <Reveal className="wrap editorial">
        <div className="editorial-photo"><img alt="أغراض منزلية مختارة" src="/media/coffee.jpg" loading="lazy"/><img alt="تفاصيل من تشكيلة رونق" src="/media/bag.jpg" loading="lazy"/></div>
        <div><h2>من تجّار بلادنا.<br/>إلى باب بيتك.</h2><p>بدأ رونق من فكرة بسيطة: نخلي التسوّق من المحلات الليبية أسهل، ونقرّب كل تاجر من زباينه.</p><Link to="/about" className="button">اقرأ قصتنا <ArrowLeft size={18}/></Link></div>
      </Reveal>
    </section>
    <section className="wrap section more-products"><Reveal className="section-head"><h2>اكتشف المزيد</h2><Link to="/catalog" className="text-link">عرض الكل <ArrowLeft size={16}/></Link></Reveal>{data.data&&<Grid products={data.data.products.slice(8,16)} shops={data.data.shops}/>}</section>
  </>;
}
function Catalog({data,category,query,trending}) {
  const [search,setSearch]=useState(query);
  useEffect(()=>setSearch(query),[query]);
  const filtered=data.data?.products.filter(p=>(!categories[category]||p.category===category)&&(!query||p.name.includes(query)||categories[p.category].includes(query)));
  return <div className="wrap page">
    <div className="page-head"><h1>{trending?'الأكثر رواجًا':categories[category]||'تسوّق في رونق'}</h1><p>{trending?'منتجات المتاجر المشتركة أولاً، ثم المنتجات الأكثر طلبًا.':'اكتشف المنتجات، أو تصفّح حسب الصنف.'}</p></div>
    <form className="catalog-search" onSubmit={e=>{e.preventDefault();const p=new URLSearchParams();if(category)p.set('category',category);if(search.trim())p.set('q',search.trim());routeTo((trending?'/trending':'/catalog')+(p.size?'?'+p:''));}}><input aria-label="بحث عن منتج" value={search} onChange={e=>setSearch(e.target.value)} placeholder="ابحث عن منتج"/><button className="button"><Search size={17}/>بحث</button></form>
    {!trending&&<CategoryList selected={category}/>}
    <div className="catalog-grid">{data.data?<Grid products={filtered} shops={data.data.shops}/>:<Busy error={data.error}/>}</div>
  </div>;
}
function Merchant({slug,profile,account}) {
  const state=useData('/merchant/'+encodeURIComponent(slug||''));
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  if (!state.data) return <div className="wrap page"><Busy error={state.error}/></div>;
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
      <div className="merchant-avatar">{store.logo?<img src={store.logo} alt=""/>:profile?<UserRound size={32}/>:<Store size={32}/>}</div>
      <div><h1>{profile?store.display:store.name}</h1><p>{profile?store.name:store.display}</p>{store.story&&<p>{store.story}</p>}</div>
      <div className="profile-actions">
        {profile&&account?.slug!==slug&&<button className="button" disabled={busy} onClick={follow}><Heart size={18} fill={following?'currentColor':'none'}/>{following?'إلغاء المتابعة':'تابع حساب التاجر'}</button>}
        <Link className="button secondary" to={(profile?'/store/':'/merchant/')+slug}>{profile?'صفحة المتجر':'حساب التاجر'}<ArrowLeft size={17}/></Link>
      </div>
    </section><ErrorText>{error}</ErrorText>
    <div className="section-head"><h2>المنتجات</h2></div><Grid products={products} shops={[store]}/>
  </div>;
}
function Product({id,storeSlug,data,account,current}) {
  const common=data.data?.products.find(p=>p.id===id);
  const merchant=useData((common?.store||storeSlug)?'/merchant/'+encodeURIComponent(common?.store||storeSlug):null);
  const product=merchant.data?.products.find(p=>p.id===id);
  const store=merchant.data?.store;
  const [selection,setSelection]=useState({name:account?.role==='buyer'?account.display:'',city:'',size:'',color:''});
  const [order,setOrder]=useState(null);
  const [checkout]=useState(()=>crypto.randomUUID());
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  if (!product || !store) return <div className="wrap page"><Busy error={merchant.error||data.error||(merchant.data||data.data&&!common&&!storeSlug?'المنتج غير متاح.':null)}/></div>;
  const ship=store.delivery[selection.city];
  const isDemo=['bayt','miraa','athar','sawt'].includes(store.slug);
  const update=e=>setSelection(old=>({...old,[e.target.name]:e.target.value}));
  async function submit(e) {
    e.preventDefault();setBusy(true);setError('');
    try {
      const result=await api('/order',{...selection,product:id,checkout});
      setOrder(result);
      window.location.assign(result.url);
    } catch(e){setError(e.message);}
    finally{setBusy(false);}
  }
  return <div className="wrap page">
    <Link to={'/store/'+store.slug} className="text-link back"><ChevronRight size={17}/>{store.name}</Link>
    <div className="product-detail">
      <div className="detail-photo">{product.image?<img src={product.image} alt={product.name}/>:<ShoppingBag size={50}/>}</div>
      <section className="panel"><Link to={'/merchant/'+store.slug} className="subtle">حساب {store.display}</Link><h1>{product.name}</h1><p className="price">{formatPrice(product.price)}</p>{product.description&&<p>{product.description}</p>}
        {order?<><Notice>تم تجهيز الطلب رقم {order.id}</Notice><a className="button" href={order.url}>افتح واتساب <MessageCircle size={18}/></a></>:<form className="form" onSubmit={submit}>
          {product.sizes.length>0&&<label className="field">المقاس<select name="size" value={selection.size} onChange={update} required><option value="">اختر المقاس</option>{product.sizes.map(s=><option key={s}>{s}</option>)}</select></label>}
          {product.colors.length>0&&<label className="field">اللون<select name="color" value={selection.color} onChange={update} required><option value="">اختر اللون</option>{product.colors.map(s=><option key={s}>{s}</option>)}</select></label>}
          <label className="field">اسمك<input name="name" autoComplete="name" required value={selection.name} onChange={update}/></label>
          <label className="field">المدينة<select name="city" value={selection.city} onChange={update} required><option value="">اختر المدينة</option>{Object.keys(store.delivery).map(city=><option key={city}>{city}</option>)}</select></label>
          {ship!==undefined&&<div className="total"><span>التوصيل {formatPrice(ship)}</span><strong>الإجمالي {formatPrice(product.price+ship)}</strong></div>}
          <ErrorText>{error}</ErrorText>
          <button className="button" disabled={busy||isDemo||!Object.keys(store.delivery).length}><MessageCircle size={19}/>{busy?'جارٍ تجهيز الطلب…':'اطلب عبر واتساب'}</button>
          {isDemo?<small>هذا المنتج من كتالوج العرض التجريبي.</small>:!Object.keys(store.delivery).length?<small>التاجر لم يفعّل التوصيل بعد.</small>:account?.role!=='buyer'&&<Link className="text-link" to={'/auth?next='+encodeURIComponent(current)}>سجّل الدخول لحفظ طلباتك وفواتيرك</Link>}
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
