(() => {
  'use strict';
  const $ = sel => document.querySelector(sel);
  const $$ = sel => Array.from(document.querySelectorAll(sel));
  const cn = document.documentElement.lang.startsWith('zh');
  const tr = (en, zh) => cn ? zh : en;
  const menu = $('.menu-button'), nav = $('nav');
  function toggleMenu(open) {
    menu.setAttribute('aria-expanded', String(open));
    nav.classList.toggle('menu-open',open);
    menu.textContent = open ? tr('Close','关闭') : tr('Menu','导航');
  }
  menu.addEventListener('click',()=>toggleMenu(!nav.classList.contains('menu-open')));
  document.addEventListener('click',e=>{ if(e.target!==menu && nav.classList.contains('menu-open')) toggleMenu(false); });
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape' && nav.classList.contains('menu-open')){ toggleMenu(false); menu.focus(); }
  });
  const bank = window.emriBank, lab = $('#waveform');
  if (!bank || !window.binaryOrbit) {
    lab.innerHTML = '<p class="wrap">'+tr('Waveform data could not be loaded. Please reload this page.','波形数据未能载入，请刷新页面。')+'</p>';
    return;
  }
  const START=0, END=3600, DETAIL=600, AUDIO_RATE=20000, TAU=2*Math.PI;
  const limit = (v,a,b)=>Math.max(a,Math.min(v,b));
  const signText = x => String(x).replace(/^-/, '−');
  const decimal = v => signText((Math.abs(v)<.05?0:v).toFixed(1));
  const put = (el,value) => { if(el.textContent!==value) el.textContent=value; };
  const el = {};
  for(const name of ['distance','seek','orbit','plot','pointer','toggle','start','speed','zoom','sound','csv','full','frequency','time','insight','bodies','distance-out'])
    el[name]=$('#gw-'+name);
  const stages=$$('[data-jump]'),eccs=$$('[data-ecc]'),views=$$('[data-view]'),toggles=$$('[data-pol]');
  const preset=new URLSearchParams(location.search);
  const pick=(key,arr,def)=>preset.has(key)&&arr.includes(+preset.get(key))?arr.indexOf(+preset.get(key)):def;
  let ecc=pick('e',bank.ecc,1),stage=pick('day',bank.days,0),view=pick('theta',bank.views,1);
  if(preset.has('d')&&Number.isFinite(+preset.get('d')))el.distance.value=preset.get('d');
  let time=START,from=START,to=END,dist=1;
  let model, chart, drawScene, playing=false, visible=false, raf=0, last=0, endedAt=0;
  let userPaused=false;
  let plus=true,cross=true,audio=null,source=null;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const colors=['#ffc07f','#6cdde3'];
  function interpolator(values) {
    const n=values.length-1;
    return t => {
      const i=limit(t/bank.dt,0,n), j=Math.min(n-1,Math.floor(i)), x=i-j;
      const a=values[j], b=values[j+1];
      const l=(j===0? b-a : (b-values[j-1])/2), r=(j===n-1?b-a:(values[j+2]-a)/2);
      return a+x*(l+x*(3*(b-a)-2*l-r+x*(2*(a-b)+l+r)));
    };
  }
  function makeModel() {
    const record=bank.series[ecc][stage],signal=record.views[view];
    const r=interpolator(record.radius), phi=interpolator(record.phi);
    const plus=interpolator(signal.plus),cross=interpolator(signal.cross);
    const freq=interpolator(record.freq);
    const peak=Math.max(...signal.plus.map(Math.abs),...signal.cross.map(Math.abs));
    const scale=Math.max(...record.views.map(v=>Math.max(...v.plus.map(Math.abs),...v.cross.map(Math.abs))));
    // Only the decorative wavefronts need orbital angles before the excerpt.
    const phase=t=>2*(t<0?phi(0)+t*(phi(2)-phi(0))/2:phi(t));
    return {r,phi,phase,freq,peak,scale,record,signal,plus:t=>plus(t)/dist,cross:t=>cross(t)/dist,
      amp:t=>Math.hypot(plus(t),cross(t)),minutes:t=>t/60};
  }

  function fit(canvas) {
    const w=canvas.clientWidth,h=canvas.clientHeight;
    const r=Math.min(devicePixelRatio||1,2.5);
    const W=Math.round(w*r),H=Math.round(h*r);
    if (canvas.width!==W||canvas.height!==H){canvas.width=W;canvas.height=H;}
    const c=canvas.getContext('2d');
    c.setTransform(r,0,0,r,0,0);
    return {c,w,h};
  }
  function niceStep(x) {
    const scale=10**Math.floor(Math.log10(x));
    return scale*[1,2,2.5,5,10].find(k=>k>=x/scale);
  }
  function plot() {
    const {c,w,h}=fit(el.plot);
    fit(el.pointer);
    if (!w||!h) return;
    const top=9, bottom=h-25, mid=(top+bottom)/2;
    const left=w<440?32:42, right=w-8;
    const x=t=> left+(right-left)*(t-from)/(to-from);
    // A fixed inclination-independent scale makes projection effects visible.
    const ymax=Math.ceil(model.scale/Math.min(1,dist)*10)/10;
    const y=v=>mid-v*(mid-top)/ymax;
    chart={w,h,x,y,top,bottom,left,right,mid};
    el.seek.style.left=left+'px';el.seek.style.width='calc(100% - '+(left+8)+'px)';
    c.clearRect(0,0,w,h);
    c.font='12px "DM Mono", monospace';
    c.fillStyle='#a8becb'; c.textBaseline='middle'; c.textAlign='right';
    const line=(x1,y1,x2,y2,style)=>{
      c.strokeStyle=style;c.beginPath();c.moveTo(x1,y1);c.lineTo(x2,y2);c.stroke();
    };
    c.lineWidth=1;
    for(const v of [ymax,0,-ymax]){
      c.fillText(signText(v?v.toFixed(1):0),left-7,y(v));
      line(left,y(v),right,y(v),v?'#203340':'#42606e');
    }
    const a=model.minutes(from), b=model.minutes(to), tick=niceStep((b-a)/Math.max(3,(right-left)/105));
    c.textAlign='center';c.textBaseline='alphabetic';
    for(let i=Math.ceil(a/tick); i<=Math.floor(b/tick); ++i){
      const val=i*tick, tx=x(val*60);
      if(tx>right-34 && i!==0)continue;
      if(i===0) c.setLineDash([3,4]);
      line(tx,top,tx,bottom,i===0?'#99abb6':'#1e3341');
      c.setLineDash([]);
      const label=signText(Math.round(val*100)/100);
      c.fillText(label,tx,h-5);
    }
    c.textAlign='right';c.fillText('min',right,h-5);
    c.lineJoin='round';c.lineCap='round';
    const samples=Math.max(1024,Math.ceil((to-from)/bank.dt));
    for (const [show,fn,color] of [[cross,model.cross,colors[1]],[plus,model.plus,colors[0]]]) {
      if(!show)continue;
      c.lineWidth=w<470?1.35:1.7;c.strokeStyle=color;
      c.beginPath();
      for(let i=0;i<=samples;i++){
        const t=from+i*(to-from)/samples;
        c.lineTo(x(t),y(fn(t)));
      }
      c.stroke();
    }
  }
  function pointer() {
    if(!chart)return;
    const {w,h,x,y,top,bottom,left}=chart;
    const c=el.pointer.getContext('2d');
    const tx=x(time);
    c.clearRect(0,0,w,h);
    c.fillStyle='rgba(3, 13, 21, .22)'; c.fillRect(left,top,tx-left,bottom-top);
    c.strokeStyle='#f3fafc'; c.lineWidth=1.25;
    c.beginPath(); c.moveTo(tx,top-5); c.lineTo(tx,bottom+3); c.stroke();
    c.fillStyle='#f3fafc';c.beginPath();c.moveTo(tx-4,1);c.lineTo(tx+4,1);c.lineTo(tx,7);c.fill();
    for(const [show,fn,color] of [[cross,model.cross,colors[1]],[plus,model.plus,colors[0]]]){
      if(!show)continue;
      c.beginPath();c.arc(tx,y(fn(time)),4,0,TAU);
      c.fillStyle=color; c.fill();c.strokeStyle='#081723';c.lineWidth=1.5;c.stroke();
    }
  }
  function paint(){
    if(!model||!drawScene)return;
    drawScene(model,time);pointer();
    const minutes=(time/60).toFixed(1),frequency=model.freq(time).toFixed(3);
    put(el.frequency,frequency);put(el.time,minutes);
    el.seek.value=time;
    el.seek.setAttribute('aria-valuetext',minutes+' min, '+frequency+' mHz');
    put(el.bodies,'r = '+model.r(time).toFixed(2)+' GM/c²');
  }
  function refresh(){
    plot();paint();
  }
  function setParams(){
    stopSound();
    dist=+el.distance.value;model=makeModel();
    const ratio=(dist-el.distance.min)/(el.distance.max-el.distance.min);
    el.distance.style.setProperty('--fill',ratio*100+'%');
    put(el['distance-out'],dist.toFixed(1)+' Gpc');
    el.distance.setAttribute('aria-valuetext',dist.toFixed(1)+' Gpc');
    for(const [buttons,selected] of [[eccs,ecc],[stages,stage],[views,view]]){
      buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===selected)));
    }
    const {p,e}=model.record;
    el.insight.replaceChildren();
    for(const line of ['10⁶ M☉ + 10 M☉   ·   a = 0.9',
        'p = '+p.toFixed(3)+'   ·   e = '+e.toFixed(3),
        tr(model.signal.n+' modes retained', '保留 '+model.signal.n+' 个模式')]){
      const row=document.createElement('div');row.textContent=line;el.insight.append(row);
    }
    refresh();
  }
  function zoom(near) {
    from=near?limit(Math.round(time)-DETAIL/2,START,END-DETAIL):START;
    to=near?from+DETAIL:END;
    el.seek.min=from;el.seek.max=to;
    el.zoom.setAttribute('aria-pressed',String(near));
    put(el.zoom,near?tr('Full hour','完整一小时'):tr('Zoom to 10 min','放大至 10 分钟'));
    refresh();
  }
  function advance(stamp){
    raf=0;
    if(!playing || !visible || document.hidden)return;
    if(last===0 || stamp-last>=1000/42){
      if(endedAt) {
        if(stamp-endedAt>1050){time=from;endedAt=0;}
      } else {
        const dt=last?Math.min(100,stamp-last)/1000:0;
        time=Math.min(to,time+dt*Number(el.speed.value));
        if(time>=to)endedAt=stamp;
      }
      last=stamp;paint();
    }
    raf=requestAnimationFrame(advance);
  }
  function play(on,manual=true){
    if(manual)userPaused=!on;
    playing=on;
    last=endedAt=0;
    if(time>=to && on)time=from;
    el.toggle.classList.toggle('is-playing',playing);
    put(el.toggle.querySelector('span'),playing?tr('Pause','暂停'):tr('Play','播放'));
    if(raf)cancelAnimationFrame(raf);
    raf=0;
    if(playing && visible && !document.hidden)raf=requestAnimationFrame(advance);
  }
  function setVisibility(inView){
    visible=inView;
    if(!visible||document.hidden){
      if(raf)cancelAnimationFrame(raf);
      raf=0;last=0;stopSound();
    }else{
      if(!userPaused && (!reduced.matches || playing))play(true,false);
      paint();
    }
  }

  function stopSound(){
    if(source){
      source.onended=null;
      source.stop();source.disconnect();source=null;
    }
    el.sound.classList.remove('is-audible');
    put(el.sound.querySelector('span'),tr('Listen ×20,000','听波形 ×2万'));
  }
  async function chirp(){
    if(source){stopSound();return;}
    try {
      const AudioEngine=window.AudioContext||window.webkitAudioContext;
      audio ||= new AudioEngine();
      if(audio.state!=='running') await audio.resume();
      if(document.hidden || !visible || source)return;
      const fs=audio.sampleRate, n=Math.ceil((END-START)*fs/AUDIO_RATE);
      const clip=audio.createBuffer(1,n,fs);
      const samples=clip.getChannelData(0);
      const denom=model.peak/dist;
      for(let i=0;i<n;i++){
        const u=START+i*AUDIO_RATE/fs;
        const fade=Math.min(1,i/(fs*.009),(n-1-i)/(fs*.002));
        samples[i]=.52*model.plus(u)/denom*(.5-.5*Math.cos(Math.PI*fade));
      }
      source=audio.createBufferSource();source.buffer=clip;
      source.connect(audio.destination);
      source.onended=()=>{source.disconnect(); source=null; stopSound();};
      el.sound.classList.add('is-audible');
      put(el.sound.querySelector('span'),tr('Playing','播放中'));
      source.start();
    }catch(e){
      stopSound();
      put($('.gw-status'),tr('Audio unavailable in this browser.','当前浏览器无法播放音频。'));
    }
  }
  function downloadCSV(){
    const rows=['window_time_s,h_plus,h_cross,twice_f_phi_mHz,r_over_M,azimuth_rad,day,M_Msun,mu_Msun,spin,p_start,e_start,e0,theta_deg,DL_Gpc'];
    for(let t=START;t<=END;t+=bank.dt){
      rows.push([t,(model.plus(t)*1e-22).toExponential(9),(model.cross(t)*1e-22).toExponential(9),
        model.freq(t).toFixed(6),model.r(t).toFixed(5),model.phi(t).toFixed(6),bank.days[stage],
        bank.mass,bank.secondary,bank.spin,model.record.p,model.record.e,bank.ecc[ecc],bank.views[view],dist].join(','));
    }
    const link=document.createElement('a');
    link.download='FEW_Kerr_e'+bank.ecc[ecc]+'_day'+bank.days[stage]+'_theta'+bank.views[view]+'_'+dist+'Gpc.csv';
    link.href=URL.createObjectURL(new Blob([rows.join('\r\n')+'\r\n'],{type:'text/csv;charset=utf-8'}));
    document.body.appendChild(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(link.href),5000);
  }
  el.distance.addEventListener('input',setParams);
  for(const [i,b] of eccs.entries())b.addEventListener('click',()=>{ecc=i;setParams();});
  for(const [i,b] of views.entries())b.addEventListener('click',()=>{view=i;setParams();});
  for(const [i,b] of stages.entries())b.addEventListener('click',()=>{stage=i;setParams();});
  for (const b of toggles)b.addEventListener('click',()=>{
    if(b.dataset.pol==='plus'){plus=!plus;if(!plus)cross=true;}
    else {cross=!cross;if(!cross)plus=true;}
    toggles[0].setAttribute('aria-pressed',String(plus));
    toggles[1].setAttribute('aria-pressed',String(cross)); refresh();
  });
  el.zoom.addEventListener('click',()=>{play(false);zoom(to-from>DETAIL);});
  el.toggle.addEventListener('click',()=>play(!playing));
  el.start.addEventListener('click',()=>{time=from;paint();play(true);});
  el.seek.addEventListener('pointerdown',()=>play(false));
  el.seek.addEventListener('input',()=>{play(false);time=+el.seek.value;paint();});
  el.seek.addEventListener('keydown',e=>{
    if(e.key===' '){e.preventDefault();play(!playing);}
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
      e.preventDefault();play(false);
      time=limit(time+(e.key==='ArrowRight'?1:-1)*(e.shiftKey?1:10),from,to);paint();
    }
  });
  el.sound.addEventListener('click',chirp);
  el.csv.addEventListener('click',downloadCSV);
  const fsChange=()=>{
    const on=!!document.fullscreenElement;
    const name=on?tr('Exit full screen','退出全屏'):tr('Full screen','全屏显示');
    el.full.classList.toggle('is-full',on);
    el.full.title=name;el.full.setAttribute('aria-label',name);
    requestAnimationFrame(refresh);
  };
  if(!document.fullscreenEnabled || !lab.requestFullscreen)el.full.hidden=true;
  else {
    el.full.addEventListener('click',async()=>{
      try{
        if(document.fullscreenElement)await document.exitFullscreen();
        else await lab.requestFullscreen();
      }catch{el.full.hidden=true;}
    });
    document.addEventListener('fullscreenchange',fsChange);
  }
  drawScene=window.binaryOrbit(el.orbit,refresh);
  setParams();
  document.documentElement.classList.add('gw-loaded');
  const resize=new ResizeObserver(refresh);
  resize.observe($('.gw-track'));resize.observe($('.gw-scene'));
  if(document.fonts)document.fonts.ready.then(refresh);
  const observer=new IntersectionObserver(([entry])=>setVisibility(entry.isIntersecting),{threshold:0});
  observer.observe($('.gw-layout'));
  document.addEventListener('visibilitychange',()=>setVisibility(visible));
  reduced.addEventListener('change',()=>{if(reduced.matches)play(false);});
  // Keep the selected system when switching languages from the demo.
  const alternate=$('.lang');
  alternate.addEventListener('click',()=>{
    const url=new URL(alternate.getAttribute('href'),location.href);
    if(visible||location.hash==='#waveform'){
      url.search=new URLSearchParams({e:bank.ecc[ecc],day:bank.days[stage],theta:bank.views[view],d:dist}).toString();url.hash='waveform';
    } else if(location.hash && document.getElementById(location.hash.slice(1)))url.hash=location.hash;
    alternate.href=url.href;
  });
})();
