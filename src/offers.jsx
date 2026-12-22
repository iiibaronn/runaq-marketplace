import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft } from 'lucide-react';

const services=[
  ['محلات بلادنا','تسوّق من متاجر ليبية','/catalog'],
  ['دوّر على اللي تبيه','ابحث بالاسم أو القسم','/catalog'],
  ['اسأل التاجر','تواصل من صفحة المنتج','/catalog'],
  ['شن الرائج؟','شوف اختيارات المتسوّقين','/trending'],
];
const count=services.length;

export function ProductOffers({Link}) {
  const [{index,previous,direction},setSlide]=useState({index:0,previous:null,direction:1});
  const queued=useRef(null);
  function move(step){
    // Finish the current pair before handling another swipe or dot.
    const panel=stage.current?.querySelector('.promo-track');
    const running=panel?.getAnimations?.().find(a=>a.animationName==='glide' && a.playState==='running');
    if(running){
      if(queued.current===null){
        running.finished.then(()=>{
          const next=queued.current;
          queued.current=null;
          if(stage.current) move(next);
        },()=>{queued.current=null});
      }
      queued.current=step;
      return;
    }
    setSlide(current=>({
      previous:current.index,
      index:(current.index+step+count)%count,
      direction:Math.sign(step),
    }));
  }
  const [paused,setPaused]=useState(()=>matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [visible,setVisible]=useState(false);
  const [holding,setHolding]=useState(false);
  const stage=useRef(null), start=useRef(null), dragged=useRef(false);
  useEffect(()=>{
    const observer=new IntersectionObserver(([entry])=>setVisible(entry.isIntersecting));
    observer.observe(stage.current);
    return ()=>observer.disconnect();
  },[]);
  useEffect(()=>{
    if(paused||holding||!visible) return;
    const timer=setInterval(()=>{
      if(!document.hidden) move(1);
    },3000);
    return ()=>clearInterval(timer);
  },[paused,holding,visible,index]);

  function finish(e){
    if(!start.current) return;
    const dx=e.clientX-start.current.x, dy=e.clientY-start.current.y;
    start.current=null;
    setHolding(false);
    dragged.current=Math.abs(dx)>9;
    if(Math.abs(dx)>32 && Math.abs(dx)>Math.abs(dy))
      move(dx>0?1:-1);
  }
  return <section className="promos" aria-label="اختيارات رونق" aria-roledescription="عرض شرائح">
    <div className="promo-head">
      <h2>اختيارات رونق</h2>
      <button className="promo-keyboard" onClick={()=>setPaused(!paused)}>
        {paused?'تشغيل العرض':'إيقاف العرض مؤقتًا'}
      </button>
    </div>
    <div ref={stage} className="promo-stage" data-direction={direction}
      onPointerDown={e=>{
        if(!e.isPrimary) return;
        dragged.current=false;
        start.current={x:e.clientX,y:e.clientY};
        e.target.setPointerCapture(e.pointerId);
        setHolding(true);
      }}
      onPointerUp={finish} onPointerCancel={()=>{start.current=null;setHolding(false)}}
      onFocus={e=>{if(e.target.matches(':focus-visible')) setPaused(true)}}>
      <div key={index} className="promo-track" data-moving={previous!==null}>
      {services.map(([title,copy,to],i)=>{
        if(i!==index && i!==previous) return null;
        const position=i===index?0:1;
        return <Link key={title} to={to} draggable={false} className={'promo promo-'+i}
          data-position={position} tabIndex={position?-1:0} aria-hidden={!!position}
          onClick={e=>{if(e.detail && dragged.current) e.preventDefault()}}>
          <div><strong>{title}</strong><span>{copy} <ArrowLeft size={16}/></span></div>
          <i aria-hidden="true"/>
        </Link>;
      })}
      </div>
      <div className="promo-dots" onPointerDown={e=>e.stopPropagation()}>
        {services.map(([title],i)=><button key={title} aria-label={title} aria-pressed={index===i}
          onClick={()=>{if(i!==index) move(i-index)}}/>)}
      </div>
    </div>
  </section>;
}
