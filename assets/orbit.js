/* Schematic equatorial Kerr orbit. Draw the small body from FEW secular phases
   with geodesic corrections. Decorative spiral fronts follow twice its azimuth. */
(() => {
  'use strict';
  const TAU = 2 * Math.PI;
  const clamp = x => Math.max(0, Math.min(1,x));
  const smooth = x => (x=clamp(x), x*x*(3-2*x));
  const NUM = 512;
  function geometry(model,t,aspect) {
    const a=model.phi(t);
    const scale=.445*Math.min(aspect,1)/14.05;
    const rho=scale*model.r(t);
    return {first:[0,0,.059*Math.min(aspect,1)],second:[rho*Math.cos(a),rho*Math.sin(a),.016],
            a,cosI:1,turn:0,scale};
  }
  function track(m,t,g) {
    const canvas=document.getElementById('gw-trace');
    const w=canvas.clientWidth,h=canvas.clientHeight;
    const dpr=Math.min(devicePixelRatio||1,2);
    const W=Math.round(w*dpr),H=Math.round(h*dpr);
    if(canvas.width!==W||canvas.height!==H){canvas.width=W;canvas.height=H;}
    const c=canvas.getContext('2d');
    c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,W,H);
    c.translate(W/2,H/2);c.scale(H,-H);
    function point(u) {
      const a=m.phi(u),r=g.scale*m.r(u);
      return [r*Math.cos(a),r*Math.sin(a)];
    }
    const period=1000*2/m.freq(t);
    c.beginPath();
    for(let u=0;u<=3600;u+=4)c.lineTo(...point(u));
    c.lineWidth=.0024;c.strokeStyle='rgba(170,224,253,.34)';c.stroke();
    const trail=Math.min(t,period*.85);
    for(let i=0;i<36;i++){
      const start=t-trail+i*trail/36;
      c.beginPath();
      for(let k=0;k<=5;k++)c.lineTo(...point(start+k*trail/180));
      c.strokeStyle='rgba(105,232,255,'+(i+1)/42+')';c.lineWidth=.004;
      c.stroke();
    }
    const [x,y]=point(t);c.beginPath();c.arc(x,y,.024,0,TAU);
    c.lineWidth=.002;c.strokeStyle='#9fe9ff';c.stroke();
  }
  // A radial lookup in retarded phase. Its travel time is shortened for visibility.
  function retarded(model,t,out) {
    for(let i=0; i<NUM; ++i) {
      const u = t-1050*i/(NUM-1), p = model.phase(u);
      out[4*i] = Math.round(127.5*(1+Math.cos(p)));
      out[4*i+1] = Math.round(127.5*(1+Math.sin(p)));
      out[4*i+2] = Math.round(255*Math.min(1,model.amp(u)/model.peak));
      out[4*i+3] = 255;
    }
  }

  const vsrc = '#version 300 es\nin vec2 xy; void main(){gl_Position=vec4(xy,0.,1.);}';
  const fsrc = `#version 300 es
  precision highp float;
  uniform vec2 resolution;
  uniform vec3 first, second;
  uniform float viewCos;
  uniform sampler2D wav;
  out vec4 pixel;

  float hash(vec2 x) {
    vec3 p=fract(vec3(x.xyx)*vec3(.1031,.1030,.0973));
    p+=dot(p,p.yzx+33.33);
    return fract((p.x+p.y)*p.z);
  }
  float stars(vec2 p, float freq, float cut) {
    p *= freq;
    vec2 id=floor(p);
    float h=hash(id);
    vec2 point=fract(p)-.14-.72*vec2(hash(id+17.),hash(id+61.));
    float l=dot(point,point);
    float r=.022+.046*hash(id+7.);
    return smoothstep(cut,1.,h)*(.92*exp(-l/(r*r))+.08*exp(-l/(r*r*11.)));
  }
  vec2 shear(vec2 p, vec3 body) {
    vec2 v=p-body.xy;
    float q=body.z*body.z;
    return v*(q/(dot(v,v)+q*.015+.00001));
  }
  vec2 twice(vec2 p) {
    return vec2(p.x*p.x-p.y*p.y,2.*p.x*p.y)/(dot(p,p)+1.e-7);
  }
  vec3 lens(vec2 p, vec3 body, vec3 tint, float side, float pix) {
    vec2 z=p-body.xy;
    float r=max(body.z, .001);
    float dist=length(z);
    vec2 n=z/(dist+.00001);
    float d=dist/r-1.;
    float a=atan(z.y,z.x);
    float beam=.5+.5*dot(n,vec2(.66,.75)*side);
    float lit=.3+.64*beam+.45*pow(beam,7.);
    float x=abs(d);
    float detail=cos(5.*a-2.6*log(x+.015));
    float arc=.5+.5*cos(8.*a+18.*log(x+.034)+detail);
    float corona= ( .68*exp(-x*12.)+.32*exp(-x*3.4))*(.64+.31*arc+.1*detail);
    float core=1.55*exp(-x*min(65.,1.15*r/pix));
    float rim=exp(-abs(x-.045)*60.)*.57+exp(-abs(x-.133)*54.)*.11;
    vec3 glow=tint*(lit*(corona*1.6+rim)+.13/(1.+8.*x*x));
    glow+=mix(tint,vec3(1.),.73)*core*(.61+.82*beam);
    return glow*smoothstep(.002,.016,body.z);
  }
  void main(){
    vec2 p=(gl_FragCoord.xy-.5*resolution)/resolution.y;
    float px=1./resolution.y;
    float vign=1.-smoothstep(.25,1.25,length(p*vec2(1.,1.45)));
    vec2 defl=shear(p,first)+shear(p,second);
    vec2 sky=p-1.16*defl;
    float dust=.095*stars(sky,111.,.36)+.53*stars(sky,43.,.78)+.92*stars(sky,19.,.951);
    vec3 base=vec3(.018,.052,.083);
    vec3 col=base+vec3(.019,.056,.090)*vign+vec3(.75,.87,1.)*dust;
    vec2 plane=(p-defl*.14)/vec2(1.,mix(.52,1.,viewCos));
    float r=length(plane);
    vec2 rot=twice(plane);
    vec3 wave=texture(wav,vec2(clamp(.81*r,0.,1.),.5)).rgb;
    vec2 v=2.*wave.xy-1.;
    float h=dot(rot,v), b=rot.x*v.y-rot.y*v.x;
    float env=sqrt(wave.z)*smoothstep(.04,.25,r)*(1.-smoothstep(.50,1.22,r));
    float waveBand=pow(max(0.,.5+.5*h),4.);
    float threads=pow(.5+.5*cos(26.*b+2.*h),4.);
    float line=exp(-abs(b)*max(4.,min(70.,1./max(.001,fwidth(b)))))*smoothstep(.5,1.,h);
    float trough=pow(max(0.,.5-.5*h),7.);
    vec3 sea=mix(vec3(.035,.52,.70),vec3(.21,.88,.82),.5+.5*rot.y);
    col+=env*(sea*(.36*waveBand+.28*threads*waveBand+.86*line)+
          vec3(.11,.22,.42)*trough*(.77+.5*threads)+sea*.043);
    col+=vec3(.028,.091,.12)*exp(-r*r*5.);
    vec3 warm=vec3(1.,.53,.226);
    vec3 cold=vec3(.29,.77,1.);
    vec3 top=warm;
    col+=lens(p,first,top,1.,px);
    col+=lens(p,second,cold,-1.,px);
    float sd=min(length(p-first.xy)-first.z,length(p-second.xy)-second.z);
    col=mix(vec3(.001,.004,.009),col,smoothstep(-px,1.4*px,sd+.5*px));
    float edge=smoothstep(.0,.15,min(gl_FragCoord.x,resolution.x-gl_FragCoord.x)/resolution.y);
    col=mix(base,col,.4+.6*edge);
    col+=(hash(gl_FragCoord.xy)-.5)/255.;
    pixel=vec4(col,1.);
  }`;

  function makeGL(canvas) {
    const gl=canvas.getContext('webgl2',{alpha:false,antialias:false,depth:false,stencil:false,powerPreference:'low-power'});
    if (!gl) return null;
    function shader(type,src) {
      const s=gl.createShader(type);
      gl.shaderSource(s,src); gl.compileShader(s);
      if (!gl.getShaderParameter(s,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
      return s;
    }
    const program=gl.createProgram();
    gl.attachShader(program,shader(gl.VERTEX_SHADER,vsrc));
    gl.attachShader(program,shader(gl.FRAGMENT_SHADER,fsrc));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    const pos=gl.getAttribLocation(program,'xy');
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
    gl.enableVertexAttribArray(pos);gl.vertexAttribPointer(pos,2,gl.FLOAT,false,0,0);
    const locations={};
    for(const name of ['first','second','resolution','viewCos','wav'])
      locations[name]=gl.getUniformLocation(program,name);
    gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,NUM,1,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
    gl.uniform1i(locations.wav,0);
    const wave=new Uint8Array(NUM*4);
    return (m,t,g) => {
      const {width:w,height:h}=canvas;
      gl.viewport(0,0,w,h);
      gl.uniform2f(locations.resolution,w,h);
      gl.uniform3fv(locations.first,g.first); gl.uniform3fv(locations.second,g.second);
      gl.uniform1f(locations.viewCos,g.cosI);
      retarded(m,t,wave);
      gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,NUM,1,gl.RGBA,gl.UNSIGNED_BYTE,wave);
      gl.drawArrays(gl.TRIANGLES,0,3);
    };
  }

  // Keep the same orbital evolution, camera and phase on browsers without WebGL.
  function make2D(canvas) {
    const c=canvas.getContext('2d',{alpha:false});
    let seed=46278;
    const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    const stars=Array.from({length:930},()=>[rand(),rand(),rand(),rand()]);
    function disc(body,warm,angle,distort){
      const [x,y,r]=body;
      if(r<.001) return;
      c.save();c.translate(x,y);c.rotate(angle);c.scale(1+distort,1-distort);
      const tint=warm?'255,160,85':'83,204,255';
      const glow=c.createRadialGradient(0,0,r*.99,0,0,r*2.5);
      for(const [stop,alpha] of [[0,1],[.02,.74],[.09,.3],[.26,.07],[1,0]])
        glow.addColorStop(stop,'rgba('+tint+','+alpha+')');
      c.fillStyle=glow;c.fillRect(-3*r,-3*r,r*6,r*6);
      c.beginPath();c.arc(0,0,r,0,TAU);c.fillStyle='#010204';c.fill();
      c.strokeStyle=warm?'#ffeed1':'#e3fbff';c.lineWidth=.003;c.stroke();
      for(let i=0;i<5;i++){
        c.beginPath();c.arc(0,0,r*(1.04+i*.029),i*2,i*2+2.6);
        c.strokeStyle='rgba('+tint+','+(.64/(1+i))+')';c.lineWidth=.0018;c.stroke();
      }
      c.restore();
    }
    return (m,t,g) => {
      const {width:w,height:h}=canvas;
      const sky=c.createRadialGradient(w/2,h/2,0,w/2,h/2,w*.59);
      sky.addColorStop(0,'#10334a');sky.addColorStop(1,'#050e17');
      c.fillStyle=sky;c.fillRect(0,0,w,h);
      for(const [x,y,r,bright] of stars) {
        c.fillStyle='rgba(181,228,255,'+(.04+.64*bright**4)+')';c.fillRect(x*w,y*h,r*2,r*2);
      }
      c.save();c.translate(w/2,h/2);c.scale(h,-h);
      const pts=[];
      for(let i=0;i<440;i++){
        const r=i/360, u=t-r*850, phase=m.phase(u)/2;
        pts.push([r*Math.cos(phase),r*Math.sin(phase),Math.sqrt(m.amp(u)/m.peak)]);
      }
      c.save();c.scale(1,.52+.48*g.cosI);
      for(const side of [0,Math.PI]){
        for(let k=-10;k<=10;k++){
          c.save();c.rotate(side+k*.057);
          const grad=c.createRadialGradient(0,0,0,0,0,1.25);
          for(let j=0;j<440;j+=11) {
            const r=j/450;
            const alpha=(k===0?.94:.27)*pts[j][2]*smooth(r*6)*(1-smooth((r-.39)*1.85))*(1-Math.abs(k)/11);
            grad.addColorStop(r,'rgba(70,204,220,'+alpha+')');
          }
          grad.addColorStop(1,'#00000000');
          c.beginPath();for(const [x,y] of pts)c.lineTo(x,y);
          c.strokeStyle=grad;c.lineWidth=(k===0?.003:.0014);c.stroke();c.restore();
        }
      }
      c.restore();
      const distortion=0;
      disc(g.second,false,g.a,distortion);disc(g.first,true,g.a,distortion);
      c.restore();
    };
  }

  window.binaryOrbit = (canvas,refresh) => {
    let draw;
    const fallback=()=>{
      const clone=canvas.cloneNode(false);
      canvas.replaceWith(clone); canvas=clone;
      draw=make2D(canvas); canvas.dataset.renderer='2d';
    };
    try {draw=makeGL(canvas);} catch (e) { console.warn('Orbital view uses Canvas 2D',e); }
    if(!draw) fallback();
    else {
      canvas.dataset.renderer='webgl2';
      canvas.addEventListener('webglcontextlost',()=>{fallback();refresh();},{once:true});
    }
    return (m,t)=>{
      const w=canvas.clientWidth,h=canvas.clientHeight;
      if(!w||!h) return;
      const quality=Math.min(devicePixelRatio||1,2,Math.sqrt(660000/(w*h)));
      const W=Math.round(w*quality), H=Math.round(h*quality);
      if(canvas.width!==W || canvas.height!==H){canvas.width=W;canvas.height=H;}
      const g=geometry(m,t,W/H);draw(m,t,g);track(m,t,g);
    };
  };
})();
