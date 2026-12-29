(function () {
  'use strict';

  /** 모든 화면 뒤에서 천천히 흐르는 오로라입니다. 작은 크기로 그린 뒤 늘려서 기기에 부담을 주지 않습니다. */
  const canvas = document.getElementById('aurora');
  if (!canvas) return;
  const still = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'low-power' });
  if (!gl) {
    document.body.classList.add('no-aurora');
    return;
  }

  const VERT = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
  const FRAG = `
precision highp float;
uniform vec2 uRes; uniform float uTime,uShift,uGlow;
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<4;i++){v+=a*noise(p);p=p*2.03+7.1;a*=.5;}return v;}
void main(){
  vec2 uv=gl_FragCoord.xy/uRes; float asp=uRes.x/uRes.y; vec2 p=vec2(uv.x*mix(1.,asp,.65),uv.y);
  vec3 col=vec3(.006,.004,.013);
  for(int i=0;i<3;i++){
    float k=float(i), t=uTime*(.030+.010*k);
    float warp=fbm(vec2(p.x*1.15+k*4.7+t,k*2.1-t*.6+uShift*.35));
    float line=.30+.20*k+(warp-.5)*.95+uShift*.10*(k-1.);
    float d=uv.y-line;
    // 커튼처럼 아래는 또렷하고 위로 길게 번집니다.
    float veil=smoothstep(-.10,.015,d)*exp(-max(d,0.)*(3.3-.5*k));
    float ray=.50+.80*fbm(vec2(p.x*7.+warp*3.+k*9.,uv.y*.55-t*1.6));
    float glow=veil*ray*(.62-.12*k);
    vec3 low=mix(vec3(.07,.27,.46),vec3(.30,.10,.95),smoothstep(-.02,.14,d));
    vec3 tint=mix(low,vec3(.55,.09,.72),smoothstep(.10,.55,d));
    col+=tint*glow*(.35+.65*fbm(vec2(p.x*1.7-t*2.+k*3.,k)));
  }
  col+=vec3(.10,.03,.30)*smoothstep(.9,.0,distance(uv,vec2(.5,.1)))*.35;
  col*=uGlow;
  col*=1.-.35*smoothstep(.35,1.,abs(uv.x-.5)*2.);
  col=pow(col,vec3(.82));
  col+=(hash(gl_FragCoord.xy+fract(uTime))-.5)/160.;
  gl_FragColor=vec4(col,1.);
}`;

  function shader(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader');
    return s;
  }

  const u = {};
  try {
    const prog = gl.createProgram();
    gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('link');
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'a');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    ['uRes', 'uTime', 'uShift', 'uGlow'].forEach(function (n) { u[n] = gl.getUniformLocation(prog, n); });
  } catch (err) {
    console.warn('[aurora]', err);
    document.body.classList.add('no-aurora');
    return;
  }

  let last = 0;
  let shift = 0;
  let glow = -1;

  function draw(now) {
    const w = Math.max(160, Math.round(window.innerWidth / 3));
    const h = Math.max(160, Math.round(window.innerHeight / 3));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      gl.viewport(0, 0, w, h);
    }
    // 글을 읽는 화면에서는 한 단계 어둡게 합니다.
    const goal = document.body.classList.contains('on-stage') ? 0.92 : 0.6;
    glow = glow < 0 || still ? goal : glow + (goal - glow) * 0.05;
    shift += (Math.min(6, window.scrollY / Math.max(1, window.innerHeight)) - shift) * (still ? 1 : 0.06);
    gl.uniform2f(u.uRes, w, h);
    gl.uniform1f(u.uTime, 40 + now * 0.001);
    gl.uniform1f(u.uShift, shift);
    gl.uniform1f(u.uGlow, glow);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    canvas.classList.add('is-ready');
  }

  function frame(now) {
    if (!document.hidden && now - last > 30) {
      last = now;
      draw(now);
    }
    window.requestAnimationFrame(frame);
  }

  if (still) {
    draw(0);
    window.addEventListener('resize', function () { draw(0); });
    window.addEventListener('hashchange', function () { window.setTimeout(function () { draw(0); }, 60); });
  } else {
    window.requestAnimationFrame(frame);
  }
})();
