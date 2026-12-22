import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Pause, Play } from 'lucide-react';

const services=[
  ['محلات بلادنا','تسوّق من متاجر ليبية','/catalog'],
  ['دوّر على اللي تبيه','ابحث بالاسم أو القسم','/catalog'],
  ['اسأل التاجر','تواصل من صفحة المنتج','/catalog'],
  ['شن الرائج؟','شوف اختيارات المتسوّقين','/trending'],
];
const count=services.length;

export function ProductOffers({Link}) {
  const [index,setIndex]=useState(0);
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
      if(!document.hidden) setIndex(i=>(i+1)%count);
    },1500);
    return ()=>clearInterval(timer);
  },[paused,holding,visible]);

  function finish(e){
    if(!start.current) return;
    const dx=e.clientX-start.current.x, dy=e.clientY-start.current.y;
    start.current=null;
    setHolding(false);
    dragged.current=Math.abs(dx)>9;
    if(Math.abs(dx)>32 && Math.abs(dx)>Math.abs(dy))
      setIndex(i=>(i+count+(dx>0?1:-1))%count);
  }
  return <section className="promos" aria-label="اختيارات رونق" aria-roledescription="عرض شرائح">
    <div className="promo-head">
      <h2>اختيارات رونق</h2>
      <button aria-label={paused?'تشغيل العرض':'إيقاف العرض مؤقتًا'} onClick={()=>setPaused(!paused)}>
        {paused?<Play size={16}/>:<Pause size={16}/>}
      </button>
    </div>
    <div ref={stage} className="promo-stage"
      onPointerDown={e=>{
        if(!e.isPrimary) return;
        dragged.current=false;
        start.current={x:e.clientX,y:e.clientY};
        e.target.setPointerCapture(e.pointerId);
        setHolding(true);
      }}
      onPointerUp={finish} onPointerCancel={()=>{start.current=null;setHolding(false)}}
      onFocus={e=>{if(e.target.matches(':focus-visible')) setPaused(true)}}>
      {services.map(([title,copy,to],i)=>{
        const position=(i-index+count)%count;
        return <Link key={title} to={to} draggable={false} className={'promo promo-'+i}
          data-position={position} tabIndex={position?-1:0} aria-hidden={!!position}
          onClick={e=>{if(e.detail && dragged.current) e.preventDefault()}}>
          <div><strong>{title}</strong><span>{copy} <ArrowLeft size={16}/></span></div>
          <i aria-hidden="true"/>
        </Link>;
      })}
      <div className="promo-dots" onPointerDown={e=>e.stopPropagation()}>
        {services.map(([title],i)=><button key={title} aria-label={title} aria-pressed={index===i}
          onClick={()=>{setIndex(i);setPaused(true)}}/>)}
      </div>
    </div>
  </section>;
}
