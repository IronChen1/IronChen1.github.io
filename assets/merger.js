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
  const bank = window.chirpBank, lab = $('#waveform');
  if (!bank || !window.binaryOrbit) {
    lab.innerHTML = '<p class="wrap">'+tr('Waveform data could not be loaded. Please reload this page.','波形数据未能载入，请刷新页面。')+'</p>';
    return;
  }
  const START = -720, END = bank.end, DETAIL = -76, TAU = 2*Math.PI;
  const limit = (v,a,b)=>Math.max(a,Math.min(v,b));
  const signText = x => String(x).replace(/^-/, '−');
  const decimal = v => signText((Math.abs(v)<.05?0:v).toFixed(1));
  const put = (el,value) => { if(el.textContent!==value) el.textContent=value; };
  const el = {};
  for(const name of ['mass','inclination','seek','orbit','plot','pointer','toggle','start','speed','zoom','sound','csv','full','frequency','time','insight','bodies','q-value'])
    el[name]=$('#gw-'+name);
  const ratios = $$('[data-ratio]'), stages = $$('[data-jump]'), toggles = $$('[data-pol]');
  let q=1, mass=60, inclination=30, time=START, from=START, stage=-1;
  let model, chart, drawScene, playing=false, visible=false, raf=0, last=0, endedAt=0;
  let userPaused=false;
  let plus=true, cross=true, audio=null, source=null;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const colors = ['#ffc07f','#6cdde3'];
  const preset = new URLSearchParams(location.search);
  if (preset.has('q') && Object.hasOwn(bank.modes,preset.get('q'))) q=Number(preset.get('q'));
  for (const [key,input] of [['mass',el.mass],['i',el.inclination]]) {
    if(preset.has(key) && Number.isFinite(+preset.get(key))) input.value=preset.get(key);
  }
  const values = [
    tr('Each orbit produces two cycles of the dominant gravitational wave. As the holes draw closer, the frequency rises.', '两颗黑洞每绕转一周，主导模引力波振荡两次。间距越小，频率越高。'),
    tr('The black holes coalesce. The peak of the dominant mode sets time zero on the plot.', '两颗黑洞并合，主导模振幅达到峰值。图中把这一时刻记作零点。'),
    tr('The remnant settles into a Kerr black hole. Its quasinormal modes set the oscillation frequencies and damping times.', '并合后的黑洞逐渐趋于稳定的 Kerr 黑洞。准正规模决定了振铃的振荡频率和阻尼时间。')
  ];
  function interpolator(values) {
    const n=values.length-1;
    return t => {
      const i=limit((t-bank.start)/bank.step,0,n), j=Math.min(n-1,Math.floor(i)), x=i-j;
      const a=values[j], b=values[j+1];
      const l=(j===0? b-a : (b-values[j-1])/2), r=(j===n-1?b-a:(values[j+2]-a)/2);
      return a+x*(l+x*(3*(b-a)-2*l-r+x*(2*(a-b)+l+r)));
    };
  }
  function makeModel() {
    const [amps,angles]=bank.modes[q];
    const amp=interpolator(amps), phase=interpolator(angles);
    const cosI = inclination===90 ? 0 : Math.cos(inclination*Math.PI/180);
    const unit=mass*bank.solarTime;
    const plusScale=mass/bank.mass*(1+cosI*cosI)/2, crossScale=mass/bank.mass*cosI;
    const rate=t=>{
      const a=Math.max(bank.start,t-.5), b=Math.min(bank.end,t+.5);
      return (phase(b)-phase(a))/((b-a)*TAU);
    };
    return {q,amp,phase,cosI,unit,rate,peak:amp(0),plusScale,
      hz:t=>rate(t)/unit, ms:t=>t*unit*1000,
      plus:t=>amp(t)*plusScale*Math.cos(phase(t)),
      cross:t=>amp(t)*crossScale*Math.sin(phase(t))};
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
    const x=t=> left+(right-left)*(t-from)/(END-from);
    // A fixed inclination-independent scale makes projection effects visible.
    const ymax=Math.ceil(model.peak*mass/bank.mass*10)/10;
    const y=v=>mid-v*(mid-top)/ymax;
    chart={w,h,x,y,top,bottom,left,right,mid};
    el.seek.style.left=left+'px';el.seek.style.width=(right-left)+'px';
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
    const a=model.ms(from), b=model.ms(END), tick=niceStep((b-a)/Math.max(3,(right-left)/105));
    c.textAlign='center';c.textBaseline='alphabetic';
    for(let i=Math.ceil(a/tick); i<=Math.floor(b/tick); ++i){
      const val=i*tick, tx=x(val/(model.unit*1000));
      if(tx>right-25 && i!==0)continue;
      if(i===0) c.setLineDash([3,4]);
      line(tx,top,tx,bottom,i===0?'#99abb6':'#1e3341');
      c.setLineDash([]);
      const label=signText(Math.round(val*100)/100);
      c.fillText(label,tx,h-5);
    }
    c.textAlign='right';c.fillText('ms',right,h-5);
    c.lineJoin='round';c.lineCap='round';
    const samples=Math.max(1024,Math.ceil((END-from)*3));
    for (const [show,fn,color] of [[cross,model.cross,colors[1]],[plus,model.plus,colors[0]]]) {
      if(!show)continue;
      c.lineWidth=w<470?1.35:1.7;c.strokeStyle=color;
      c.beginPath();
      for(let i=0;i<=samples;i++){
        const t=from+i*(END-from)/samples;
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
    const hz=decimal(model.hz(time)), ms=decimal(model.ms(time));
    put(el.frequency,hz);put(el.time,ms);
    el.seek.value=time;
    el.seek.setAttribute('aria-valuetext',ms+' ms, '+hz+' Hz');
    const next=time>=8?2:time>=-32?1:0;
    if(next!==stage){
      stage=next;
      for (const [i,button] of stages.entries())button.setAttribute('aria-pressed',String(i===stage));
      put(el.insight,values[stage]);
    }
    const m2=mass/(1+q), m1=mass-m2;
    const fmt=v=>+v.toFixed(1);
    put(el.bodies,time>=0?tr('Remnant','并合后的黑洞'):fmt(m1)+' + '+fmt(m2)+' M☉');
  }
  function refresh(){
    plot();paint();
  }
  function setParams(){
    stopSound();
    mass=+el.mass.value;inclination=+el.inclination.value;
    model=makeModel();
    for(const input of [el.mass,el.inclination]){
      const ratio=(input.value-input.min)/(input.max-input.min);
      input.style.setProperty('--fill',ratio*100+'%');
      const label=input.value+(input===el.mass?' M☉':'°');
      put($('#'+input.id+'-out'),label);
      input.setAttribute('aria-valuetext',label);
    }
    put(el['q-value'],q+' : 1');
    for(const b of ratios)b.setAttribute('aria-pressed',String(+b.dataset.ratio===q));
    refresh();
  }
  function zoom(near) {
    from=near?DETAIL:START;el.seek.min=from; time=Math.max(time,from);
    el.zoom.setAttribute('aria-pressed',String(near));
    put(el.zoom,near?tr('Full waveform','完整波形'):tr('Zoom in on peak','放大峰值附近'));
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
        time=Math.min(END,time+dt/(model.unit*Number(el.speed.value)));
        if(time>=END)endedAt=stamp;
      }
      last=stamp;paint();
    }
    raf=requestAnimationFrame(advance);
  }
  function play(on,manual=true){
    if(manual)userPaused=!on;
    playing=on;
    last=endedAt=0;
    if(time>=END && on)time=from;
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
    put(el.sound.querySelector('span'),tr('Hear the chirp','听引力波'));
  }
  async function chirp(){
    if(source){stopSound();return;}
    try {
      const AudioEngine=window.AudioContext||window.webkitAudioContext;
      audio ||= new AudioEngine();
      if(audio.state!=='running') await audio.resume();
      if(document.hidden || !visible || source)return;
      const fs=audio.sampleRate, n=Math.ceil((END-START)*model.unit*fs);
      const clip=audio.createBuffer(1,n,fs);
      const samples=clip.getChannelData(0);
      const denom=model.peak*model.plusScale;
      for(let i=0;i<n;i++){
        const u=START+i/(fs*model.unit);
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
    const rows=['time_s,h_plus,h_cross,frequency_Hz,total_mass_Msun,mass_ratio_m1_over_m2,inclination_deg,distance_Mpc'];
    for(let t=START;t<=END;t+=bank.step){
      rows.push([(t*model.unit).toPrecision(11),(model.plus(t)*1e-21).toExponential(9),
        (model.cross(t)*1e-21).toExponential(9),model.hz(t).toFixed(6),mass,q,inclination,bank.distance].join(','));
    }
    const link=document.createElement('a');
    link.download='IMRPhenomD_M'+mass+'_q'+q+'_i'+inclination+'_400Mpc.csv';
    link.href=URL.createObjectURL(new Blob([rows.join('\r\n')+'\r\n'],{type:'text/csv;charset=utf-8'}));
    document.body.appendChild(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(link.href),5000);
  }
  for (const input of [el.mass,el.inclination])input.addEventListener('input',setParams);
  for (const b of ratios)b.addEventListener('click',()=>{q=Number(b.dataset.ratio);setParams();});
  for (const [i,b] of stages.entries())b.addEventListener('click',()=>{
    play(false); time=[START,-12,12][i]; zoom(i!==0);
  });
  for (const b of toggles)b.addEventListener('click',()=>{
    if(b.dataset.pol==='plus'){plus=!plus;if(!plus)cross=true;}
    else {cross=!cross;if(!cross)plus=true;}
    toggles[0].setAttribute('aria-pressed',String(plus));
    toggles[1].setAttribute('aria-pressed',String(cross)); refresh();
  });
  el.zoom.addEventListener('click',()=>{play(false);zoom(from===START);});
  el.toggle.addEventListener('click',()=>play(!playing));
  el.start.addEventListener('click',()=>{time=from;paint();play(true);});
  el.seek.addEventListener('pointerdown',()=>play(false));
  el.seek.addEventListener('input',()=>{play(false);time=+el.seek.value;paint();});
  el.seek.addEventListener('keydown',e=>{
    if(e.key===' '){e.preventDefault();play(!playing);}
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
      e.preventDefault();play(false);
      time=limit(time+(e.key==='ArrowRight'?1:-1)*(e.shiftKey?.1:1),from,END);paint();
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
  const view=new IntersectionObserver(([entry])=>setVisibility(entry.isIntersecting),{threshold:0});
  view.observe($('.gw-layout'));
  document.addEventListener('visibilitychange',()=>setVisibility(visible));
  reduced.addEventListener('change',()=>{if(reduced.matches)play(false);});
  // Keep the selected system when switching languages from the demo.
  const alternate=$('.lang');
  alternate.addEventListener('click',()=>{
    const url=new URL(alternate.getAttribute('href'),location.href);
    if(visible||location.hash==='#waveform'){
      url.search=new URLSearchParams({mass,q,i:inclination}).toString();url.hash='waveform';
    } else if(location.hash && document.getElementById(location.hash.slice(1)))url.hash=location.hash;
    alternate.href=url.href;
  });
})();
