import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, Mail, MessageCircle, Phone, ShoppingBag } from 'lucide-react';
import { categories } from '../catalog.mjs';

export const formatPrice = value => new Intl.NumberFormat('ar-LY',{maximumFractionDigits:3}).format(value/1000)+' د.ل';
export const waSupport = 'https://wa.me/218944111082';
export function Brand() {
  return <span className="brand"><span>رونق</span><b lang="en" dir="ltr">RUNAQ</b></span>;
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
export function PhoneField({value,onChange}) {
  return <label className="field">رقم الهاتف<span className="phone-field" dir="ltr"><b>+218</b><input aria-label="رقم الهاتف المحلي" type="tel" inputMode="numeric" autoComplete="tel-national" name="phone" placeholder="9X XXX XXXX" value={value} onChange={onChange} required /></span></label>;
}
export function ErrorText({children}) {
  return children?<p className="error" role="alert">{children}</p>:null;
}
export function Busy({error,message='جارٍ التحميل…'}) {
  return <div className="empty">{error?<ErrorText>{error}</ErrorText>:<p role="status">{message}</p>}</div>;
}
export function Empty({children}) {
  return <div className="empty"><ShoppingBag size={26} strokeWidth={1.4}/><p>{children}</p></div>;
}
export function ProductCard({product,store,Link}) {
  return <Reveal as="article" className="product">
    <Link className="product-photo" to={'/product/'+product.id+'?store='+encodeURIComponent(product.store)} aria-label={product.name}>
      {product.image?<img src={product.image} alt="" loading="lazy" decoding="async" />:<ShoppingBag size={42} strokeWidth={1}/>}
      {store?.featured===1&&<span className="product-badge">متجر مميّز</span>}
    </Link>
    <div className="product-meta"><div><Link className="subtle" to={'/merchant/'+product.store}>{store?.display || categories[product.category]}</Link><h3><Link to={'/product/'+product.id+'?store='+encodeURIComponent(product.store)}>{product.name}</Link></h3><strong>{formatPrice(product.price)}</strong></div>
      <Link to={'/product/'+product.id+'?store='+encodeURIComponent(product.store)} className="circle" aria-label={'عرض '+product.name}><ArrowLeft size={17}/></Link></div>
  </Reveal>;
}
export function Footer({Link}) {
  return <footer className="footer">
    <div className="wrap">
      <div className="footer-grid">
        <div><Link to="/" aria-label="رونق الرئيسية"><Brand/></Link><p>تسوّق من بيتك، وخلي طلبك يوصل لعندك.</p></div>
        <div><h3>رونق</h3><Link to="/about">قصتنا ومن نحن</Link><Link to="/catalog">تصفّح المنتجات</Link><Link to="/auth?role=seller&mode=signup">افتح متجرك</Link></div>
        <div><h3>تواصل معنا</h3><a href="tel:+218944111082"><Phone size={16}/><bdi>0944111082</bdi></a><a href="mailto:runaqstoree@gmail.com"><Mail size={16}/><bdi>runaqstoree@gmail.com</bdi></a><a href={waSupport} target="_blank" rel="noreferrer"><MessageCircle size={16}/>واتساب رونق</a></div>
      </div>
      <div className="footer-base"><span>© {new Date().getFullYear()} رونق</span><div className="social"><a href="tel:+218944111082" aria-label="اتصل بنا"><Phone size={18}/></a><a href="mailto:runaqstoree@gmail.com" aria-label="راسلنا بالبريد"><Mail size={18}/></a><a href={waSupport} target="_blank" rel="noreferrer" aria-label="تواصل عبر واتساب"><MessageCircle size={18}/></a></div></div>
    </div>
  </footer>;
}
export function Notice({children}) {
  return <p className="notice" role="status"><Check size={17}/>{children}</p>;
}
