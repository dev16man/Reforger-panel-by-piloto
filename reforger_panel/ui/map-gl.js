/* Map engines for the live map: 3D terrain (WebGL) and a light 2D one. The island comes from map-data/, which is made
   from the game's own files and is never published; mapfiles.py brings it to this PC. */
window.MapGL = (() => {
const W = 12800, N = 1600, M = N + 1, CELL = W / N, E = 1.5, DATA = 'map-data/';   // metres, grid cells, height exaggeration
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t, ss = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v) };
let sd = 41; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647, L = Float32Array.from({ length: 65536 }, rnd);
const H = new Float32Array(M * M), WD = new Float32Array(M * M), LAKE = -8;      // heights; forest (> 0), lakes (LAKE)
let vec = null, loading = null;
const pic = n => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = DATA + n + '.webp' });
const file = async (n, k) => { const r = await fetch(DATA + n); if (!r.ok) throw Error(n + ' ' + r.status); return r[k]() };
const load = () => loading = loading || Promise.all([file('grid.bin', 'arrayBuffer'), file('vec.json', 'json')]).then(([b, v]) => {
  const g = new Uint16Array(b), n = M * M; for (let k = 0; k < n; k++) { const m = g[n + k], l = (m >> 8) / 255; H[k] = g[k] / 50 - 300; WD[k] = ((m & 255) / 255 - .5) * (1 - l) + LAKE * l }
  // roads as lines per class (0 runway, 1 main, 2 road, 3 track, 5 path); buildings and walls as [x, y, w, d, angle, height]
  const lines = v.roads.map(([c, a]) => { const p = [], cum = [0]; for (let i = 0; i < a.length; i += 2) { p.push({ x: a[i] / 10, y: a[i + 1] / 10 }); const q = p.length; if (q > 1) cum.push(cum[q - 2] + Math.hypot(p[q - 1].x - p[q - 2].x, p[q - 1].y - p[q - 2].y)) } return { c, p, cum, len: cum[cum.length - 1] } });
  const path = f => { const P = new Path2D(); for (const l of lines) if (f(l.c)) l.p.forEach((q, i) => i ? P.lineTo(q.x, q.y) : P.moveTo(q.x, q.y)); return P };
  const tall = h => { const a = h[2] * h[3]; return [...h, a < 25 ? 3 : a < 90 ? 5 : a < 260 ? 7 : a < 900 ? 9 : 12] };
  const buckets = (list, grow) => { const B = {}; for (let [x, y, w, d, a] of list) { const k = (x / 800 | 0) + ',' + (y / 800 | 0), P = B[k] = B[k] || new Path2D(), c = Math.cos(a) / 2, s = Math.sin(a) / 2; w += grow; d += grow; [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([i, j], n) => P[n ? 'lineTo' : 'moveTo'](x + i * w * c - j * d * s, y + i * w * s + j * d * c)); P.closePath() } return B };
  const houses = v.houses.map(tall), water = new Path2D(); for (const [, a] of v.water) for (let i = 0; i < a.length; i += 6) { water.moveTo(a[i] / 10, a[i + 1] / 10); water.lineTo(a[i + 2] / 10, a[i + 3] / 10); water.lineTo(a[i + 4] / 10, a[i + 5] / 10); water.closePath() }
  return vec = { lines, runway: path(c => c === 0), main: path(c => c === 1), roads: path(c => c === 2), tracks: path(c => c === 3), paths: path(c => c === 5), houses, small: v.small, hp: buckets(houses, 0), sp: buckets(v.small, .3), water, bases: v.bases, links: v.links };
}).catch(e => { loading = null; throw e });   // a failed load can be tried again
// metres to the nearest objective of each owner (ours, contested, neutral, enemy): draws the front line in both engines
function reach(obj, n) { const A = new Float32Array(n * n * 4), by = [[], [], [], []]; for (const o of obj) by['fcne'.indexOf(o.own)].push(o); for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = (i + .5) * W / n, y = (j + .5) * W / n; for (const L of by) { let m = 4e8; for (const o of L) { const a = o.x - x, b = o.y - y, d = a * a + b * b; if (d < m) m = d } A[k++] = Math.sqrt(m) } } return A }
const samp = (A, x, y) => { const a = clamp(x / CELL, 0, N - .001), b = clamp(y / CELL, 0, N - .001), i = a | 0, j = b | 0, f = a - i, g = b - j, k = j * M + i; return lerp(lerp(A[k], A[k + 1], f), lerp(A[k + M], A[k + M + 1], f), g) };
const hAt = (x, y) => samp(H, x, y), gnd = (x, y) => Math.max(0, hAt(x, y)) * E;

/* ---------- camera: x east, y south, height up ---------- */
const TAN = Math.tan(17.5 * Math.PI / 180);
function camera(s, w, h) {
  const F = h / 2 / TAN, D = F / s.z; let p = s.pitch, c;
  for (let k = 0; k < 12; k++, p *= .9) { const sp = Math.sin(p), cp = Math.cos(p), sy = Math.sin(s.yaw), cy = Math.cos(s.yaw), f = [-sp * sy, -cp, -sp * cy], r = [cy, 0, -sy], u = [cp * -sy, sp, cp * -cy];
    c = { F, D, f, r, u, w, h, cx: w / 2 + s.ox, cy: h / 2 + s.oy, p: [s.x - f[0] * D, s.gh - f[1] * D, s.y - f[2] * D], pitch: p, yaw: s.yaw, z: s.z, x: s.x, y: s.y, gh: s.gh }; if (c.p[1] > gnd(c.p[0], c.p[2]) + 25) break }
  c.pr = (x, y, lift = 0) => { const a = x - c.p[0], b = gnd(x, y) + lift - c.p[1], d = y - c.p[2], z = a * c.f[0] + b * c.f[1] + d * c.f[2]; if (z < D * .04) return null; const k = F / z; return [c.cx + (a * c.r[0] + d * c.r[2]) * k, c.cy - (a * c.u[0] + b * c.u[1] + d * c.u[2]) * k, k] };
  const ray = (X, Y) => { const a = (X - c.cx) / F, b = -(Y - c.cy) / F; return [0, 1, 2].map(i => c.f[i] + c.r[i] * a + c.u[i] * b) };
  c.plane = (X, Y, g = s.gh) => { const d = ray(X, Y), t = Math.min(d[1] < -.01 ? (g - c.p[1]) / d[1] : 1e9, D * 6); return { x: c.p[0] + d[0] * t, y: c.p[2] + d[2] * t } };
  c.pick = (X, Y) => { const d = ray(X, Y); if (d[1] > -.01) return c.plane(X, Y); let a = Math.max(0, (420 * E - c.p[1]) / d[1]), b = -c.p[1] / d[1], n = 140, t = a; for (let i = 0; i <= n; i++) { t = lerp(a, b, i / n); if (c.p[1] + d[1] * t <= gnd(c.p[0] + d[0] * t, c.p[2] + d[2] * t)) { let lo = lerp(a, b, Math.max(0, i - 1) / n); for (let q = 0; q < 10; q++) { const m = (lo + t) / 2; if (c.p[1] + d[1] * m <= gnd(c.p[0] + d[0] * m, c.p[2] + d[2] * m)) t = m; else lo = m } break } } return { x: clamp(c.p[0] + d[0] * t, 0, W), y: clamp(c.p[2] + d[2] * t, 0, W) } };
  return c;
}
// straight down, north up, no perspective: for the 2D engine
function camera2(s, w, h) { const cx = w / 2 + s.ox, cy = h / 2 + s.oy, z = s.z, at = (X, Y) => ({ x: s.x + (X - cx) / z, y: s.y + (Y - cy) / z }); return { flat: true, w, h, cx, cy, z, x: s.x, y: s.y, yaw: 0, pitch: 0, pr: (x, y) => [cx + (x - s.x) * z, cy + (y - s.y) * z, z], plane: at, pick: (X, Y) => { const p = at(X, Y); return { x: clamp(p.x, 0, W), y: clamp(p.y, 0, W) } } } }

/* ---------- shaders ---------- */
const PROJ = `uniform vec3 cam,rt,up,fw;uniform vec4 pj;uniform vec2 nf;
vec4 proj(vec3 P,out float z){vec3 d=P-cam;z=dot(d,fw);return vec4(dot(d,rt)*pj.x+pj.z*z,dot(d,up)*pj.y-pj.w*z,(z*(nf.y+nf.x)-2.*nf.x*nf.y)/(nf.y-nf.x),z);}`;
const VS = `#version 300 es
precision highp float;in vec2 p;uniform sampler2D T;out vec2 w;out float vz;${PROJ}
void main(){w=p;float h=max(textureLod(T,(clamp(w,0.,${W}.)/${CELL}.+.5)/${M}.,0.).r,0.)*${E};gl_Position=proj(vec3(w.x,h,w.y),vz);}`;
const LIGHT = `uniform vec3 L,sun,amb,haze;uniform float dist,night;uniform int style;
vec3 fog(vec3 c,float z){float f=1.-exp(-max(0.,z-dist*1.35)/(dist*2.6));return mix(c,haze,clamp(f,0.,1.)*.92);}
vec3 grade(vec3 c){if(style==1){float g=dot(c,vec3(.3,.55,.15));c=mix(vec3(g),c,.28)*vec3(.62,.72,.74)+vec3(.012,.02,.024);}return c;}`;
const FS = `#version 300 es
precision highp float;precision highp sampler2D;in vec2 w;in float vz;out vec4 O;
uniform sampler2D T,Rg,Rl,Sg,Sl,Q;uniform vec3 lr;uniform vec3 cl[4];uniform vec4 lay;${LIGHT}
float h1(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+1.),f.x),f.y);}
vec4 tx(vec2 q){return texture(T,(clamp(q,0.,${W}.)/${CELL}.+.5)/${M}.);}
vec4 bic(vec2 q){vec2 c=clamp(q,0.,${W}.)/${CELL}.+.5,i=floor(c-.5)+.5,f=c-i,g=1.-f;vec2 a=g*g*g/6.,b=(4.-6.*f*f+3.*f*f*f)/6.,d=(4.-6.*g*g+3.*g*g*g)/6.,e=f*f*f/6.,s0=a+b,s1=d+e,p0=(i-1.+b/s0)/${M}.,p1=(i+1.+e/s1)/${M}.;
return (texture(T,vec2(p0.x,p0.y))*s0.x+texture(T,vec2(p1.x,p0.y))*s1.x)*s0.y+(texture(T,vec2(p0.x,p1.y))*s0.x+texture(T,vec2(p1.x,p1.y))*s1.x)*s1.y;}
float line(float v,float wd){float f=fwidth(v);float d=abs(fract(v-.5)-.5)/max(f,1e-6);return (1.-smoothstep(wd-.5,wd+.7,d))*(1.-smoothstep(.12,.34,f));}
void main(){
 vec4 t=bic(w);float h=t.r,h0=h;if(t.a<-3.)h=-15.;vec2 dx=dFdx(w),dy=dFdy(w);float px=sqrt(abs(dx.x*dy.y-dx.y*dy.x))+1e-4;float slope=length(t.yz);
 float n1=ns(w/430.),n2=ns(w/97.),n3=ns(w/19.),n4=ns(w/4.3);float f3=1.-smoothstep(5.,16.,px),f4=1.-smoothstep(1.2,4.,px);n3=mix(.5,n3,f3);n4=mix(.5,n4,f4);
 vec3 c;float lit=1.;vec3 light;bool paper=style==2;
 float sh=1.;vec2 ld=normalize(L.xz);float tl=L.y/length(L.xz);float d=22.;for(int i=0;i<13;i++){float g=tx(w+ld*d).r;sh=min(sh,1.-clamp(((max(g,0.)-max(h,0.))*${E}-d*tl)/(d*.09+4.),0.,1.));d*=1.42;}
 vec4 od=texture(Q,w/${W}.);float near=min(min(od.x,od.y),min(od.z,od.w));vec2 lu=lr.z>0.?(w-lr.xy)/lr.z:vec2(-1);float le=smoothstep(0.,.04,min(min(lu.x,lu.y),1.-max(lu.x,lu.y)));
 if(h>0.){
  vec2 g=t.yz*${E};g+=(vec2(ns(w/31.+3.),ns(w/31.+51.))-.5)*.12*f3+(vec2(ns(w/7.),ns(w/7.+17.))-.5)*.16*f4;
  float wv=t.a+(n3-.5)*.1*f3;float aa=max(.004,px*.0009);float wd=smoothstep(-aa,aa,wv)*smoothstep(.5,2.,h);
  if(paper){
   c=mix(vec3(.955,.93,.845),vec3(.885,.81,.665),smoothstep(20.,330.,h));c=mix(c,vec3(.765,.85,.655),wd*.95);float ed=1.-smoothstep(0.,1.6,abs(wv)/max(fwidth(wv),1e-5));c=mix(c,vec3(.42,.56,.34),ed*.55*step(1.,h));
   vec3 n=normalize(vec3(-t.y*2.6,1,-t.z*2.6));light=vec3(clamp(.66+.5*dot(n,normalize(vec3(-.6,.75,-.5))),.55,1.08));c*=light;
  }else{
   c=mix(texture(Sg,w/${W}.).rgb,texture(Sl,clamp(lu,0.,1.)).rgb,le);c=pow(c,vec3(.92))*1.42;c*=.88+.12*n3+.14*n4;
   float rk=smoothstep(.5,.85,slope+(n2-.5)*.2+(n3-.5)*.14);c=mix(c,vec3(.41,.39,.355)*(.7+.35*n3+.28*n4),rk*.6);
   float edge=smoothstep(-.03,.02,tx(w+ld*(11./max(tl,.45))).a+(n2-.5)*.05)*step(1.,h);
   if(wd>.01){vec3 fc=mix(vec3(.085,.14,.06),vec3(.175,.225,.085),n1*.5+n2*.6);float cr=1.-smoothstep(1.6,4.6,px);
    if(cr>.01){vec2 q=w/9.5,i=floor(q),fr=fract(q);float md=9.;vec2 mv=vec2(0);float mk=0.;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 o=vec2(x,y);vec2 r=o+vec2(h1(i+o),h1(i+o+19.))*.75+.12-fr;float dd=dot(r,r);if(dd<md){md=dd;mv=r;mk=h1(i+o+5.);}}
     float dm=sqrt(md);vec3 tc=mix(vec3(.11,.17,.06),vec3(.25,.29,.1),mk)*(1.15-dm*.95);g=mix(g,mv*2.1,cr*wd*.75);fc=mix(fc,tc,cr);}
    else fc*=.72+.56*n3;
    c=mix(c,fc,wd);}
   vec3 n=normalize(vec3(-g.x,1.,-g.y));float df=max(dot(n,L),0.)*sh*(1.-edge*(1.-wd)*.62);light=amb*(.72+.28*n.y)+sun*df;c*=light*1.55;
  }
 }else{
  float q=-h;if(paper){c=mix(vec3(.80,.895,.905),vec3(.635,.775,.83),1.-exp(-q/45.));light=vec3(1);}
  else{vec2 g=(vec2(ns(w/23.),ns(w/23.+9.))-.5)*.10*f3+(vec2(ns(w/120.+4.),ns(w/120.+44.))-.5)*.05;vec3 n=normalize(vec3(g.x,1.,g.y)),v=normalize(cam3());
   c=mix(vec3(.135,.36,.36),vec3(.022,.085,.125),1.-exp(-q/17.));c=mix(c,vec3(.36,.43,.34),exp(-q/2.2)*.6);light=amb+sun*max(L.y,0.)*mix(.45,1.,sh);c*=light*1.35;
   c+=sun*pow(max(dot(reflect(-L,n),v),0.),70.)*.5;c=mix(c,haze,pow(1.-max(v.y,0.),4.)*.5);
   float fo=exp(-q/.9)*(.55+.45*n3)+(1.-smoothstep(.0,.5,abs(q-3.4+n2*2.6)))*.22*f3;c+=vec3(.7,.76,.74)*fo*light*.4;}
 }
 vec4 r=mix(texture(Rg,w/${W}.),texture(Rl,clamp(lu,0.,1.)),le);
 c=c*(1.-r.a)+r.rgb*(paper?vec3(1):(amb+sun*max(L.y,.2)*sh)*1.35);
 c=grade(c);
 if(!paper)c+=vec3(1.,.62,.25)*night*.34*exp(-near/170.)*step(0.,h);
 if(lay.z>0.){vec2 q=w+(vec2(n1,ns(w/430.+70.))-.5)*260.+(vec2(n2,ns(w/97.+20.))-.5)*50.;vec4 b=texture(Q,q/${W}.);
  int k=0;for(int i=1;i<4;i++)if(b[i]<b[k])k=i;float s=1e9;for(int i=0;i<4;i++)if(i!=k)s=min(s,b[i]);float e=(s-b[k])*.5;float a=step(0.,h);vec3 tc=cl[k];
  float ht=k==3?.55+.45*smoothstep(.35,.65,abs(fract((w.x+w.y)/(px*11.))-.5)*2.):1.;float ls=k==2?.3:1.;float lf=k==1?.55:1.;
  c=mix(c,tc,a*lay.z*ls*lf*(paper?.17:.12)*ht);c=mix(c,tc,a*lay.z*ls*(.42*exp(-e/(px*15.))+.95*(1.-smoothstep(1.,2.,e/px))));}
 if(lay.x>0.&&h>1.){float a=line(h/20.,.35)*(paper?.42:.13),b=line(h/100.,.75)*(paper?.7:.27);c=mix(c,paper?vec3(.55,.37,.18):vec3(.9,.93,.8),max(a,b)*lay.x);}
 {float a=1.-smoothstep(0.,1.3,abs(h0)/max(fwidth(h0),1e-4));c=mix(c,paper?vec3(.2,.42,.56):vec3(.75,.86,.84),a*(paper?.9:.35));}
 if(lay.y>0.){float a=max(line(w.x/1000.,.25),line(w.y/1000.,.25))*(paper?.32:.17),b=px<1.7?max(line(w.x/100.,.1),line(w.y/100.,.1))*.08:0.;if(w.x<0.||w.y<0.||w.x>${W}.||w.y>${W}.)a=b=0.;c=mix(c,paper?vec3(.12,.2,.3):vec3(.88,.95,.93),max(a,b)*lay.y);}
 O=vec4(fog(c,vz),1);}`.replace('void main(){', 'uniform vec3 vd;vec3 cam3(){return vd;}\nvoid main(){');
const VO = `#version 300 es
precision highp float;in vec3 p,n;in vec4 a,b;out vec3 vn;out float vz,k,yy;flat out float kind;${PROJ}
void main(){float s=sin(a.z),c=cos(a.z);vec3 q=p*vec3(b.x,b.z,b.y),m=n/vec3(b.x,b.z,b.y);vn=normalize(vec3(m.x*c-m.z*s,m.y,m.x*s+m.z*c));k=fract(sin(a.x*12.98+a.y*78.2)*4375.5);kind=b.w;yy=p.y;gl_Position=proj(vec3(a.x+q.x*c-q.z*s,a.w+q.y,a.y+q.x*s+q.z*c),vz);}`;
const FO = `#version 300 es
precision highp float;in vec3 vn;in float vz,k,yy;flat in float kind;out vec4 O;${LIGHT}
void main(){vec3 n=normalize(vn),c;if(kind>1.5)c=mix(vec3(.42,.41,.37),vec3(.55,.51,.43),k);else if(kind>.5)c=mix(vec3(.10,.165,.06),vec3(.235,.28,.1),k)*(.55+.6*yy);else if(n.y>.25)c=k<.45?vec3(.47,.24,.17):k<.7?vec3(.33,.33,.34):vec3(.5,.37,.27);else c=mix(vec3(.74,.7,.61),vec3(.6,.56,.5),k);
 if(style==2){c=n.y>.25?vec3(.34,.3,.27):vec3(.23,.2,.18);O=vec4(fog(c,vz),1);return;}
 c*=(amb*(.75+.25*n.y)+sun*max(dot(n,L),0.))*1.5;c=grade(c);if(kind<.5&&n.y<.25)c+=vec3(1.,.66,.3)*night*step(.35,k)*.75;O=vec4(fog(c,vz),1);}`;

const hex = s => { const m = /^#(..)(..)(..)/.exec(s) || [0, '88', '88', '88']; return [1, 2, 3].map(i => parseInt(m[i], 16) / 255) };
function sunAt(t) {                                               // light for a time of day (0-24 h)
  const a = (t - 6) / 12 * Math.PI, e = Math.sin(a), day = ss(-.08, .28, e), low = 1 - ss(.1, .6, e), v = e > -.05 ? [Math.cos(a), Math.max(.2, e) * .95, .42] : [-.5, .75, -.4], n = Math.hypot(...v);
  return { L: v.map(q => q / n), sun: [lerp(.16, lerp(1.02, 1.12, low), day), lerp(.21, lerp(.97, .8, low), day), lerp(.34, lerp(.88, .52, low), day)], amb: [lerp(.1, .36, day), lerp(.135, .40, day), lerp(.21, .47, day)], night: 1 - day, haze: [lerp(.035, lerp(.60, .62, low), day), lerp(.05, lerp(.69, .55, low), day), lerp(.085, lerp(.75, .48, low), day)] };
}
function create(cv) {
  const gl = cv.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' }); if (!gl) return null;
  const prog = (v, f, at) => { const p = gl.createProgram(); [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]].forEach(([k, s]) => { const o = gl.createShader(k); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) console.error('Map shader: ' + gl.getShaderInfoLog(o)); gl.attachShader(p, o) }); at.forEach((n, i) => gl.bindAttribLocation(p, i, n)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) console.error('Map shader: ' + gl.getProgramInfoLog(p)); const c = {}; return { p, u: n => n in c ? c[n] : c[n] = gl.getUniformLocation(p, n) } };
  const A = prog(VS, FS, ['p']), B = prog(VO, FO, ['p', 'n', 'a', 'b']);
  let dead = false;
  const buf = (t, d, u = gl.STATIC_DRAW) => { const b = gl.createBuffer(); gl.bindBuffer(t, b); gl.bufferData(t, d, u); return b };
  // height, slopes and forest in one texture
  const D = new Float32Array(M * M * 4); for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { const k = j * M + i, a = H[j * M + Math.max(0, i - 1)], b = H[j * M + Math.min(N, i + 1)], c = H[Math.max(0, j - 1) * M + i], d = H[Math.min(N, j + 1) * M + i]; D.set([H[k], (b - a) / CELL / 2, (d - c) / CELL / 2, WD[k]], k * 4) }
  const tex = (unit, mip) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t };
  tex(0); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, M, M, 0, gl.RGBA, gl.FLOAT, D);
  const an = gl.getExtension('EXT_texture_filter_anisotropic'), blank = new Uint8Array(4); for (const u of [1, 2, 3, 4]) { tex(u, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, blank); if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 8) }
  tex(5); const terr = o => { gl.activeTexture(gl.TEXTURE5); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, 256, 256, 0, gl.RGBA, gl.FLOAT, reach(o, 256).map(v => Math.min(v, 20000))) };
  // ground mesh; the outer row stretches far out to sea
  const g = 800, V = new Float32Array((g + 1) * (g + 1) * 2), I = new Uint32Array(g * g * 6), ax = i => i === 0 ? -90000 : i === g ? W + 90000 : (i - 1) / (g - 2) * W; let q = 0;
  for (let j = 0; j <= g; j++) for (let i = 0; i <= g; i++) { V[q++] = ax(i); V[q++] = ax(j) } q = 0; for (let j = 0; j < g; j++) for (let i = 0; i < g; i++) { const k = j * (g + 1) + i; I.set([k, k + g + 1, k + 1, k + 1, k + g + 1, k + g + 2], q); q += 6 }
  const va = gl.createVertexArray(); gl.bindVertexArray(va); buf(gl.ARRAY_BUFFER, V); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); buf(gl.ELEMENT_ARRAY_BUFFER, I);
  const solid = (tri, dyn) => { const v = gl.createVertexArray(); gl.bindVertexArray(v); buf(gl.ARRAY_BUFFER, new Float32Array(tri)); [0, 1].forEach(i => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 24, i * 12) }); const b = buf(gl.ARRAY_BUFFER, 4, gl.DYNAMIC_DRAW); [2, 3].forEach(i => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, (i - 2) * 16); gl.vertexAttribDivisor(i, 1) }); gl.bindVertexArray(null); return { v, b, n: tri.length / 6, c: 0, set(d) { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_DRAW); this.c = d.length / 8 } } };
  const T = [], face = (n, ...p) => { for (let i = 1; i + 1 < p.length; i++) for (const v of [p[0], p[i], p[i + 1]]) T.push(...v, ...n) }, a = .5, r = .62;
  face([0, 0, 1], [-a, 0, a], [a, 0, a], [a, r, a], [-a, r, a]); face([0, 0, -1], [a, 0, -a], [-a, 0, -a], [-a, r, -a], [a, r, -a]); face([1, 0, 0], [a, 0, a], [a, 0, -a], [a, r, -a], [a, 1, 0], [a, r, a]); face([-1, 0, 0], [-a, 0, -a], [-a, 0, a], [-a, r, a], [-a, 1, 0], [-a, r, -a]); face([0, 1, .75], [-a, r, a], [a, r, a], [a, 1, 0], [-a, 1, 0]); face([0, 1, -.75], [a, r, -a], [-a, r, -a], [-a, 1, 0], [a, 1, 0]);
  const house = solid(T), wall = solid(T), C = []; for (let i = 0; i < 7; i++) { const x = i / 7 * 6.2832, y = (i + 1) / 7 * 6.2832, m = (x + y) / 2, n = [Math.cos(m), .45, Math.sin(m)]; for (const [p, Q] of [[[Math.cos(x) * .5, .12, Math.sin(x) * .5], n], [[0, 1, 0], n], [[Math.cos(y) * .5, .12, Math.sin(y) * .5], n]]) C.push(...p, ...Q) } const tree = solid(C);
  let vkey = '', loc = null, okey = '', sat = null; const tiles = new Map();
  const paint = (c, x, y, s, style) => { const g = c.getContext('2d'), k = c.width / s, P = style === 2; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height); g.setTransform(k, 0, 0, k, -x * k, -y * k); g.lineCap = g.lineJoin = 'round'; const mn = 1.3 / k;
    const st = (p, col, w, m = 1) => { g.strokeStyle = col; g.lineWidth = Math.max(w, mn * m); g.stroke(p) };
    if (P) { st(vec.paths, '#a98455', 1.6, k > .4 ? 1 : .3); st(vec.tracks, '#8f6a3e', 4, .8); st(vec.runway, '#8d897f', 26); st(vec.roads, '#7d4a24', 11, 2.4); st(vec.main, '#7d4a24', 15, 3); st(vec.roads, '#f3c58a', 7.5, 1.4); st(vec.main, '#e58f4c', 11, 2) }
    else if (k < 1) { st(vec.roads, '#cfc6aa66', 7, 1); st(vec.main, '#e2d8b88c', 10, 1.3) }       // the ground picture already shows every road
    g.fillStyle = P ? '#4a4038' : '#16171266'; for (let j = Math.floor(y / 800) - 1; j <= (y + s) / 800; j++) for (let i = Math.floor(x / 800) - 1; i <= (x + s) / 800; i++) { const q = i + ',' + j; if (vec.hp[q]) g.fill(vec.hp[q]); if (P && k > .5 && vec.sp[q]) g.fill(vec.sp[q]) } };
  const up = (unit, c) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D) };
  const cg = document.createElement('canvas'), cl = document.createElement('canvas'); cg.width = cg.height = 4096; cl.width = cl.height = 2048;
  const cs = document.createElement('canvas'); cs.width = cs.height = 2048;
  // one-metre ground pictures near the view; the whole-island picture stands in until they arrive
  const ground = (x, y, s) => { const g = cs.getContext('2d'), k = 2048 / s, q = sat.width / W; g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#4a4a38'; g.fillRect(0, 0, 2048, 2048); g.setTransform(k, 0, 0, k, -x * k, -y * k); g.drawImage(sat, 0, 0, W, W); if (s < 5200) for (let j = Math.max(0, y / 1280 | 0); j < 10 && j * 1280 < y + s; j++) for (let i = Math.max(0, x / 1280 | 0); i < 10 && i * 1280 < x + s; i++) { const n = `s_${i}_${j}`, t = tiles.get(n); if (t) { tiles.delete(n); tiles.set(n, t); if (t.width) g.drawImage(t, i * 1280, j * 1280, 1280.5, 1280.5) } else if (sea(i, j)) continue; else { tiles.set(n, {}); pic(n).then(p => { tiles.set(n, p); if (loc) loc.old = true }, () => {}); if (tiles.size > 40) tiles.delete(tiles.keys().next().value) } } up(4, cs) };
  const sea = (i, j) => { for (let b = 0; b <= 1280; b += 32) for (let a = 0; a <= 1280; a += 32) if (hAt(i * 1280 + a, j * 1280 + b) > 0) return false; return true };
  return {
    async ready() { const inst = (h, k) => [h[0], h[1], h[4], gnd(h[0], h[1]) - 1, h[2], h[3], (h[5] || 1.7) * E, k]; house.set(new Float32Array(vec.houses.flatMap(h => inst(h, 0)))); wall.set(new Float32Array(vec.small.flatMap(h => inst(h, 2)))); sat = await pic('sat'); if (dead) return; up(3, sat) },
    free() { dead = true; tiles.clear(); const x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext() },
    stale: c => !loc || loc.old || Math.hypot(c.x - loc.cx, c.y - loc.cy) > loc.s * .16 || Math.abs(Math.log(c.z / loc.z)) > .3,
    local(c, style) {                                               // sharp roads and trees around the view
      const s = clamp(1500 / c.z, 500, W); loc = { cx: c.x, cy: c.y, s, z: c.z, on: s < 7000 }; if (loc.on) { paint(cl, c.x - s / 2, c.y - s / 2, s, style); up(2, cl); if (style !== 2) ground(c.x - s / 2, c.y - s / 2, s) }
      const out = []; if (c.z > .3 && style !== 2) { const R = Math.min(1150, 900 / c.z), k = 13; for (let j = Math.floor((c.y - R) / k); j * k < c.y + R && out.length < 96000; j++) for (let i = Math.floor((c.x - R) / k); i * k < c.x + R; i++) { const a = L[(j * 131 + i * 17) & 65535], b = L[(j * 57 + i * 193 + 999) & 65535], x = (i + a) * k, y = (j + b) * k, d = Math.hypot(x - c.x, y - c.y); if (d < R && samp(WD, x, y) > .06 && hAt(x, y) > 1) { const q = (7.5 + a * 5) * (1 - ss(.8, 1, d / R)); out.push(x, y, b * 6, gnd(x, y), q * .95, q * .95, q * 1.9 * 1.25, 1) } } } tree.set(new Float32Array(out)) },
    draw(c, o) {
      const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, s = sunAt(o.time), P = o.style === 2; if (P) { s.night = 0; s.haze = [.80, .86, .86] } else if (o.style === 1) s.haze = s.haze.map((v, i) => v * [.22, .27, .29][i]);
      if (vkey !== '' + o.style) { vkey = '' + o.style; paint(cg, 0, 0, W, o.style); up(1, cg); loc = null } if (!loc) this.local(c, o.style); const ok = o.obj.map(b => b.own).join(''); if (ok !== okey) { okey = ok; terr(o.obj) }
      gl.viewport(0, 0, w, h); gl.clearColor(...s.haze, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST);
      const com = p => { gl.useProgram(p.p); gl.uniform3fv(p.u('cam'), c.p); gl.uniform3fv(p.u('rt'), c.r); gl.uniform3fv(p.u('up'), c.u); gl.uniform3fv(p.u('fw'), c.f); gl.uniform4f(p.u('pj'), c.F / (c.w / 2), c.F / (c.h / 2), (c.cx - c.w / 2) / (c.w / 2), (c.cy - c.h / 2) / (c.h / 2)); gl.uniform2f(p.u('nf'), c.D * .04, c.D * 3 + 60000);
        gl.uniform3fv(p.u('L'), s.L); gl.uniform3fv(p.u('sun'), s.sun); gl.uniform3fv(p.u('amb'), s.amb); gl.uniform3fv(p.u('haze'), s.haze); gl.uniform1f(p.u('dist'), c.D); gl.uniform1f(p.u('night'), s.night); gl.uniform1i(p.u('style'), o.style) };
      com(A); ['T', 'Rg', 'Rl', 'Sg', 'Sl', 'Q'].forEach((n, i) => gl.uniform1i(A.u(n), i)); gl.uniform3f(A.u('lr'), loc.cx - loc.s / 2, loc.cy - loc.s / 2, loc.on ? loc.s : 0); gl.uniform3fv(A.u('cl'), o.colors.flatMap(hex)); gl.uniform4f(A.u('lay'), +o.contours, +o.grid, +o.areas, 0); gl.uniform3f(A.u('vd'), -c.f[0], -c.f[1], -c.f[2]);
      gl.bindVertexArray(va); gl.drawElements(gl.TRIANGLES, I.length, gl.UNSIGNED_INT, 0);
      if (c.z > .08) { com(B); for (const m of [house, wall, tree]) if (m.c && (m !== wall || c.z > .3)) { gl.bindVertexArray(m.v); gl.drawArraysInstanced(gl.TRIANGLES, 0, m.n, m.c) } } gl.bindVertexArray(null);
    },
  };
}
/* ---------- 2D: ready-made pictures and vector lines on a plain canvas; draws only when something changes ---------- */
/* 2D looks. src: ground picture to recolour (none: drawn from the heights); road: [edge, main, road, track, path] colours */
const LOOKS = {
  night: { src: 'r', f: 'saturate(.5) brightness(.5) contrast(1.12)', tint: '#16324a', ta: .3, shade: .62, sea: '#07131c', water: '#0f2c3d', road: ['#05090ccc', '#f0c987', '#c9cdc6', '#8f9689', '#767d72'], house: '#e8ddc8', small: '#8a897f', edge: '#0008' },
  steel: { src: 'r', f: 'grayscale(1) brightness(.62) contrast(1.05)', tint: '#22344a', ta: .42, shade: .5, sea: '#0c1622', water: '#17293b', road: ['#0a111acc', '#ffffff', '#c3cfdc', '#8494a6', '#687789'], house: '#ffb765', small: '#93856f', edge: '#0007' },
  slate: { h: [[0, 38, 47, 54], [120, 47, 57, 62], [260, 62, 71, 74], [400, 84, 91, 92]], wood: [27, 48, 45], line: [150, 175, 180, .2], shade: .75, sea: '#111b23', water: '#1a3442', road: ['#0b1115cc', '#f2b45c', '#c8a876', '#84796a', '#6c675d'], house: '#c9d3d6', small: '#75828a', edge: '#0008' },
  terrain: { h: [[0, 196, 208, 160], [60, 214, 214, 162], [150, 226, 205, 150], [260, 205, 168, 122], [400, 238, 232, 224]], wood: [128, 164, 112], line: [110, 80, 45, .26], shade: .62, sea: '#8fb9cf', water: '#7fb0ca', road: ['#5d4634', '#f0803c', '#ffffff', '#8a6a48', '#a08463'], house: '#4c423b', small: '#857a6c', edge: '#2a231d' },
};
let relief = null;
const shade = () => { if (relief) return relief; const c = relief = document.createElement('canvas'), x = (c.width = c.height = N, c.getContext('2d')), d = x.createImageData(N, N), D = new Uint32Array(d.data.buffer), at = (i, j) => Math.max(0, H[clamp(j, 0, N) * M + clamp(i, 0, N)]);
  for (let j = 0, k = 0; j < N; j++) for (let i = 0; i < N; i++, k++) { const a = (at(i + 1, j) - at(i - 1, j)) / 16 * 2.2, b = (at(i, j + 1) - at(i, j - 1)) / 16 * 2.2, l = (a * .5 + b * .62 + .78) / Math.sqrt(a * a + b * b + 1) / .995, v = clamp((l - .784) * 1.5, -1, 1); D[k] = v < 0 ? (-v * 255 | 0) << 24 : (v * 130 | 0) << 24 | 0xffffff } x.putImageData(d, 0, 0); return c };
const paint = K => { const n = 3200, c = document.createElement('canvas'), x = (c.width = c.height = n, c.getContext('2d')), d = x.createImageData(n, n), sea = hex(K.sea).map(v => v * 255), q = W / n;
  for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k += 4) { const X = (i + .5) * q, Y = (j + .5) * q, h = hAt(X, Y); let r, g, b;
    if (h <= 0) { const e = 1 + .2 * Math.exp(h / 9); r = sea[0] * e; g = sea[1] * e; b = sea[2] * e }
    else { let s = 1; while (s < K.h.length - 1 && K.h[s][0] < h) s++; const A = K.h[s - 1], B = K.h[s], t = clamp((h - A[0]) / (B[0] - A[0]), 0, 1), w = ss(-.08, .08, samp(WD, X, Y)) * .8; r = lerp(lerp(A[1], B[1], t), K.wood[0], w); g = lerp(lerp(A[2], B[2], t), K.wood[1], w); b = lerp(lerp(A[3], B[3], t), K.wood[2], w);
      const gx = hAt(X + 2, Y) - hAt(X - 2, Y), gy = hAt(X, Y + 2) - hAt(X, Y - 2), sl = Math.hypot(gx, gy) / 4 * q + 1e-4, f = h / 20, dd = Math.abs(f - Math.round(f)) * 20 / sl, big = Math.round(f) % 5 === 0, l = sl > .06 ? clamp((big ? 1.1 : .75) - dd, 0, 1) * K.line[3] * (big ? 2.2 : 1) : 0; r = lerp(r, K.line[0], l); g = lerp(g, K.line[1], l); b = lerp(b, K.line[2], l) }
    d.data[k] = r; d.data[k + 1] = g; d.data[k + 2] = b; d.data[k + 3] = 255 } x.putImageData(d, 0, 0); x.globalAlpha = K.shade; x.drawImage(shade(), 0, 0, n, n); return c };
const deep = {}, sea = K => deep[K.sea] = deep[K.sea] || (() => { const c = document.createElement('canvas'), x = (c.width = c.height = N, c.getContext('2d')), d = x.createImageData(N, N), q = hex(K.sea).map(v => v * 255); for (let j = 0, k = 0; j < N; j++) for (let i = 0; i < N; i++, k += 4) { d.data[k] = q[0]; d.data[k + 1] = q[1]; d.data[k + 2] = q[2]; d.data[k + 3] = 255 * Math.max(ss(1, 16, -H[j * M + i]), 1 - Math.min(i, j, N - 1 - i, N - 1 - j) / 6) } x.putImageData(d, 0, 0); return c })();
const cook = (p, K, i, j, m) => { const c = document.createElement('canvas'), w = c.width = p.width, h = c.height = p.height, x = c.getContext('2d'); x.filter = K.f; x.drawImage(p, 0, 0); x.filter = 'none'; x.globalCompositeOperation = 'color'; x.globalAlpha = K.ta; x.fillStyle = K.tint; x.fillRect(0, 0, w, h); x.globalCompositeOperation = 'source-over'; x.globalAlpha = K.shade; x.drawImage(shade(), i * m / CELL, j * m / CELL, m / CELL, m / CELL, 0, 0, w, h); x.globalAlpha = 1; x.drawImage(sea(K), i * m / CELL, j * m / CELL, m / CELL, m / CELL, 0, 0, w, h); return c };
function flat(cv) {
  const scr = cv.getContext('2d', { alpha: false }), buf = document.createElement('canvas'), g = buf.getContext('2d', { alpha: false }); let B = null, bkey = '', lz = 0, rough = false;   // buf: the ground, drawn once with a margin and then only moved
  const img = new Map(), ar = document.createElement('canvas'), n = 768; ar.width = ar.height = n; let akey = '', fresh = false, dead = false;
  const get = k => { const t = img.get(k); if (t) { img.delete(k); img.set(k, t); return t.width ? t : null } img.set(k, {}); const [a, i, j, L] = k.split('_'), K = LOOKS[L]; (a === 'h' ? new Promise(r => setTimeout(() => r(paint(K)), 30)) : pic(i ? `${a}_${i}_${j}` : a).then(p => K ? cook(p, K, +i, +j, i ? 3200 : W) : p)).then(p => { if (!dead) { img.set(k, p); fresh = true } }, () => {}); if (img.size > 24) img.delete(img.keys().next().value); return null };
  const area = (obj, cols) => { const A = reach(obj, n), x = ar.getContext('2d'), d = x.createImageData(n, n), C = cols.map(hex); for (let k = 0; k < n * n; k++) { const X = (k % n + .5) * W / n, Y = ((k / n | 0) + .5) * W / n; if (hAt(X, Y) <= 0) continue; let b = 0; for (let i = 1; i < 4; i++) if (A[k * 4 + i] < A[k * 4 + b]) b = i; let s = 1e9; for (let i = 0; i < 4; i++) if (i !== b) s = Math.min(s, A[k * 4 + i]); const c = C[b]; for (let i = 0; i < 3; i++) d.data[k * 4 + i] = c[i] * 255; d.data[k * 4 + 3] = 30 + 130 * Math.exp(-(s - A[k * 4 + b]) / 55) } x.putImageData(d, 0, 0) };
  const ground = (c, o, q) => {
      const K = LOOKS[o.look], P = o.style === 2 && !K, z = c.z, k = z * q, a = K ? K.src || 'h' : P ? 'p' : 'r', T = K ? '_' + o.look : '', x0 = c.x - c.cx / z, y0 = c.y - c.cy / z, x1 = x0 + c.w / z, y1 = y0 + c.h / z, mn = 1 / z;
      g.setTransform(q, 0, 0, q, 0, 0); g.fillStyle = K ? K.sea : P ? '#a1c6d4' : '#0b222f'; g.fillRect(0, 0, c.w, c.h); g.setTransform(k, 0, 0, k, (c.cx - c.x * z) * q, (c.cy - c.y * z) * q); g.imageSmoothingQuality = 'medium';
      const base = get(K ? `${a}__${T}` : a); if (base) g.drawImage(base, 0, 0, W, W); if (k > .19 && a !== 'h') for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) if (i * 3200 < x1 && i * 3200 + 3200 > x0 && j * 3200 < y1 && j * 3200 + 3200 > y0) { const t = get(`${a}_${i}_${j}${T}`); if (t) g.drawImage(t, i * 3200, j * 3200, 3200 + mn, 3200 + mn) }
      if (o.areas) { const s = o.obj.map(b => b.own).join('') + o.colors; if (s !== akey) { akey = s; area(o.obj, o.colors) } g.drawImage(ar, 0, 0, W, W) }
      g.lineCap = g.lineJoin = 'round'; const st = (p, col, w, m) => { g.strokeStyle = col; g.lineWidth = Math.max(w, m * mn); g.stroke(p) };
      if (z > .8) { g.fillStyle = K ? K.water : P ? '#a8ccd8' : '#1a3f4b'; g.fill(vec.water) }
      if (K) { const [e, a, b, t, p] = K.road; if (z > .5) st(vec.paths, p, 1.6, .9); if (z > .16) st(vec.tracks, t, 3.4, z > .4 ? 1.2 : .8); st(vec.runway, t, 24, 2); st(vec.roads, e, 11, 2.6); st(vec.main, e, 15, 3.8); st(vec.roads, b, 7, 1.1); st(vec.main, a, 10, 1.9) }
      else if (P) { if (z > .25) st(vec.paths, '#a98455', 1.6, 1); if (z > .1) st(vec.tracks, '#8f6a3e', 4, 1); st(vec.runway, '#8d897f', 26, 2); st(vec.roads, '#7d4a24', 11, 2); st(vec.main, '#7d4a24', 15, 3); st(vec.roads, '#f3c58a', 7.5, 1); st(vec.main, '#e58f4c', 11, 1.8) }
      else { if (z > .7) { st(vec.paths, '#a3946f', 1.8, 1); st(vec.tracks, '#9c8f74', 4, 1) } if (z > .7) st(vec.runway, '#74767566', 20, 1); st(vec.roads, z > .7 ? '#8f8c82' : '#d6cdb088', 7.5, 1); st(vec.main, z > .7 ? '#98958b' : '#eae0c0b0', 11, 1.5) }
      if (z > .11) for (let j = Math.floor(y0 / 800) - 1; j <= y1 / 800; j++) for (let i = Math.floor(x0 / 800) - 1; i <= x1 / 800; i++) { const h = vec.hp[i + ',' + j], s = z > .6 && vec.sp[i + ',' + j]; if (s) { g.fillStyle = K ? K.small : P ? '#6b5d50' : '#a59d88'; g.fill(s) } if (h) { if (!P && z > .5) { g.save(); g.translate(2.2, 2.6); g.fillStyle = '#0007'; g.fill(h); g.restore() } g.fillStyle = K ? K.house : P ? '#4a4038' : '#b4674a'; g.fill(h); if (z > .5) { g.strokeStyle = K ? K.edge : P ? '#2a231d' : '#6d3a29'; g.lineWidth = .5; g.stroke(h) } } }
  };
  return {
    async ready() { img.set('r', await pic('r')) }, free() { dead = true; img.clear(); B = null; buf.width = buf.height = 1 }, stale: () => fresh || rough, local() {},
    draw(c, o) {
      const g = scr, K = LOOKS[o.look], P = o.style === 2 && !K, q = cv.width / c.w, z = c.z, x0 = c.x - c.cx / z, y0 = c.y - c.cy / z, x1 = x0 + c.w / z, y1 = y0 + c.h / z, X = v => (v - c.x) * z + c.cx;
      const key = [o.look, o.style, q, c.w, c.h, o.areas && o.obj.map(b => b.own).join('') + o.colors].join(), r = B ? z / B.z : 0, zooming = z !== lz; lz = z;
      const fits = B && key === bkey && !fresh && Math.max(x0, 0) >= B.x0 && Math.min(x1, W) <= B.x1 && Math.max(y0, 0) >= B.y0 && Math.min(y1, W) <= B.y1;
      rough = fits && r !== 1 && zooming && r > .6 && r < 1.7;   // while zooming the last ground is stretched; it is drawn sharp once the view rests
      if (!fits || (r !== 1 && !rough)) {
        const mx = Math.round(c.w * .3 * q) / q, my = Math.round(c.h * .3 * q) / q, w = c.w + 2 * mx, h = c.h + 2 * my, b = { x: c.x, y: c.y, z, cx: c.cx + mx, cy: c.cy + my, w, h }, bw = Math.round(w * q), bh = Math.round(h * q);
        if (buf.width !== bw || buf.height !== bh) { buf.width = bw; buf.height = bh } fresh = false; ground(b, o, q); bkey = key; B = { z, w, h, x0: b.x - b.cx / z, y0: b.y - b.cy / z }; B.x1 = B.x0 + w / z; B.y1 = B.y0 + h / z;
      }
      const s = z / B.z, px = v => rough ? v * q : Math.round(v * q); g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = K ? K.sea : P ? '#a1c6d4' : '#0b222f'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(buf, px(X(B.x0)), px((B.y0 - c.y) * z + c.cy), buf.width * s, buf.height * s);
      if (o.grid) { g.setTransform(q, 0, 0, q, 0, 0); for (const [m, al] of z > .5 ? [[100, .1], [1000, .3]] : [[1000, .22]]) { g.strokeStyle = P ? `rgba(30,50,75,${al * 1.3})` : `rgba(225,242,238,${al})`; g.lineWidth = 1; g.beginPath(); for (let v = Math.max(0, Math.ceil(x0 / m) * m); v <= Math.min(W, x1); v += m) { const x = Math.round(X(v)) + .5; g.moveTo(x, 0); g.lineTo(x, c.h) } for (let v = Math.max(0, Math.ceil(y0 / m) * m); v <= Math.min(W, y1); v += m) { const y = Math.round((v - c.y) * z + c.cy) + .5; g.moveTo(0, y); g.lineTo(c.w, y) } g.stroke() } }
    },
  };
}
return { looks: Object.keys(LOOKS), W, E, load, hAt, gnd, camera, camera2, create, flat, rnd, clamp, lerp };
})();
