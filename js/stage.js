(function () {
  'use strict';

  /**
   * 홈 첫 화면의 3D 장면입니다. 스크롤에 따라 교복 → 문제집 → 연필 → 판으로 모양이 녹아 바뀝니다.
   * 그림 파일이나 외부 도구 없이 WebGL 셰이더 하나로 그립니다.
   */
  const VERT = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
  const FRAG = `
precision highp float;
uniform vec2 uRes; uniform float uTime, uA, uB, uT, uSpin, uSwap, uScale, uShift; uniform vec2 uTilt;
#define PI 3.14159265
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
float smin(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return min(a,b)-h*h*k*.25;}
float box2(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}
float box3(vec3 p,vec3 b,float r){vec3 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-r;}
float extrude(float d,float z,float h,float r){vec2 w=vec2(d+r,abs(z)-h+r);return min(max(w.x,w.y),0.)+length(max(w,0.))-r;}

float shirt(vec3 p){
  p.y+=.08;
  float sx=abs(p.x);
  vec2 q=vec2(sx,p.y);
  float body=box2(q+vec2(0.,.17),vec2(.55-.05*smoothstep(-.9,.6,p.y),.80),.10);
  vec2 s=q-vec2(.70,.24); s=rot(-.80)*s;
  float sleeve=box2(s,vec2(.37,.215),.07);
  float d=smin(body,sleeve,.12);
  float neck=length((q-vec2(0.,.70))*vec2(1.,.92))-.215;
  d=max(d,-neck);
  float puff=.155-.05*sx*sx-.03*smoothstep(.2,-1.,p.y);
  float fold=.010*sin(p.y*9.+sx*13.)*smoothstep(.2,.55,sx)+.008*sin(p.x*17.+p.y*5.)*smoothstep(-.3,-.9,p.y);
  float o=extrude(d,p.z,puff+fold,.11);
  // 앞단과 단추
  float front=step(0.,p.z);
  o+=front*.012*smoothstep(.018,.0,abs(p.x-.075))*step(p.y,.5);
  for(int i=0;i<4;i++){
    vec3 b=p-vec3(0.,.30-float(i)*.30,.158);
    o=min(o,length(vec3(b.xy,b.z*2.2))-.032);
  }
  // 깃
  vec3 c=vec3(sx-.155,p.y-.56,p.z-.13); c.xy=rot(-.72)*c.xy; c.yz=rot(.22)*c.yz;
  o=smin(o,box3(c,vec3(.085,.20,.03),.025),.02);
  // 가슴 주머니
  vec3 k=p-vec3(.29,.12,.150);
  o=smin(o,box3(k,vec3(.125,.145,.018),.015),.012);
  return o;
}
vec2 book(vec3 p){
  float pages=box3(p-vec3(.03,0.,0.),vec3(.63,.88,.150),.01);
  float lines=.006*smoothstep(.2,.9,sin(p.z*210.));
  pages+=lines;
  float cover=min(box3(p-vec3(0.,0.,.175),vec3(.70,.95,.024),.02),box3(p-vec3(0.,0.,-.175),vec3(.70,.95,.024),.02));
  float spine=box3(p-vec3(-.675,0.,0.),vec3(.04,.95,.195),.04);
  cover=smin(cover,spine,.03);
  // 표지에 눌린 자국
  float plate=box2(p.xy-vec2(.08,.36),vec2(.40,.24),.05);
  cover+=.012*smoothstep(.012,.0,abs(plate))*step(0.,p.z);
  cover+=.010*smoothstep(.014,.0,abs(p.x+.53))*step(0.,p.z);
  cover+=.012*smoothstep(.02,.012,box2(p.xy-vec2(.08,.42),vec2(.24,.022),.02))*step(0.,p.z);
  cover+=.012*smoothstep(.02,.012,box2(p.xy-vec2(.0,.29),vec2(.16,.016),.015))*step(0.,p.z);
  return pages<cover?vec2(pages,1.):vec2(cover,0.);
}
float hex(vec2 p,float r){p=abs(p);return max(p.x*.866+p.y*.5,p.y)-r;}
vec2 pencil(vec3 p){
  p.xy=rot(-.62)*p.xy; p.y+=.02;
  float r=.150;
  float h=hex(p.xz,r)-.012;
  float cone=(length(p.xz)-(p.y+1.24)*.40)*.90;
  float body=max(max(h,cone),p.y-.86);
  float wood=body;
  float m=0.;
  if(length(p.xz)*2.5-(p.y+1.24)>-.06 && p.y<-.80) m=2.;
  if(p.y<-1.06) m=3.;
  float fer=max(length(p.xz)-.158-.007*sin(p.y*90.),abs(p.y-.95)-.095);
  float era=length(vec3(p.x,max(p.y-1.12,0.)+min(p.y-1.02,0.),p.z))-.150;
  vec2 o=vec2(wood,m);
  if(fer<o.x)o=vec2(fer,4.);
  if(era<o.x)o=vec2(era,5.);
  return o;
}
vec2 slab(vec3 p){return vec2(box3(p,vec3(.92,.92,.05),.05)-.0,6.);}
vec2 shape(float id,vec3 p){
  if(id<.5)return vec2(shirt(p),0.);
  if(id<1.5)return book(p);
  if(id<2.5)return pencil(p);
  return slab(p);
}
mat3 gR;
vec2 map(vec3 p){
  p=gR*p/uScale;
  if(uT<=.001){vec2 a=shape(uA,p);return vec2(a.x*uScale,a.y);}
  float w=uT*(1.-uT)*4.;
  p.xz=rot(p.y*.6*w)*p.xz;
  vec2 a=shape(uA,p),b=shape(uB,p);
  float d=mix(a.x,b.x,uT);
  d-=w*.10;
  d+=w*.028*sin(p.x*5.+uTime*1.3)*sin(p.y*4.+uTime)*sin(p.z*5.);
  return vec2(d*uScale,uT<.5?a.y:b.y);
}
vec3 normal(vec3 p){
  vec2 e=vec2(1.,-1.)*.0016;
  return normalize(e.xyy*map(p+e.xyy).x+e.yyx*map(p+e.yyx).x+e.yxy*map(p+e.yxy).x+e.xxx*map(p+e.xxx).x);
}
vec3 base(float id,float m){
  if(m>5.5)return vec3(.95);
  if(m>4.5)return vec3(.50,.16,.42);
  if(m>3.5)return vec3(.55);
  if(m>2.5)return vec3(.015);
  if(m>1.5)return vec3(.66,.47,.29);
  if(m>.5)return vec3(.80,.78,.74);
  if(id<.5)return vec3(.044,.036,.075);
  if(id<1.5)return vec3(.030,.012,.085);
  if(id<2.5)return vec3(.018,.019,.024);
  return vec3(.95);
}
void main(){
  vec2 uv=(gl_FragCoord.xy*2.-uRes)/min(uRes.x,uRes.y); uv.y+=uShift;
  float cy=cos(uSpin+uTilt.x),sy=sin(uSpin+uTilt.x),cx=cos(uTilt.y),sx=sin(uTilt.y);
  gR=mat3(cy,0.,sy,0.,1.,0.,-sy,0.,cy)*mat3(1.,0.,0.,0.,cx,-sx,0.,sx,cx);
  vec3 ro=vec3(0.,0.,5.2),rd=normalize(vec3(uv,-3.05));
  float R=1.62*uScale;
  float b=dot(ro,rd),c=dot(ro,ro)-R*R,h=b*b-c;
  if(h<0.){gl_FragColor=vec4(0.);return;}
  h=sqrt(h); float t=-b-h,tm=-b+h; float md=1e3,mt=t; vec2 hit=vec2(-1.);
  float px=2./min(uRes.x,uRes.y)/3.05;
  for(int i=0;i<110;i++){
    vec2 d=map(ro+rd*t);
    float k=d.x/t; if(k<md){md=k;mt=t;}
    if(d.x<px*.22*t){hit=vec2(t,d.y);break;}
    t+=d.x*mix(.80,.42,uT*(1.-uT)*4.); if(t>tm)break;
  }
  float cov=1.;
  if(hit.x<0.){ cov=1.-smoothstep(px*.22,px*1.5,md); if(cov<=0.){gl_FragColor=vec4(0.);return;} t=mt; hit=vec2(t,map(ro+rd*t).y); }
  vec3 p=ro+rd*hit.x,n=normal(p),v=-rd,r=reflect(rd,n);
  float w=uT*(1.-uT)*4.;
  vec3 al=mix(mix(base(uA,hit.y),base(uB,hit.y),uT),mix(base(uA,0.),base(uB,0.),uT),smoothstep(0.,.35,w));
  // 두 사람의 빛: 보라와 청록이 물건이 바뀔 때마다 자리를 바꿉니다.
  float sw=uSwap*PI;
  vec3 l1=normalize(vec3(-cos(sw)*1.5,.35,sin(sw)*.9-.25)),l2=normalize(vec3(cos(sw)*1.5,.15,-sin(sw)*.9-.25));
  vec3 c1=vec3(.34,.10,1.),c2=vec3(.06,.62,.78);
  vec3 key=normalize(vec3(-.35,1.1,.85));
  float ao=clamp(map(p+n*.09).x/.09,.0,1.)*.6+.4;
  float nv=max(dot(n,v),0.),fr=pow(1.-nv,3.);
  float paper=step(.5,hit.y)*step(hit.y,3.5)*(1.-smoothstep(0.,.35,w));
  float cloth=(1.-step(.5,uA))*(1.-uT);
  float gl=mix(1.,.12,paper);
  vec3 col=al*(pow(max(dot(n,key),0.),1.4)*1.25+.05);
  col+=al*(c1*max(dot(n,l1),0.)*2.6+c2*max(dot(n,l2),0.)*2.4);
  // 유리처럼 매끈한 면에 비치는 긴 조명과 가장자리 빛
  float bar=smoothstep(.16,.0,abs(r.y-.52-.18*r.x))*smoothstep(.0,.75,r.z);
  float top=smoothstep(.72,.96,dot(r,key));
  col+=gl*mix(1.,.30,cloth)*vec3(1.,.985,.96)*(bar*.20+top*.42)*(.35+fr);
  float e1=pow(max(dot(n,l1),0.),1.5),e2=pow(max(dot(n,l2),0.),1.5),edge=pow(1.-nv,2.2);
  col+=mix(1.,.35,paper)*(c1*e1*2.6+c2*e2*2.3)*edge;
  col+=gl*mix(1.,.35,cloth)*(c1*pow(max(dot(r,l1),0.),9.)+c2*pow(max(dot(r,l2),0.),9.))*.85;
  // 가장자리에만 옅게 도는 무지갯빛
  vec3 hue=.5+.5*cos(6.283*(nv*1.6+n.y*.35+vec3(.0,.33,.67)));
  col+=gl*hue*fr*.20*(1.-paper);
  col*=ao;
  col=(col*(2.51*col+.03))/(col*(2.43*col+.59)+.14);
  vec3 door=mix(vec3(.17,.06,.72),vec3(.40,.27,1.),clamp(p.y*.7+.5,0.,1.));
  col=mix(col,door,step(2.5,uB)*smoothstep(.35,1.,uT));
  if(uA>2.5)col=door;
  col=pow(clamp(col,0.,1.),vec3(1./2.2));
  gl_FragColor=vec4(col*cov,cov);
}`;

  function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
  function ease(v) { const x = clamp01(v); return x * x * x * (x * (x * 6 - 15) + 10); }
  function span(p, a, b) { return clamp01((p - a) / (b - a)); }

  // 스크롤 구간: [모양 시작, 다음 모양, 바뀌기 시작, 끝]
  const MORPHS = [[0, 1, 0.24, 0.40], [1, 2, 0.54, 0.69], [2, 3, 0.81, 0.91]];

  function mount(root, options) {
    const canvas = root.querySelector('canvas');
    const pin = root.querySelector('.stage-pin');
    const gate = root.querySelector('.stage-gate');
    const lines = Array.prototype.slice.call(root.querySelectorAll('[data-from]'));
    const still = !!(options && options.still);
    const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'high-performance' });
    let raf = 0;
    let disposed = false;
    let shown = null;
    let quality = 1;
    let slow = 0;
    let last = 0;
    let uniforms = null;
    const pointer = { x: 0, y: 0, tx: 0, ty: 0 };

    function shader(type, src) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader');
      return s;
    }

    if (gl) {
      try {
        const prog = gl.createProgram();
        gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERT));
        gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FRAG));
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) || 'link');
        gl.useProgram(prog);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
        const loc = gl.getAttribLocation(prog, 'a');
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
        uniforms = {};
        ['uRes', 'uTime', 'uA', 'uB', 'uT', 'uSpin', 'uSwap', 'uScale', 'uShift', 'uTilt'].forEach(function (n) {
          uniforms[n] = gl.getUniformLocation(prog, n);
        });
      } catch (err) {
        console.warn('[stage]', err);
        uniforms = null;
      }
    }
    if (!uniforms) root.classList.add('stage--flat');

    function target() {
      if (still) return 0;
      const box = root.getBoundingClientRect();
      const room = box.height - pin.offsetHeight;
      return room > 0 ? clamp01(-box.top / room) : 0;
    }

    function size() {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      // 화면이 커도 그리는 점의 수를 제한해 느린 기기에서도 부드럽게 보이게 합니다.
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const limit = Math.sqrt(2000000 / Math.max(1, w * h * dpr * dpr));
      const k = dpr * Math.min(1, limit) * quality;
      const cw = Math.max(1, Math.round(w * k));
      const ch = Math.max(1, Math.round(h * k));
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
      }
    }

    function draw(p, now) {
      if (!uniforms) return;
      size();
      let a = 0;
      let b = 0;
      let t = 0;
      let turns = 0;
      MORPHS.forEach(function (m) {
        const k = ease(span(p, m[2], m[3]));
        turns += k;
        if (k > 0) { a = m[0]; b = m[1]; t = k; }
        if (k >= 1) { a = m[1]; b = m[1]; t = 0; }
      });
      const settle = ease(span(p, 0.81, 0.91));
      const sway = Math.sin(now * 0.0005) * 0.16;
      const spin = -0.5 + turns * Math.PI * 2 + sway + span(p, 0, 0.24) * 0.25 - span(p, 0.40, 0.54) * 0.35 + span(p, 0.54, 0.81) * 0.5;
      const front = Math.round((spin) / (Math.PI * 2)) * Math.PI * 2;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(uniforms.uRes, canvas.width, canvas.height);
      gl.uniform1f(uniforms.uTime, now * 0.001);
      gl.uniform1f(uniforms.uA, a);
      gl.uniform1f(uniforms.uB, b);
      gl.uniform1f(uniforms.uT, t);
      gl.uniform1f(uniforms.uSpin, spin + (front - spin) * settle);
      gl.uniform1f(uniforms.uSwap, Math.min(turns, 2));
      const wide = canvas.width > canvas.height;
      gl.uniform1f(uniforms.uScale, (wide ? 0.79 : 1.06) + (0.72 - (wide ? 0.79 : 1.06)) * settle);
      gl.uniform1f(uniforms.uShift, (wide ? 0.11 : 0.1) * (1 - settle));
      gl.uniform2f(uniforms.uTilt, pointer.x * 0.28 * (1 - settle), (0.16 + pointer.y * 0.16) * (1 - settle));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    function dom(p) {
      lines.forEach(function (el) {
        const from = Number(el.getAttribute('data-from'));
        const to = Number(el.getAttribute('data-to'));
        const inn = from <= 0 ? 1 : span(p, from, from + 0.045);
        const out = 1 - span(p, to - 0.045, to);
        const o = Math.min(inn, out);
        el.style.opacity = o.toFixed(3);
        el.style.transform = 'translate3d(0,' + ((1 - inn) * 28 - (1 - out) * 28).toFixed(1) + 'px,0)';
        el.style.visibility = o <= 0.01 ? 'hidden' : 'visible';
      });
      // 마지막 판이 화면 전체로 열리며 아래 목록으로 이어집니다.
      const open = ease(span(p, 0.90, 1));
      const w = pin.clientWidth;
      const h = pin.clientHeight;
      const side = Math.min(w, h) * 0.405;
      const gw = side + (w - side) * open;
      const gh = side + (h - side) * open;
      const x = (w - gw) / 2;
      const y = (h - gh) / 2;
      gate.style.opacity = (span(p, 0.89, 0.905) * (1 - ease(span(p, 0.935, 0.995)))).toFixed(3);
      canvas.style.opacity = (1 - span(p, 0.905, 0.915)).toFixed(3);
      gate.style.clipPath = 'inset(' + y.toFixed(1) + 'px ' + x.toFixed(1) + 'px round ' + (side * 0.055 * (1 - open)).toFixed(1) + 'px)';
    }

    function header(p) {
      const box = root.getBoundingClientRect();
      document.body.classList.toggle('on-stage', box.bottom > 60 && p < 0.985);
    }

    function frame(now) {
      raf = 0;
      if (disposed) return;
      const box = root.getBoundingClientRect();
      const visible = box.bottom > -40 && !document.hidden;
      const goal = target();
      if (shown === null) shown = goal;
      const dt = Math.min(64, now - (last || now));
      shown += (goal - shown) * (1 - Math.exp(-dt / 90));
      if (Math.abs(goal - shown) < 0.0004) shown = goal;
      pointer.x += (pointer.tx - pointer.x) * 0.06;
      pointer.y += (pointer.ty - pointer.y) * 0.06;
      header(shown);
      if (visible) {
        dom(shown);
        if (shown < 0.92) draw(shown, still ? 0 : now);
        // 한 장 그리는 데 오래 걸리면 선명도를 조금씩 낮춥니다.
        if (last && dt > 30) slow += 1; else slow = Math.max(0, slow - 0.5);
        if (slow > 10 && quality > 0.55) { quality *= 0.8; slow = 0; }
        last = now;
        if (!still) raf = window.requestAnimationFrame(frame);
      } else {
        last = 0;
      }
    }

    function wake() {
      if (!raf && !disposed) raf = window.requestAnimationFrame(frame);
    }
    function onPointer(event) {
      if (event.pointerType === 'touch') return;
      pointer.tx = event.clientX / window.innerWidth * 2 - 1;
      pointer.ty = event.clientY / window.innerHeight * 2 - 1;
    }

    window.addEventListener('scroll', wake, { passive: true });
    window.addEventListener('resize', wake);
    document.addEventListener('visibilitychange', wake);
    root.addEventListener('pointermove', onPointer, { passive: true });
    document.body.classList.add('on-stage');
    wake();

    return function dispose() {
      disposed = true;
      if (raf) window.cancelAnimationFrame(raf);
      window.removeEventListener('scroll', wake);
      window.removeEventListener('resize', wake);
      document.removeEventListener('visibilitychange', wake);
      document.body.classList.remove('on-stage');
      const ext = gl && gl.getExtension('WEBGL_lose_context');
      if (ext) ext.loseContext();
    };
  }

  window.Barter = window.Barter || {};
  window.Barter.stage = Object.freeze({ mount: mount });
})();
