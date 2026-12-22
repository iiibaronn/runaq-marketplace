import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, Mail, MessageCircle, Phone, ShoppingBag } from 'lucide-react';
import { categories } from '../catalog.mjs';
import { asciiDigits, formatLocalPhone, localPhone } from '../phone.mjs';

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
export function ProductCard({product,store,Link}) {
  return <Reveal as="article" className="product">
    <Link className="product-photo" to={'/product/'+product.id+'?store='+encodeURIComponent(product.store)} aria-label={product.name}>
      {product.image?<img src={product.image} alt="" loading="lazy" decoding="async" />:<ShoppingBag size={42} strokeWidth={1}/>}
      {store?.featured===1&&<span className="product-badge">متجر مميّز</span>}
    </Link>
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
