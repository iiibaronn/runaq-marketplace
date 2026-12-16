import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, ChevronDown, ChevronUp, ShoppingBag } from 'lucide-react';
import { formatPrice } from './ui.jsx';

const wipeCurve=[
  [0,0],[.031,.006],[.134,.012],[.206,.023],[.278,.047],[.34,.07],[.412,.105],
  [.485,.158],[.546,.246],[.583,.55],[.62,.825],[.69,.90],[.79,.94],[.85,.956],
  [.93,.975],[1,1],
];
const offerWords={fashion:'الموضة',beauty:'الجمال',home:'البيت',tech:'التقنية',gifts:'هدايا'};
const layers=[['.offer-slide-word',.40],['.offer-slide-image',.15],['.offer-slide-info',.30]];

function coverage(time) {
  const end=wipeCurve.findIndex(([offset])=>offset>=time);
  if (end<=0) return time===0?0:1;
  const [from,start]=wipeCurve[end-1];
  const [to,finish]=wipeCurve[end];
  const k=(time-from)/(to-from);
  return start+(finish-start)*k*k*(3-2*k);
}

function animateOffer(outgoing,incoming,direction) {
  const options={duration:970,fill:'both'};
  const frames=Array.from({length:61},(_,step)=>{
    const offset=step/60;
    return {offset,cover:coverage(offset),arrival:1-Math.min(1,Math.max(0,(offset-.5)/.42))};
  });
  const wipe=outgoing.animate(frames.map(({offset,cover})=>({
    offset,
    clipPath:direction===1?'inset(0 '+cover*100+'% 0 0)':'inset(0 0 0 '+cover*100+'%)',
  })),options);
  const motion=layers.flatMap(([selector,depth])=>[
    outgoing.querySelector(selector).animate(frames.map(({offset,cover})=>({
      offset,transform:'translateX('+(-direction*cover*14)+'%)',
    })),options),
    incoming.querySelector(selector).animate(frames.map(({offset,arrival})=>({
      offset,transform:'translateX('+(direction*arrival*arrival*depth*100)+'%)',
    })),options),
  ]);
  return {finished:wipe.finished,cancel:()=>[wipe,...motion].forEach(animation=>animation.cancel())};
}

function readTint(image) {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=12;
  const context=canvas.getContext('2d',{willReadFrequently:true});
  if (!context) return;
  try {
    context.drawImage(image,0,0,12,12);
    const {data}=context.getImageData(0,0,12,12);
    const color=[0,0,0];
    let weight=0;
    for (let i=0;i<data.length;i+=4) {
      if (data[i+3]<128) continue;
      const max=Math.max(data[i],data[i+1],data[i+2]);
      const min=Math.min(data[i],data[i+1],data[i+2]);
      if (max<27 || min>237) continue;
      const contribution=1+(max-min)/70;
      for (let k=0;k<3;k++) color[k]+=data[i+k]*contribution;
      weight+=contribution;
    }
    if (weight) return 'rgb('+color.map(channel=>Math.round(channel/weight)).join(' ')+')';
  } catch { /* Cross-origin images keep their category color. */ }
}

function OfferSlide({product,previous=false,tint,onTint}) {
  return <div className={'offer-slide tone-'+product.category} data-previous={previous || undefined} aria-hidden={previous || undefined}
    style={{'--product-tint':tint ?? 'var(--offer-category)'}}>
    <div className="offer-slide-word" aria-hidden="true">{offerWords[product.category]}</div>
    <div className="offer-slide-image">
      {product.image?<img src={product.image} alt="" decoding="async" onLoad={e=>onTint(product.id,readTint(e.currentTarget))} />:<ShoppingBag size={40} strokeWidth={1.4}/>}
    </div>
    <div className="offer-slide-info">
      <div><strong>{product.name}</strong><span>{formatPrice(product.price)}</span></div>
      <ArrowLeft size={19} aria-hidden="true"/>
    </div>
  </div>;
}

function OffersCarousel({picks,Link}) {
  const rail=useRef(null);
  const stage=useRef(null);
  const scrollTimer=useRef(null);
  const lastScroll=useRef(0);
  const gesture=useRef(null);
  const queuedScroll=useRef(0);
  const suppressClick=useRef(false);
  const [slide,setSlide]=useState({index:0});
  const [tints,setTints]=useState({});
  function applyTint(id,tint) {
    if (tint) setTints(previous=>previous[id]===tint?previous:{...previous,[id]:tint});
  }
  const product=picks[slide.index];
  const animating=slide.previous!==undefined;
  const prefersStill=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;

  useEffect(()=>()=>clearTimeout(scrollTimer.current),[]);

  useLayoutEffect(()=>{
    if (!animating) return;
    const reduced=matchMedia('(prefers-reduced-motion: reduce)');
    const finish=()=>{
      const delta=queuedScroll.current;
      queuedScroll.current=0;
      setSlide(current=>{
        const index=Math.min(picks.length-1,Math.max(0,current.index+delta));
        if (index===current.index || reduced.matches) return {index};
        return {index,previous:current.index,direction:Math.sign(delta)};
      });
    };
    if (reduced.matches) {finish();return;}
    const outgoing=stage.current.querySelector('[data-previous]');
    const incoming=stage.current.querySelector('.offer-slide:not([data-previous])');
    const animation=animateOffer(outgoing,incoming,slide.direction);
    animation.finished.then(finish,()=>{});
    reduced.addEventListener('change',finish);
    return ()=>{
      animation.cancel();
      reduced.removeEventListener('change',finish);
    };
  },[animating,picks.length,slide.direction,slide.index]);

  function select(index,direction) {
    if (!picks[index] || index===slide.index || animating) return false;
    setSlide(prefersStill()?{index}:{index,previous:slide.index,direction});
    return true;
  }

  function move(index,direction) {
    if (!select(index,direction)) return;
    clearTimeout(scrollTimer.current);
    const list=rail.current;
    const item=list.children[index];
    const bounds=list.getBoundingClientRect();
    const card=item.getBoundingClientRect();
    if (list.scrollWidth>list.clientWidth+2) {
      list.scrollLeft+=Math.min(0,card.left-bounds.left)+Math.max(0,card.right-bounds.right);
    } else {
      list.scrollTop+=Math.min(0,card.top-bounds.top)+Math.max(0,card.bottom-bounds.bottom);
    }
    lastScroll.current=Math.abs(list.scrollLeft)+list.scrollTop;
  }

  function onScroll() {
    clearTimeout(scrollTimer.current);
    const list=rail.current;
    scrollTimer.current=setTimeout(()=>{
      const horizontal=list.scrollWidth>list.clientWidth+2;
      const position=horizontal?Math.abs(list.scrollLeft):list.scrollTop;
      const delta=position-lastScroll.current;
      if (Math.abs(delta)<2) return;
      const first=list.firstElementChild;
      const gap=parseFloat(getComputedStyle(list).gap);
      const step=(horizontal?first.offsetWidth:first.offsetHeight)+gap;
      const count=Math.max(1,Math.round(Math.abs(delta)/step));
      const direction=Math.sign(delta);
      lastScroll.current=position;
      if (stage.current.querySelector('[data-previous]')) {
        queuedScroll.current+=direction*count;
        return;
      }
      setSlide(current=>{
        const index=Math.min(picks.length-1,Math.max(0,current.index+direction*count));
        if (index===current.index) return current;
        return prefersStill()?{index}:{index,previous:current.index,direction};
      });
    },110);
  }

  function swipeStart(event) {
    gesture.current={id:event.pointerId,x:event.clientX,y:event.clientY};
    suppressClick.current=false;
  }

  function swipeEnd(event) {
    const start=gesture.current;
    gesture.current=null;
    if (!start || event.pointerId!==start.id) return;
    const distance=event.clientX-start.x;
    if (Math.abs(distance)<36 || Math.abs(distance)<=Math.abs(event.clientY-start.y)) return;
    suppressClick.current=true;
    const direction=distance<0?1:-1;
    move(slide.index+direction,direction);
  }

  function onKeyDown(event) {
    if (!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    const direction=['ArrowLeft','ArrowDown'].includes(event.key)?1:-1;
    move(slide.index+direction,direction);
  }

  return <aside className={'offers tone-'+product.category} aria-labelledby="offers-title"
    style={tints[product.id]?{'--product-tint':tints[product.id]}:undefined}>
    <div className="offers-head">
      <h2 id="offers-title">اختيارات رونق</h2>
      {picks.length>1&&<div className="offers-controls">
        <button type="button" className="circle" aria-label="المنتج السابق" aria-controls="runaq-offers"
          aria-disabled={slide.index===0 || animating} onClick={()=>move(slide.index-1,-1)}><ChevronUp size={16}/></button>
        <button type="button" className="circle" aria-label="المنتج التالي" aria-controls="runaq-offers"
          aria-disabled={slide.index===picks.length-1 || animating} onClick={()=>move(slide.index+1,1)}><ChevronDown size={16}/></button>
      </div>}
    </div>
    <div className="offer-stage" ref={stage} onPointerDown={swipeStart} onPointerUp={swipeEnd}
      onPointerCancel={()=>{gesture.current=null;}}>
      <Link className="offer-stage-link" to={'/product/'+product.id+'?store='+encodeURIComponent(product.store)}
        aria-label={'عرض '+product.name} onKeyDown={onKeyDown}
        onClick={event=>{if (animating || (event.detail && suppressClick.current)) event.preventDefault();suppressClick.current=false;}}>
        <OfferSlide key={product.id} product={product} tint={tints[product.id]} onTint={applyTint}/>
        {animating&&<OfferSlide key={picks[slide.previous].id} product={picks[slide.previous]} tint={tints[picks[slide.previous].id]} onTint={applyTint} previous/>}
      </Link>
    </div>
    <ul className="offers-scroll" ref={rail} id="runaq-offers" onScroll={onScroll}>
      {picks.map((item,index)=><li key={item.id}>
        <button type="button" className="offer-picker" aria-pressed={slide.index===index}
          onClick={()=>move(index,index>slide.index?1:-1)} onKeyDown={onKeyDown}>
          {item.image?<img src={item.image} alt="" loading="lazy" decoding="async"/>:<ShoppingBag size={20} strokeWidth={1.4}/>}
          <span>{item.name}</span>
        </button>
      </li>)}
    </ul>
  </aside>;
}

export function ProductOffers({data,loading,Link}) {
  const available=data?.products ?? [];
  const priority=new Map();
  for (const product of available) {
    if (!priority.has(product.category)) priority.set(product.category,product);
  }
  const picks=[...priority.values(),...available.filter(p=>priority.get(p.category)?.id!==p.id)].slice(0,8);
  if (picks.length) return <OffersCarousel key={picks.map(p=>p.id).join(',')} {...{picks,Link}}/>;
  return <aside className="offers" aria-labelledby="offers-title">
    <div className="offers-head"><h2 id="offers-title">اختيارات رونق</h2></div>
    {loading?<div className="loading-offers" aria-hidden="true">
      <div className="loading-fill loading-offer-preview"/>
      <div className="loading-fill loading-line"/>
      <div className="loading-fill loading-line"/>
    </div>:<Link to="/catalog" className="offers-empty text-link">تصفّح المنتجات <ArrowLeft size={16}/></Link>}
  </aside>;
}
