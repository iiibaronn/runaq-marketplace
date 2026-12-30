import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, Mail, MessageCircle, Phone, ShoppingBag } from 'lucide-react';
import { categories } from '../catalog.mjs';
import { asciiDigits, formatLocalPhone, localPhone } from '../phone.mjs';

export const formatPrice = value => new Intl.NumberFormat('ar-LY',{maximumFractionDigits:3}).format(value/1000)+' د.ل';
export const waSupport = 'https://wa.me/218944111082';
// Arabic wordmark typeset in Thmanyah Serif Display Medium.
export function RunaqMark() {
  return <svg className="runaq-mark" role="img" aria-label="رونق" viewBox="8 -681 1615 952" fill="currentColor">
    <path d="M588 1V0H590C591 18 590 38 588 59C524 94 402 132 285 132C129 132 44 67 44 -47C44 -81 51 -126 65 -183L49 -185C30 -124 10 -44 10 30C10 202 115 269 262 269C372 269 489 231 562 180C588 126 604 70 610 0H633C665 0 682 -17 682 -49V-139H608C589 -324 502 -387 424 -387C318 -387 260 -270 260 -165C260 -77 294 1 389 1ZM277 -194C277 -227 318 -259 384 -259C454 -259 525 -223 563 -139H394C328 -139 277 -155 277 -194ZM560 -546C560 -547 560 -557 560 -558L488 -630L423 -564L357 -630L285 -557V-547L357 -474L423 -540L488 -474ZM817 -425H802L751 -305C795 -253 840 -191 854 -158C799 -147 735 -139 679 -139C647 -139 630 -122 630 -90V0C702 0 771 -18 827 -47L862 -143C875 -179 881 -215 879 -250L899 -298L821 -419C819 -421 818 -423 817 -425ZM844 -590C845 -590 845 -601 844 -602L767 -679L690 -601V-590L767 -513ZM1136 229C1233 123 1304 4 1304 -150C1304 -299 1237 -417 1133 -417C1048 -417 966 -336 966 -202C966 -99 1015 -40 1095 -40C1156 -40 1240 -70 1287 -122C1287 -118 1288 -114 1288 -109C1288 4 1148 121 943 137V152ZM1112 -167C1022 -167 981 -189 981 -226C981 -265 1029 -289 1080 -289C1150 -289 1229 -246 1266 -184C1234 -176 1172 -167 1112 -167ZM1451 -269C1502 -206 1561 -133 1580 -77C1536 47 1416 122 1247 138V153L1439 231C1529 131 1600 -21 1600 -146C1600 -158 1599 -170 1597 -182L1621 -238L1516 -387H1501Z"/>
  </svg>;
}
export function Brand() {
  return <span className="brand"><RunaqMark/><b lang="en" dir="ltr">RUNAQ</b></span>;
}
export async function api(path,data) {
  const r = await fetch('/api'+path,data===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  if (!r.headers.get('content-type')?.includes('application/json')) throw new Error('خدمة رونق لا تستجيب حاليًا. حاول مجددًا.');
  const result = await r.json();
  if (!r.ok) throw new Error(result.error || 'حدث خطأ. حاول مجددًا.');
  return result;
}
export function useData(path) {
  const [state,set] = useState({});
  const [revision,bump] = useState(0);
  const reload=useCallback(()=>bump(n=>n+1),[]);
  useEffect(()=>{
    if (!path) return;
    let active=true;
    api(path).then(data=>active&&set({path,data}), error=>active&&set({path,error:error.message}));
    return ()=>{active=false;};
  },[path,revision]);
  return {...(state.path===path?state:{}),reload};
}
let revealObserver;
export function Reveal({as:Tag='div',className='',children,style,...rest}) {
  const node=useRef(null);
  useEffect(()=>{
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const el=node.current;
    revealObserver ??= new IntersectionObserver(entries=>{
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add('entered-view');
        revealObserver.unobserve(entry.target);
      }
    },{threshold:.08});
    revealObserver.observe(el);
    return ()=>revealObserver.unobserve(el);
  },[]);
  return <Tag ref={node} className={className} style={style} {...rest}>{children}</Tag>;
}
export function PhoneField({value,onChange,name='phone',label='رقم الهاتف',required=true}) {
  function update(event) {
    const input=event.currentTarget;
    const local=localPhone(input.value);
    const digits=local.slice(0,9);
    const left=asciiDigits(input.value.slice(0,input.selectionStart)).replace(/[^0-9]/g,'').length;
    const prefixDigits=asciiDigits(input.value).replace(/[^0-9]/g,'').length-local.length;
    const formatted=formatLocalPhone(digits);
    const caret=formatLocalPhone(digits.slice(0,Math.max(0,left-prefixDigits))).length;
    onChange(digits);
    requestAnimationFrame(()=>{
      if (document.activeElement===input && input.value===formatted) input.setSelectionRange(caret,caret);
    });
  }
  return <label className="field">{label}
    <span className="phone-field" dir="ltr">
      <b>+218</b>
      <input aria-label={name==='phone'?'رقم الهاتف المحلي':label} aria-describedby={name+'-format'} type="tel" inputMode="numeric"
        autoComplete="tel-national" name={name} placeholder="91 123 45 67" pattern="9[0-9] [0-9]{3} [0-9]{2} [0-9]{2}"
        value={formatLocalPhone(value)} onChange={update} required={required}/>
    </span>
    <small id={name+'-format'}>رقمان للشبكة، ثم سبعة أرقام للمشترك.</small>
  </label>;
}
export function ErrorText({children}) {
  return children?<p className="error" role="alert">{children}</p>:null;
}
export function LoadingLines() {
  return <div className="loading-lines" aria-hidden="true">
    <span className="loading-fill loading-line"/><span className="loading-fill loading-line"/><span className="loading-fill loading-line"/>
  </div>;
}
export function Busy({error,message='جارٍ التحميل…',children}) {
  if (error) return <div className="empty"><ErrorText>{error}</ErrorText></div>;
  return <div className="loading-state">
    <p className="subtle" role="status">{message}</p>
    {children ?? <div className="panel"><LoadingLines/></div>}
  </div>;
}
export function LoadingProducts() {
  return <div className="products" aria-hidden="true">
    {Array.from({length:4},(_,i)=><div className="product loading-product" key={i}>
      <div className="product-photo loading-fill"/>
      <div className="product-meta"><LoadingLines/></div>
    </div>)}
  </div>;
}
export function Empty({children}) {
  return <div className="empty"><ShoppingBag size={26} strokeWidth={1.4}/><p>{children}</p></div>;
}
function CardGallery({product,Link,to}){
  const rail=useRef(null);
  const [index,setIndex]=useState(0);
  const [active,setActive]=useState(false);
  const photos=product.images;
  const label=[photos[index]?.shape,photos[index]?.color].filter(Boolean).join(' · ');
  function move(i){
    const node=rail.current;
    setActive(true);
    node.scrollTo({left:-i*node.clientWidth,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  }
  return <div className="card-gallery" onPointerDown={()=>setActive(true)} onFocus={()=>setActive(true)}
    onKeyDown={e=>{
      if(e.key!=='ArrowRight'&&e.key!=='ArrowLeft')return;
      e.preventDefault();
      move(Math.min(photos.length-1,Math.max(0,index+(e.key==='ArrowLeft'?1:-1))));
    }}>
    <div className="card-rail" ref={rail} dir="rtl" onScroll={e=>{
      const el=e.currentTarget;
      setActive(true);
      setIndex(Math.min(photos.length-1,Math.round(Math.abs(el.scrollLeft)/el.clientWidth)));
    }}>
      {photos.map((photo,i)=><Link key={i} to={to+'&photo='+i+'&expand=1'} className="product-photo"
        tabIndex={i===index?0:-1} aria-label={product.name+'، صورة '+(i+1)}>
        {(!i||active&&Math.abs(i-index)<=1)&&<img draggable="false" loading={i?'eager':'lazy'} decoding="async" src={photo.src} alt={photo.shape||photo.color||product.name}/>}
      </Link>)}
    </div>
    <bdi className="card-count" dir="ltr">{index+1} / {photos.length}</bdi>
    {label&&<span className="card-label">{label}</span>}
    {index>0&&<button type="button" className="step prev" aria-label="الصورة السابقة" onClick={()=>move(index-1)}>›</button>}
    {index<photos.length-1&&<button type="button" className="step next" aria-label="الصورة التالية" onClick={()=>move(index+1)}>‹</button>}
  </div>;
}
export function ProductCard({product,store,Link}) {
  const to='/product/'+product.id+'?store='+encodeURIComponent(product.store);
  return <Reveal as="article" className="product">
    {product.images?.length>1?<CardGallery key={product.id} {...{product,Link,to}}/>:<Link className="product-photo" to={'/product/'+product.id+'?store='+encodeURIComponent(product.store)} aria-label={product.name}>
      {product.image?<img src={product.image} alt="" loading="lazy" decoding="async" />:<ShoppingBag size={42} strokeWidth={1}/>}
    </Link>}
    <div className="product-meta"><div><Link className="product-store" to={'/merchant/'+product.store}>{store?.logo&&<img src={store.logo} alt="" loading="lazy"/>}{store?.name || categories[product.category]}</Link><h3><Link to={'/product/'+product.id+'?store='+encodeURIComponent(product.store)}>{product.name}</Link></h3><strong>{formatPrice(product.price)}</strong></div>
      <Link to={'/product/'+product.id+'?store='+encodeURIComponent(product.store)} className="circle" aria-label={'عرض '+product.name}><ArrowLeft size={17}/></Link></div>
  </Reveal>;
}
export function Footer({Link,onSuggest}) {
  return <footer className="footer">
    <div className="wrap">
      <div className="footer-grid">
        <div><Link to="/" aria-label="رونق الرئيسية"><Brand/></Link><p>تسوّق من بيتك، وخلي طلبك يوصل لعندك.</p>
          <button type="button" className="button secondary idea-footer" aria-haspopup="dialog" onClick={onSuggest}>شاركنا اقتراحك <ArrowLeft size={17}/></button></div>
        <div><h3>رونق</h3><Link to="/about">قصتنا ومن نحن</Link><Link to="/catalog">تصفّح المنتجات</Link><Link to="/auth?role=seller&mode=signup">افتح متجرك</Link></div>
        <div><h3>تواصل معنا</h3><a href="tel:+218944111082"><Phone size={16}/><bdi>0944111082</bdi></a><a href="mailto:runaqstoree@gmail.com"><Mail size={16}/><bdi>runaqstoree@gmail.com</bdi></a><a href={waSupport} target="_blank" rel="noreferrer"><MessageCircle size={16}/>واتساب رونق</a></div>
      </div>
      <div className="footer-base"><span>© {new Date().getFullYear()} رونق</span><div className="social"><a href="tel:+218944111082" aria-label="اتصل بنا"><Phone size={18}/></a><a href="mailto:runaqstoree@gmail.com" aria-label="راسلنا بالبريد"><Mail size={18}/></a><a href={waSupport} target="_blank" rel="noreferrer" aria-label="تواصل مع دعم رونق عبر واتساب"><MessageCircle size={18}/></a></div></div>
    </div>
  </footer>;
}
export function Notice({children}) {
  return <p className="notice" role="status"><Check size={17}/>{children}</p>;
}
