'use strict';
// Small WebGL2 renderer: procedural texture arrays, chunked static world, skinned actors, shadow map,
// volumetric fog, ambient occlusion, bloom and adaptive resolution. No libraries.
const TAU = Math.PI * 2;
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => {
  x = clamp((x - a) / (b - a));
  return x * x * (3 - 2 * x);
};
const hyp = Math.hypot;
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
const angDiff = (a, b) => {
  let d = (a - b) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
};

// mulberry32 random numbers (public domain)
function RNG(s) {
  return () => {
    s |= 0;
    s = s + 0x6D2B79F5 | 0;
    let t = Math.imul(s ^ s >>> 15, 1 | s);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
const h2 = (x, y) => {
  let n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
};

function vnoise(x, y) {
  const i = Math.floor(x),
    j = Math.floor(y),
    f = x - i,
    g = y - j,
    u = f * f * (3 - 2 * f),
    v = g * g * (3 - 2 * g);
  return lerp(lerp(h2(i, j), h2(i + 1, j), u), lerp(h2(i, j + 1), h2(i + 1, j + 1), u), v);
}
const fbm2 = (x, y, o = 4) => {
  let s = 0,
    a = .5;
  for (let k = 0; k < o; k++) {
    s += a * vnoise(x, y);
    x = x * 2.03 + 17;
    y = y * 2.03 + 9;
    a *= .5;
  }
  return s;
};

const M = {
  id: () => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]),
  mul(a, b, o = new Float32Array(16)) {
    for (let c = 0; c < 4; c++) {
      const x = b[c * 4],
        y = b[c * 4 + 1],
        z = b[c * 4 + 2],
        w = b[c * 4 + 3];
      for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * x + a[4 + r] * y + a[8 + r] * z + a[12 + r] * w;
    }
    return o;
  },
  persp(f, as, n, fr) {
    const t = 1 / Math.tan(f / 2),
      o = new Float32Array(16);
    o[0] = t / as;
    o[5] = t;
    o[10] = (fr + n) / (n - fr);
    o[11] = -1;
    o[14] = 2 * fr * n / (n - fr);
    return o;
  },
  ortho(s, n, f) {
    const o = new Float32Array(16);
    o[0] = 1 / s;
    o[5] = 1 / s;
    o[10] = -2 / (f - n);
    o[14] = -(f + n) / (f - n);
    o[15] = 1;
    return o;
  },
  view(e, f, u = [0, 1, 0]) { // look from e along direction f
    let l = hyp(...f),
      z = [-f[0] / l, -f[1] / l, -f[2] / l],
      x = [u[1] * z[2] - u[2] * z[1], u[2] * z[0] - u[0] * z[2], u[0] * z[1] - u[1] * z[0]];
    l = hyp(...x) || 1;
    x = x.map(v => v / l);
    const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]],
      d = (a) => -(a[0] * e[0] + a[1] * e[1] + a[2] * e[2]);
    return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, d(x), d(y), d(z), 1]);
  },
  // translate * rotY * rotX * rotZ * scale
  trs(x, y, z, ry = 0, rx = 0, rz = 0, s = 1, o = new Float32Array(16)) {
    const cy = Math.cos(ry),
      sy = Math.sin(ry),
      cx = Math.cos(rx),
      sx = Math.sin(rx),
      cz = Math.cos(rz),
      sz = Math.sin(rz);
    o[0] = (cy * cz + sy * sx * sz) * s;
    o[1] = cx * sz * s;
    o[2] = (-sy * cz + cy * sx * sz) * s;
    o[3] = 0;
    o[4] = (-cy * sz + sy * sx * cz) * s;
    o[5] = cx * cz * s;
    o[6] = (sy * sz + cy * sx * cz) * s;
    o[7] = 0;
    o[8] = sy * cx * s;
    o[9] = -sx * s;
    o[10] = cy * cx * s;
    o[11] = 0;
    o[12] = x;
    o[13] = y;
    o[14] = z;
    o[15] = 1;
    return o;
  },
  inv(m) {
    const o = new Float32Array(16),
      [a, b, c, d, e, f, g, h, i, j, k, l, n, p, q, r] = m;
    const A = a * f - b * e,
      B = a * g - c * e,
      C = a * h - d * e,
      D = b * g - c * f,
      F = b * h - d * f,
      G = c * h - d * g,
      H = i * p - j * n,
      I = i * q - k * n,
      J = i * r - l * n,
      K = j * q - k * p,
      L = j * r - l * p,
      N = k * r - l * q;
    const t = 1 / (A * N - B * L + C * K + D * J - F * I + G * H);
    o[0] = (f * N - g * L + h * K) * t;
    o[1] = (c * L - b * N - d * K) * t;
    o[2] = (p * G - q * F + r * D) * t;
    o[3] = (k * F - j * G - l * D) * t;
    o[4] = (g * J - e * N - h * I) * t;
    o[5] = (a * N - c * J + d * I) * t;
    o[6] = (q * C - n * G - r * B) * t;
    o[7] = (i * G - k * C + l * B) * t;
    o[8] = (e * L - f * J + h * H) * t;
    o[9] = (b * J - a * L - d * H) * t;
    o[10] = (n * F - p * C + r * A) * t;
    o[11] = (j * C - i * F - l * A) * t;
    o[12] = (f * I - e * K - g * H) * t;
    o[13] = (a * K - b * I + c * H) * t;
    o[14] = (p * B - n * D - q * A) * t;
    o[15] = (i * D - j * B + k * A) * t;
    return o;
  },
  pt(m, x, y, z) {
    return [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[
      10] * z + m[14]];
  }
};

// Material layers
const MAT = {
  STONE: 0,
  FLAG: 1,
  WOOD: 2,
  BARK: 3,
  DIRT: 4,
  GRASS: 5,
  IRON: 6,
  CLOTH: 7,
  SLATE: 8,
  PLASTER: 9,
  PINE: 10,
  BONE: 11,
  ROCK: 12,
  BLADES: 13,
  GLASS: 14,
  PLAIN: 15,
  WATER: 16,
  FLAT: 17,
  SKIN: 18
};

const STRIDE = 13; // floats: pos3 nrm3 uv2 mat ao emis bone/wind color(u8x4)
class Geo {
  constructor(n = 512) {
    this.f = new Float32Array(n * STRIDE);
    this.u = new Uint32Array(this.f.buffer);
    this.i = [];
    this.n = 0;
  }
  v(x, y, z, nx, ny, nz, u, v, mat, ao, em, bw, col) {
    let k = this.n * STRIDE;
    if (k + STRIDE > this.f.length) {
      const g = new Float32Array(this.f.length * 2);
      g.set(this.f);
      this.f = g;
      this.u = new Uint32Array(g.buffer);
    }
    const f = this.f;
    f[k] = x;
    f[k + 1] = y;
    f[k + 2] = z;
    f[k + 3] = nx;
    f[k + 4] = ny;
    f[k + 5] = nz;
    f[k + 6] = u;
    f[k + 7] = v;
    f[k + 8] = mat;
    f[k + 9] = ao;
    f[k + 10] = em;
    f[k + 11] = bw;
    this.u[k + 12] = col;
    return this.n++;
  }
  quad(a, b, c, d) {
    this.i.push(a, b, c, a, c, d);
  }
}
const rgb = (r, g, b) => (255 << 24 | clamp(b) * 255 << 16 | clamp(g) * 255 << 8 | clamp(r) * 255) >>> 0;
const WHITE = 0xffffffff;

const NOISE = `
float hs(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 p){float s=0.,a=.5;for(int k=0;k<4;k++){s+=a*vn(p);p=p*2.03+17.;a*=.5;}return s;}`;

const SKY = `
uniform vec3 uMoonD,uMoonC,uSkyA,uSkyB;uniform float uT,uStorm,uFlashL;
vec3 sky(vec3 d){
 float up=max(d.y,0.);vec3 c=mix(uSkyB,uSkyA,pow(up,.45));
 float m=max(dot(d,uMoonD),0.);
 vec2 q=d.xz/(d.y+.18);float cl=fb(q*1.3+uT*.012)*.65+fb(q*3.1-uT*.02)*.35;cl=smoothstep(.42-.25*uStorm,.85,cl)*smoothstep(0.,.18,d.y);
 float st=step(.9972,hs(floor(d.xy/(abs(d.z)+.35)*230.)))*smoothstep(.15,.5,d.y);
 c+=st*(1.-cl)*.55*(.6+.4*sin(uT*2.+d.x*400.))*(1.-uStorm);
 float disc=smoothstep(.99885,.99905,m);float cr=fb(d.xy*46.+3.);
 vec3 moon=vec3(1.,.93,.8)*(1.25+.9*cr)*1.5*disc*(1.-uStorm);
 c=mix(c+moon,uSkyB*1.35+uMoonC*(.10+.5*pow(m,12.))*(1.-.7*uStorm),cl*.88);
 c+=uMoonC*(pow(m,220.)*1.1+pow(m,18.)*.16)*(1.-cl*.5)*(1.-uStorm);
 c+=uFlashL*vec3(.5,.55,.8)*(.35+cl);
 return c;}`;

const TEXFS = `#version 300 es
precision highp float;precision highp int;in vec2 vU;out vec4 o;uniform int uL,uPass;
// H is adapted from "Hash without Sine" (https://www.shadertoy.com/view/4djSRW).
// MIT License, Copyright (c) 2014 David Hoskins
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
// documentation files (the "Software"), to deal in the Software without restriction, including without limitation
// the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and
// to permit persons to whom the Software is furnished to do so, subject to the following conditions:
// The above copyright notice and this permission notice shall be included in all copies or substantial portions of
// the Software.
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO
// THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
// AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF
// CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER
// DEALINGS IN THE SOFTWARE.
float H(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x*37.3);}
float N(vec2 p,float w){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);vec2 a=mod(i,w),b=mod(i+1.,w);return mix(mix(H(a),H(vec2(b.x,a.y)),f.x),mix(H(vec2(a.x,b.y)),H(b),f.x),f.y);}
float F(vec2 u,float w){float s=0.,a=.5;for(int k=0;k<6;k++){s+=a*N(u*w+float(k)*7.,w);w*=2.;a*=.5;}return s;}
vec3 V(vec2 u,float w){vec2 p=u*w,i=floor(p);float a=9.,b=9.,id=0.;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 g=i+vec2(x,y),m=mod(g,w);vec2 c=g+.15+.7*vec2(H(m),H(m+51.7));float d=distance(p,c);if(d<a){b=a;a=d;id=H(m+9.1);}else if(d<b)b=d;}return vec3(a,b,id);}
vec2 LF(vec2 u,float w){vec2 p=u*w,i=floor(p);vec2 r=vec2(0.);for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 g=i+vec2(x,y),m=mod(g,w);vec2 c=g+.1+.8*vec2(H(m+2.),H(m+31.7));float a=6.28*H(m+7.7),id=H(m+4.4);vec2 q=p-c;q=vec2(cos(a)*q.x-sin(a)*q.y,sin(a)*q.x+cos(a)*q.y);q.x+=q.y*q.y*.9;float e=1.-(abs(q.x)/(.17+.1*id)+q.y*q.y/(.13+.1*id));if(e>0.&&id>.25&&id>r.y)r=vec2(e,id);}return r;}
float blk(vec2 u,vec2 n,float off,float g,out float id){vec2 p=u*n;float r=floor(p.y);p.x+=off*mod(r,2.);vec2 c=floor(p),f=fract(p);id=H(vec2(mod(c.x,n.x),mod(c.y,n.y))+3.3);vec2 e=min(f,1.-f)/n;return smoothstep(0.,g,min(e.x,e.y));}
void mat(int L,vec2 u,out float h,out vec3 c,out float r,out float a){
 a=1.;r=.85;h=0.;c=vec3(.5);float id,n=F(u,6.),n2=F(u+.37,14.);
 if(L==0){vec2 w=u+.008*(vec2(F(u,9.),F(u+.5,9.))-.5);float b=blk(w,vec2(3,6),.5,.018,id);h=b*(.62+.16*id)+n*.28+n2*.18-.25*smoothstep(.62,.8,n)*b;
  c=mix(vec3(.20,.19,.18),mix(vec3(.40,.39,.38),vec3(.50,.46,.40),id),b)*(.55+.75*n);c=mix(c,vec3(.17,.21,.12),smoothstep(.52,.72,F(u+.2,4.))*.55);r=.82-.12*b*n2;}
 else if(L==1){float b=blk(u+.006*n2,vec2(3,3),.5,.012,id);h=b*(.7+.12*id)+n*.18+n2*.1;c=mix(vec3(.09,.085,.08),mix(vec3(.31,.30,.31),vec3(.40,.37,.33),id),b)*(.5+.8*n);r=mix(.9,.46+.3*n2,b);}
 else if(L==2){vec2 p=u*vec2(5,1);float k=floor(p.x);id=H(vec2(k,1.));float f=fract(p.x);float e=smoothstep(0.,.05,min(f,1.-f));float g=N(vec2(u.x*70.+id*5.,u.y*5.+N(u*vec2(10,6)+id,10.)*1.5),70.);float gg=F(vec2(u.x,u.y)+id*.31,10.);
  h=e*(.65+.12*id)+g*.18;c=mix(vec3(.06,.04,.03),mix(vec3(.27,.18,.11),vec3(.35,.26,.17),id)*(.45+.55*g+.35*gg),e);r=.75-.1*g;}
 else if(L==3){float g=F(vec2(u.x*1.,u.y*.25),16.);vec3 v=V(vec2(u.x,u.y*.5),8.);float s=abs(fract(u.x*9.+N(u*vec2(6,5),6.)*2.4)-.5)*2.;h=.75*pow(s,.65)*(.5+.6*g)+n2*.25;c=mix(vec3(.07,.055,.045),vec3(.31,.26,.21),h)*(.7+.5*n);c=mix(c,vec3(.17,.22,.11),smoothstep(.55,.75,n)*.45);r=.93;}
 else if(L==4){vec2 v=LF(u,14.),vb=LF(u+.41,22.);if(v.x<=0.)v=vb*vec2(1.,.8);vec3 v2=V(u+.33,9.);float lf=smoothstep(0.,.25,v.x);h=n*.55+n2*.25+lf*(.1+.12*v.y)+.35*smoothstep(.2,.1,v2.x)*step(.75,v2.z);
  c=mix(vec3(.105,.08,.058),vec3(.21,.165,.12),n);c=mix(c,mix(vec3(.20,.095,.04),vec3(.17,.13,.065),fract(v.y*7.))*(.35+n2*1.1),lf*.8);c=mix(c,vec3(.30,.29,.27),smoothstep(.2,.1,v2.x)*step(.75,v2.z));r=.82+.1*n2;}
 else if(L==5){float g=N(u*vec2(90,60)+n*6.,30.);h=n*.5+g*.35+n2*.2;c=mix(vec3(.055,.075,.035),vec3(.17,.20,.085),n2*.6+g*.5)*(.6+.7*n);c=mix(c,vec3(.17,.13,.09),smoothstep(.56,.7,n)*.6);r=.95;}
 else if(L==6){h=.5+n*.12+n2*.16;c=mix(vec3(.33,.34,.37),vec3(.23,.15,.10),smoothstep(.48,.66,n));r=mix(.32+.2*n2,.8,smoothstep(.5,.66,n));}
 else if(L==7){float w=.5+.25*sin(u.x*TAU64)+.25*sin(u.y*TAU64);h=w*.10+n*.8;c=vec3(.62)*(.4+.9*n)*(.93+.1*w);r=.96;}
 else if(L==8){float b=blk(u,vec2(8,8),.5,.02,id);float f=fract(u.y*8.);h=b*.4+(1.-f)*.5+n2*.12+id*.08;c=mix(vec3(.15,.17,.20),vec3(.23,.21,.22),id)*(.5+.8*n)*mix(.5,1.,b);c=mix(c,vec3(.15,.19,.10),smoothstep(.55,.7,n)*.5);r=.62+.2*n2;}
 else if(L==9){float ck=smoothstep(.02,.0,abs(F(u+.13,5.)-.5));h=.6+n*.25+n2*.12-ck*.3;c=mix(vec3(.42,.38,.31),vec3(.56,.51,.42),n)*(.65+.5*n2);c*=1.-ck*.5;c=mix(c,vec3(.24,.20,.15),smoothstep(.6,.75,F(u+.7,4.)));r=.93;}
 else if(L==10){vec2 p=vec2(u.x*2.-1.,u.y);float w=.95*pow(1.-p.y,.6)*smoothstep(-.02,.12,p.y)*(.82+.18*sin(p.y*38.));float q=abs(p.x);float nd=abs(fract((p.y*13.+q*4.5)+N(u*8.,8.)*.35)-.5)*2.;float stem=smoothstep(.035,.015,q);
  float tw=step(q,w)*step(.42,nd+.3*(1.-q/max(w,.01)));a=max(tw,stem*step(p.y,.97));h=.5+.4*nd;c=mix(vec3(.05,.085,.055),vec3(.13,.175,.09),nd*.7+n2*.4);c=mix(c,vec3(.13,.09,.06),stem);r=.9;}
 else if(L==11){h=.5+n*.3+n2*.2;c=mix(vec3(.46,.41,.34),vec3(.66,.60,.51),n)*(.7+.4*n2);r=.7;}
 else if(L==12){vec3 v=V(u,5.);h=F(u,4.)*.8+.25*(v.y-v.x);c=mix(vec3(.15,.15,.16),vec3(.37,.36,.35),h);c=mix(c,vec3(.15,.20,.09),smoothstep(.5,.68,F(u+.6,5.))*.65);r=.88;}
 else if(L==13){a=0.;h=.5;c=vec3(.1);for(int k=0;k<24;k++){float fk=float(k);float x0=(fk+.5)/24.+.03*(H(vec2(fk,2.))-.5);float tall=.5+.48*H(vec2(fk,5.));float bend=(H(vec2(fk,8.))-.5)*.5;float y=u.y/tall;if(y<1.){float x=x0+bend*y*y;float wd=.0135*(1.-y*.9);if(abs(u.x-x)<wd){a=1.;c=mix(vec3(.05,.065,.028),mix(vec3(.21,.23,.10),vec3(.31,.26,.13),H(vec2(fk,11.))),y);h=.4+.4*y;}}}r=.9;}
 else if(L==14){vec3 v=V(u,7.);float ld=smoothstep(.03,.09,v.y-v.x);vec2 q=fract(u*4.);h=ld*.5+.2*n2;c=mix(vec3(.62,.10,.10),vec3(.75,.48,.12),step(.35,v.z));c=mix(c,vec3(.12,.23,.60),step(.6,v.z));c=mix(c,vec3(.42,.12,.45),step(.82,v.z));c=mix(vec3(.01),c,ld);r=.25;}
 else {h=.5+.25*n+.2*n2;c=vec3(.62+.4*(n-.4));r=.75;}
}
void main(){float h,r,a;vec3 c;mat(uL,vU,h,c,r,a);
 if(uPass==0){o=vec4(sqrt(clamp(c,0.,1.)),r);}
 else{float e=1./512.,hx,hy,rr,aa;vec3 cc;mat(uL,fract(vU+vec2(e,0)),hx,cc,rr,aa);mat(uL,fract(vU+vec2(0,e)),hy,cc,rr,aa);vec3 n=normalize(vec3((h-hx)*7.,(h-hy)*7.,1.));o=vec4(n.xy*.5+.5,clamp(h,0.,1.),a);}
}`.replace(/TAU64/g, '201.0619');

const VS = `#version 300 es
precision highp float;precision highp int;
layout(location=0) in vec3 aP;layout(location=1) in vec3 aN;layout(location=2) in vec2 aU;layout(location=3) in vec4 aX;layout(location=4) in vec4 aC;
uniform mat4 uVP,uM;uniform float uT,uWind;
#ifdef SKIN
uniform mat4 uB[20];
#endif
out vec3 vW,vN,vO;out vec2 vU;out vec3 vX;out vec4 vC;flat out float vMt;
void main(){
 vec4 p=vec4(aP,1.);vec3 n=aN;
#ifdef SKIN
 int q=int(aX.w+.5);int b0=q&31,b1=(q>>5)&31;float w=float(q>>10)/15.;mat4 B=uB[b0]*(1.-w)+uB[b1]*w;p=B*p;n=mat3(B)*n;
#endif
 vec4 w4=uM*p;vN=mat3(uM)*n;
#ifndef SKIN
 if(aX.w>0.){float s=sin(uT*1.3+w4.x*.35+w4.z*.27)+.5*sin(uT*2.9+w4.x*.9);w4.x+=s*aX.w*uWind;w4.z+=s*.6*aX.w*uWind;}
#endif
 vW=w4.xyz;vO=aP;vU=aU;vMt=aX.x;vX=aX.xyz;vC=aC;gl_Position=uVP*w4;}`;

const FS = `#version 300 es
precision highp float;precision highp int;precision highp sampler2DArray;precision highp sampler2DShadow;
in vec3 vW,vN,vO;in vec2 vU;in vec3 vX;in vec4 vC;flat in float vMt;out vec4 o;
uniform sampler2DArray tA,tN;uniform sampler2DShadow tS;
uniform vec3 uEye,uAmbA,uAmbB,uKeyP,uKeyC,uFlash,uDisC;uniform float uKeyR,uDis,uWet;uniform mat4 uSM;uniform float uSOn;uniform int uLN;
uniform vec4 uLP[11],uLC[11],uLB[11];
${NOISE}${SKY}
float shadow(vec3 w,vec3 N){vec4 s=uSM*vec4(w+N*.05,1.);vec3 q=s.xyz/s.w*.5+.5;if(s.w<=0.||q.x<.01||q.y<.01||q.x>.99||q.y>.99||q.z>1.)return 1.;
 float t=0.,e=SHTX;q.z-=uSOn>1.5?.0006:.0011;float a=hs(gl_FragCoord.xy)*6.28;vec2 r=vec2(cos(a),sin(a))*e*1.6;
 t+=texture(tS,vec3(q.xy+r,q.z));t+=texture(tS,vec3(q.xy-r,q.z));t+=texture(tS,vec3(q.xy+vec2(-r.y,r.x),q.z));t+=texture(tS,vec3(q.xy+vec2(r.y,-r.x),q.z));return t*.25;}
float gSk=0.;
vec3 brdf(vec3 L,vec3 V,vec3 N,vec3 al,float r,float me){float nl=max(dot(N,L),0.);vec3 ss=gSk*al*vec3(.34,.13,.08)*max(0.,(dot(N,L)+.5)/1.5)*(1.-nl);if(nl<=0.)return ss;vec3 h=normalize(L+V);float nh=max(dot(N,h),0.);float a=r*r;float d=nh*nh*(a*a-1.)+1.;float D=a*a/(3.14*d*d);float f=pow(1.-max(dot(h,V),0.),5.);vec3 F0=mix(vec3(.04),al,me);
 return ss+nl*(al*(1.-me)+(F0+(1.-F0)*f)*min(D,12.)*.25/(.35+r*.8));}
void main(){
 int m=int(vMt+.5);vec3 V=normalize(uEye-vW);vec3 N=normalize(vN);if(!gl_FrontFacing)N=-N;vec3 G=N;
 vec3 al;float r,me=0.,cav=1.;
 if(m==16){vec2 q=vW.xz;float e=.05;
  #define WV(p) (fb((p)*.55+uT*.07)+.45*fb((p)*1.7-uT*.11)+.18*fb((p)*4.5+uT*.2))
  float h=WV(q),hx=WV(q+vec2(e,0)),hz=WV(q+vec2(0,e));N=normalize(vec3((h-hx)*1.5,1.,(h-hz)*1.5));
  float f=.03+.97*pow(1.-max(dot(N,V),0.),5.);vec3 R=reflect(-V,N);R.y=abs(R.y);vec3 c=mix(vec3(.004,.009,.011),sky(normalize(R))*.9,f);
  float s=uSOn>.5&&uSOn<1.5?shadow(vW,vec3(0,1,0)):1.;c+=uMoonC*pow(max(dot(R,uMoonD),0.),180.)*7.*s;
  for(int i=0;i<uLN;i++){vec3 d=uLP[i].xyz-vW;float D=length(d);float a=1.-smoothstep(uLP[i].w*1.2,uLP[i].w*2.6,D);c+=uLC[i].rgb*a*pow(max(dot(R,d/D),0.),70.)*.55;}
  vec3 kd=uKeyP-vW;float kl=length(kd);c+=uKeyC*pow(max(dot(R,kd/kl),0.),40.)*.12*(1.-smoothstep(4.,9.,kl));
  o=vec4(c,1.);return;}
 if(m>=17){al=vC.rgb;r=.7;if(m==18){r=.52;gSk=1.;}}
 else{vec4 A=texture(tA,vec3(vU,float(m)));vec4 T=texture(tN,vec3(vU,float(m)));
 #ifdef CUT
  if(T.a<.45)discard;
 #endif
  al=A.rgb*A.rgb;r=A.a;cav=.55+.6*T.z;
  vec3 dp=dFdx(vW),dq=dFdy(vW);vec2 du=dFdx(vU),dv=dFdy(vU);vec3 x=cross(dq,G),y=cross(G,dp);vec3 tg=x*du.x+y*dv.x,bt=x*du.y+y*dv.y;float im=inversesqrt(max(max(dot(tg,tg),dot(bt,bt)),1e-12));
  vec3 n=vec3(T.xy*2.-1.,0.);n.z=sqrt(max(.05,1.-dot(n.xy,n.xy)));N=normalize(mat3(tg*im,bt*im,G)*n);al*=vC.rgb*1.15;if(m==6)me=.75;
  if(m==4||m==5||m==1||m==12||m==0){r=mix(r,.22,uWet*clamp(G.y*.7+.35,0.,1.)*(.6+.4*T.z));al*=1.-.35*uWet;}
 }
 #ifdef SKIN
 if(uDis>0.){float n=fb(vO.xy*9.+vO.z*7.)*.75+vn(vO.xz*30.+vO.y*22.)*.25;float t=uDis*1.15-.08;if(n<t)discard;float e=smoothstep(t+.09,t,n);al=mix(al,vec3(0),e);o.rgb=vec3(0);cav*=1.-e*.5;}
 #endif
 float ao=vX.y*cav;vec3 c=mix(uAmbB,uAmbA,N.y*.5+.5)*al*ao;
 if(uSOn>.5&&uSOn<1.5){float nl=dot(N,uMoonD);if(nl>0.)c+=uMoonC*brdf(uMoonD,V,N,al,r,me)*shadow(vW,G)*min(1.,cav*1.1);
 #ifdef CUT
  c+=uMoonC*al*.28*max(0.,-nl+.2)*shadow(vW,G);
 #endif
 }
 c+=uFlashL*al*vec3(.55,.62,.9)*(.35+max(0.,N.y))*ao;
 {vec3 d=uKeyP-vW;float D=length(d);if(D<uKeyR){float a=1.-pow(D/uKeyR,4.);float s=uSOn>1.5?shadow(vW,G):1.;c+=uKeyC*brdf(d/D,V,N,al,r,me)*a*a/(D*D+.8)*mix(.12,1.,s);}}
 for(int i=0;i<uLN;i++){vec3 d=uLP[i].xyz-vW;float D=length(d),R=uLP[i].w;if(D<R){vec4 b=uLB[i];vec2 e=min(vW.xz-b.xy,b.zw-vW.xz);float bd=smoothstep(-.9,.1,min(e.x,e.y));float a=1.-pow(D/R,4.);c+=uLC[i].rgb*brdf(d/D,V,N,al,r,me)*bd*a*a/(D*D+uLC[i].w)*min(1.,.35+ao);}}
 if(vX.z>0.)c+=vC.rgb*vC.rgb*(m==14?al*3.:vec3(1))*vX.z;
 #ifdef SKIN
 c+=uFlash*(.35+pow(1.-max(dot(G,V),0.),2.));
 if(uDis>0.){float n=fb(vO.xy*9.+vO.z*7.)*.75+vn(vO.xz*30.+vO.y*22.)*.25;float t=uDis*1.15-.08;c+=uDisC*smoothstep(t+.10,t,n)*3.5;}
 #endif
 o=vec4(c,1.);}`;

const SHFS = `#version 300 es
precision mediump float;precision highp sampler2DArray;in vec2 vU;flat in float vMt;uniform sampler2DArray tN;
void main(){
#ifdef CUT
 if(texture(tN,vec3(vU,vMt)).a<.45)discard;
#endif
}`;
const QVS = `#version 300 es
out vec2 vU;void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);vU=p;gl_Position=vec4(p*2.-1.,1.,1.);}`;
const SKYFS = `#version 300 es
precision highp float;in vec2 vU;out vec4 o;uniform mat4 uIVP;uniform vec3 uEye;${NOISE}${SKY}
void main(){vec4 a=uIVP*vec4(vU*2.-1.,1.,1.);vec3 d=normalize(a.xyz/a.w-uEye);
 float mt=.02+.05*fb(vec2(atan(d.x,d.z)*5.,1.))+.02*vn(vec2(atan(d.x,d.z)*70.,3.));vec3 c=sky(normalize(vec3(d.x,max(d.y,.0),d.z)));
 c=mix(uSkyB*.35,c,smoothstep(mt-.006,mt+.006,d.y));o=vec4(c,1.);}`;

const VOLFS = `#version 300 es
precision highp float;precision highp sampler2DShadow;in vec2 vU;out vec4 o;uniform sampler2D tD;uniform sampler2DShadow tS;uniform mat4 uIVP,uSM;uniform vec3 uEye,uFogC;uniform vec4 uFog;uniform float uSOn,uShaft;uniform int uLN;uniform vec4 uLP[10],uLC[10];uniform float uFr;
${NOISE}
uniform vec3 uMoonD,uMoonC,uKeyC,uKeyP;uniform float uT,uFlashL;
void main(){float z=texture(tD,vU).r;vec4 a=uIVP*vec4(vU*2.-1.,z*2.-1.,1.);vec3 p=a.xyz/a.w-uEye;float L=length(p);vec3 d=p/L;if(z>=1.)L=400.;
 float k=uFog.z,dy=d.y;float A=uFog.x*exp(-k*max(uEye.y-uFog.y,-3.));float e=k*dy;float od=A*(abs(e)>1e-4?(1.-exp(-clamp(e*L,-6.,40.)))/e:L);float T=exp(-max(od,0.));
 float md=max(dot(d,uMoonD),0.);vec3 fc=uFogC+uMoonC*(.05*pow(md,3.)+.16*pow(md,24.));fc+=uFlashL*vec3(.12,.14,.2);vec3 c=fc*(1.-T);
 float ml=min(L,38.);float st=ml/float(STEPS);ivec2 jc=ivec2(gl_FragCoord.xy)&3;int jb=((jc.x^jc.y)&1)*8+(jc.y&1)*4+(((jc.x^jc.y)>>1)&1)*2+((jc.y>>1)&1);float j=(float(jb)+.5)/16.;
 float ph=uSOn>1.5?0.:(.22+.9*pow(md,6.));vec3 s=vec3(0);
 for(int i=0;i<STEPS;i++){float t=(float(i)+j)*st;vec3 w=uEye+d*t;float den=exp(-k*max(w.y-uFog.y,-2.));den*=1.+uFog.w*(fb(w.xz*.22+vec2(uT*.10,uT*.05)+w.y*.3)-.47)*2.6;den=max(den,0.);
  vec4 q=uSM*vec4(w,1.);vec3 r=q.xyz/q.w*.5+.5;float sh=1.;if(q.w>0.&&r.x>0.&&r.y>0.&&r.x<1.&&r.y<1.&&r.z<1.)sh=texture(tS,vec3(r.xy,r.z-.001));
  if(uSOn>1.5){vec3 kd=uKeyP-w;s+=uKeyC*sh*den*.05/(dot(kd,kd)+1.2);}else s+=uMoonC*sh*ph*den;s+=uFogC*(den-1.)*.35*step(L,300.);}
 c+=s*st*uFog.x*uShaft;
 for(int i=0;i<uLN;i++){vec3 q=uLP[i].xyz-uEye;float b=dot(q,d);float cc=sqrt(max(dot(q,q)-b*b,.012));float g=(atan((min(L,60.)-b)/cc)+atan(b/cc))/cc;float R=uLP[i].w;c+=uLC[i].rgb*g*.0068*smoothstep(R*1.1,0.,cc)*(.5+uFog.x*14.);}
 o=vec4(max(c,0.),T);}`;

const AOFS = `#version 300 es
precision highp float;in vec2 vU;out vec4 o;uniform sampler2D tD;uniform mat4 uIP;uniform vec2 uPx;uniform float uPS;
vec3 P(vec2 u){float z=texture(tD,u).r;vec4 a=uIP*vec4(u*2.-1.,z*2.-1.,1.);return a.xyz/a.w;}
void main(){vec3 p=P(vU);if(-p.z>45.){o=vec4(1);return;}
 vec3 r=P(vU+vec2(uPx.x,0))-p,l=p-P(vU-vec2(uPx.x,0)),t=P(vU+vec2(0,uPx.y))-p,b=p-P(vU-vec2(0,uPx.y));vec3 dx=abs(r.z)<abs(l.z)?r:l,dy=abs(t.z)<abs(b.z)?t:b;vec3 n=normalize(cross(dx,dy));
 vec2 fc=mod(floor(gl_FragCoord.xy),4.);float a=(fc.x*4.+fc.y)*.3927*1.7+fc.x;float oc=0.;float R=.75;float sr=clamp(uPS*R/-p.z,uPx.y*3.,.22);
 for(int i=0;i<9;i++){float f=(float(i)+.6)/9.;a+=2.4;vec2 q=vU+vec2(cos(a)*uPx.x/uPx.y,sin(a))*sr*f;vec3 v=P(q)-p;float d2=dot(v,v);oc+=max(0.,dot(v,n)/sqrt(d2+1e-5)-.12)*smoothstep(R*R*1.8,0.,d2);}
 o=vec4(clamp(1.-oc/9.*2.7,0.,1.));}`;

const BRFS =
  `#version 300 es
precision highp float;in vec2 vU;out vec4 o;uniform sampler2D tC,tV;void main(){vec4 v=texture(tV,vU);vec3 c=min(texture(tC,vU).rgb,vec3(30.))*v.a+v.rgb;float l=max(c.r,max(c.g,c.b));o=vec4(c*smoothstep(.45,1.5,l),1.);}`;
const DNFS =
  `#version 300 es
precision highp float;in vec2 vU;out vec4 o;uniform sampler2D tC;uniform vec2 uPx;void main(){vec3 c=texture(tC,vU).rgb*4.;for(int i=0;i<4;i++){vec2 d=vec2((i&1)*2-1,(i&2)-1)*uPx;c+=texture(tC,vU+d).rgb;}o=vec4(c/8.,1.);}`;
const UPFS =
  `#version 300 es
precision highp float;in vec2 vU;out vec4 o;uniform sampler2D tC;uniform vec2 uPx;uniform float uA;void main(){vec3 c=vec3(0);c+=texture(tC,vU+vec2(-1,-1)*uPx).rgb+texture(tC,vU+vec2(1,-1)*uPx).rgb+texture(tC,vU+vec2(-1,1)*uPx).rgb+texture(tC,vU+vec2(1,1)*uPx).rgb;c+=2.*(texture(tC,vU+vec2(-1.4,0)*uPx).rgb+texture(tC,vU+vec2(1.4,0)*uPx).rgb+texture(tC,vU+vec2(0,1.4)*uPx).rgb+texture(tC,vU+vec2(0,-1.4)*uPx).rgb);o=vec4(c/12.*uA,1.);}`;
const COMPFS =
  `#version 300 es
precision highp float;in vec2 vU;out vec4 o;uniform sampler2D tC,tV,tB,tO;uniform vec2 uHP;uniform float uAO,uSat,uExp;uniform vec3 uTint;
// ACES filmic curve fit by Krzysztof Narkowicz (CC0)
vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
void main(){vec3 c=texture(tC,vU).rgb;vec2 hc=floor(vU/uHP+.5)*uHP;vec4 v=.25*(texture(tV,hc+uHP)+texture(tV,hc-uHP)+texture(tV,hc+uHP*vec2(1,-1))+texture(tV,hc+uHP*vec2(-1,1)));
 if(uAO>.5){float a=.25*(texture(tO,hc+uHP).r+texture(tO,hc-uHP).r+texture(tO,hc+uHP*vec2(1,-1)).r+texture(tO,hc+uHP*vec2(-1,1)).r);float l=max(c.r,max(c.g,c.b));c*=mix(a*a*.75+.25*a,1.,smoothstep(.6,2.5,l));}
 c=c*v.a+v.rgb+texture(tB,vU).rgb*.85;c*=uExp*uTint;c=aces(c);float l=dot(c,vec3(.3,.59,.11));c=mix(vec3(l),c,uSat);c=pow(c,vec3(1./2.2));o=vec4(c,dot(c,vec3(.3,.59,.11)));}`;
const FXFS = `#version 300 es
precision highp float;in vec2 vU;out vec4 o;uniform sampler2D tC;uniform vec2 uPx;uniform float uT,uHurt,uFade,uVig;uniform vec3 uFadeC;
float hs(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
void main(){vec2 u=vU;vec4 m=texture(tC,u);float a=texture(tC,u+vec2(-1,-1)*uPx).a,b=texture(tC,u+vec2(1,-1)*uPx).a,c=texture(tC,u+vec2(-1,1)*uPx).a,d=texture(tC,u+vec2(1,1)*uPx).a;
 float mn=min(m.a,min(min(a,b),min(c,d))),mx=max(m.a,max(max(a,b),max(c,d)));vec3 col=m.rgb;
 if(mx-mn>max(.03,mx*.1)){vec2 D=vec2(-((a+b)-(c+d)),((a+c)-(b+d)));float rd=max((a+b+c+d)*.03,.0078);float k=1./(min(abs(D.x),abs(D.y))+rd);D=clamp(D*k,-8.,8.)*uPx;
  vec3 A=.5*(texture(tC,u+D*(1./3.-.5)).rgb+texture(tC,u+D*(2./3.-.5)).rgb);vec3 B=A*.5+.25*(texture(tC,u-D*.5).rgb+texture(tC,u+D*.5).rgb);float l=dot(B,vec3(.3,.59,.11));col=(l<mn||l>mx)?A:B;}
 vec2 q=vU-.5;float r=dot(q,q);col*=1.-smoothstep(.1,.62,r)*uVig;col=mix(col,vec3(.32,.015,.01)*(.4+col),clamp(uHurt*smoothstep(.06,.42,r),0.,.85));
 float g=hs(vU*vec2(913.,571.)+fract(uT)*7.)-.5;col+=g*.035*(1.-.5*m.a);col=mix(col,uFadeC,uFade);o=vec4(col,1.);}`;

const PVS =
`#version 300 es
precision highp float;layout(location=0) in vec4 aP;layout(location=1) in vec4 aC;layout(location=2) in vec4 aT;uniform mat4 uVP;uniform vec3 uR,uU;out vec2 vU;out vec4 vC;flat out vec4 vT;
void main(){vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;vU=q;vC=aC;vT=aT;float c=cos(aT.y),s=sin(aT.y);vec2 r=vec2(c*q.x-s*q.y,s*q.x+c*q.y)*aP.w;vec3 w=aP.xyz;
 if(aT.x>.5&&aT.x<1.5){vec3 R=normalize(vec3(uR.x,0,uR.z));w+=R*q.x*aP.w*.62+vec3(0,1,0)*(q.y+.72)*aP.w;}
 else if(aT.x>2.5&&aT.x<3.5)w+=uR*q.x*.006+vec3(.06,1,.02)*q.y*aP.w;else w+=uR*r.x+uU*r.y;gl_Position=uVP*vec4(w,1.);}`;
const PFS = `#version 300 es
precision highp float;in vec2 vU;in vec4 vC;flat in vec4 vT;out vec4 o;uniform float uT;${NOISE}
void main(){float r=length(vU);int t=int(vT.x+.5);float a=0.;vec3 c=vC.rgb;float add=vT.w;
 if(t==0){a=pow(max(0.,1.-r),2.);}
 else if(t==1){vec2 u=vU;float y=u.y*.5+.5;float n=fb(vec2(u.x*1.7+vT.z*7.,y*1.8-uT*2.1+vT.z*13.));float n2=vn(vec2(vT.z*31.+uT*3.,y*2.));u.x+=(n-.47)*1.15*y+(n2-.5)*.35*y;float w=.62*pow(max(0.,1.-y),.62)*smoothstep(-.02,.2,y);float f=smoothstep(w,w*.25,abs(u.x))*smoothstep(1.,.65,y+.35*(n-.5));a=f;c=mix(vC.rgb,vec3(1.,.86,.55)*max(vC.r,max(vC.g,vC.b)),pow(f,2.2)*(1.-y)*.9);c*=1.7;}
 else if(t==2){float n=fb(vU*1.6+vT.z*9.+uT*.12);a=smoothstep(1.,.1,r)*smoothstep(.25,.75,n);}
 else if(t==3){a=.35*(1.-abs(vU.x))*(1.-abs(vU.y));}
 else if(t==4){float f=abs(sin(uT*11.+vT.z*9.));vec2 u=vec2(abs(vU.x)/(.25+.75*f),vU.y);float w=smoothstep(.62,.5,length((u-vec2(.42,.12))*vec2(1.25,1.)));float w2=smoothstep(.42,.32,length((u-vec2(.3,-.38))*vec2(1.2,1.)));float b=smoothstep(.13,.08,length(vec2(vU.x,vU.y*.32)));a=max(max(w,w2)*.85,b)+.35*pow(max(0.,1.-r),2.);}
 else if(t==5){a=step(r,.6+.25*sin(atan(vU.y,vU.x)*3.+vT.z*9.));}
 else {a=smoothstep(1.,.85,r)*smoothstep(.62,.8,r);}
 a*=vC.a;if(a<.003)discard;o=vec4(c*a,a*(1.-add));}`;

class Renderer {
  constructor(cv) {
    this.cv = cv;
    const gl = this.gl = cv.getContext('webgl2', {
      antialias: false,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false
    });
    if (!gl) throw new Error('WebGL2 is not available in this browser.');
    const hf = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');
    this.fmt = hf ? [gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT] : [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE];
    this.an = gl.getExtension('EXT_texture_filter_anisotropic');
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    this.scale = 1;
    this.q = 2;
    this.fr = 0;
    this.stats = {
      tris: 0,
      draws: 0
    };
    this.eVAO = gl.createVertexArray();
    this.pBuf = gl.createBuffer();
    this.pMax = 1400;
    this.pData = new Float32Array(this.pMax * 12);
    this.pN = 0;
    this.pVAO = gl.createVertexArray();
    gl.bindVertexArray(this.pVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.pBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.pData.byteLength, gl.DYNAMIC_DRAW);
    for (let i = 0; i < 3; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 48, i * 16);
      gl.vertexAttribDivisor(i, 1);
    }
    gl.bindVertexArray(null);
    this.makeTextures();
    this.lp = new Float32Array(44);
    this.lc = new Float32Array(44);
    this.lb = new Float32Array(44);
  }
  prog(vs, fs, def = {}) {
    const gl = this.gl,
      D = Object.entries(def).map(([k, v]) => `#define ${k} ${v}\n`).join(''),
      p = gl.createProgram();
    const put = (t, s) => {
      const h = gl.createShader(t);
      s = s.replace(/(#version 300 es\n)/, '$1' + D);
      gl.shaderSource(h, s);
      gl.compileShader(h);
      if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h) + '\n' + JSON
        .stringify(def));
      gl.attachShader(p, h);
    };
    put(gl.VERTEX_SHADER, vs);
    put(gl.FRAGMENT_SHADER, fs);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {},
      n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const a = gl.getActiveUniform(p, i),
        k = a.name.replace('[0]', '');
      u[k] = gl.getUniformLocation(p, a.name);
    }
    return {
      p,
      u
    };
  }
  makeTextures() {
    const gl = this.gl,
      S = 512,
      n = 16,
      p = this.prog(QVS, TEXFS);
    this.texA = gl.createTexture();
    this.texN = gl.createTexture();
    const fb = gl.createFramebuffer();
    gl.useProgram(p.p);
    gl.bindVertexArray(this.eVAO);
    gl.disable(gl.DEPTH_TEST);
    [this.texA, this.texN].forEach((t, k) => {
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
      gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 10, gl.RGBA8, S, S, n);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.viewport(0, 0, S, S);
      gl.uniform1i(p.u.uPass, k);
      for (let i = 0; i < n; i++) {
        gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, t, 0, i);
        gl.uniform1i(p.u.uL, i);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      if (this.an) gl.texParameterf(gl.TEXTURE_2D_ARRAY, this.an.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    });
    gl.deleteFramebuffer(fb);
    gl.enable(gl.DEPTH_TEST);
  }
  setQuality(q) { // 0 low, 1 medium, 2 high
    const gl = this.gl;
    this.q = q;
    const sh = [1024, 1536, 2048][q],
      st = [8, 11, 16][q],
      d = {
        SHTX: (1 / sh).toFixed(6)
      };
    this.P = {
      st: this.prog(VS, FS, d),
      ct: this.prog(VS, FS, {
        ...d,
        CUT: 1
      }),
      sk: this.prog(VS, FS, {
        ...d,
        SKIN: 1
      }),
      sst: this.prog(VS, SHFS),
      sct: this.prog(VS, SHFS, {
        CUT: 1
      }),
      ssk: this.prog(VS, SHFS, {
        SKIN: 1
      }),
      sky: this.prog(QVS, SKYFS),
      vol: this.prog(QVS, VOLFS, {
        STEPS: st
      }),
      ao: this.prog(QVS, AOFS),
      br: this.prog(QVS, BRFS),
      dn: this.prog(QVS, DNFS),
      up: this.prog(QVS, UPFS),
      co: this.prog(QVS, COMPFS),
      fx: this.prog(QVS, FXFS),
      pt: this.prog(PVS, PFS)
    };
    if (this.shT) {
      gl.deleteTexture(this.shT);
      gl.deleteFramebuffer(this.shF);
    }
    this.shS = sh;
    this.shT = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.shT);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, sh, sh);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    this.shF = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shF);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shT, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    this.W = 0;
    this.resize(true);
  }
  rt(w, h, f, depth) {
    const gl = this.gl,
      t = gl.createTexture(),
      fb = gl.createFramebuffer();
    w = Math.max(1, w | 0);
    h = Math.max(1, h | 0);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, f[0], w, h, 0, f[1], f[2], null);
    const ps = () => {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    };
    ps();
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    let d = null;
    if (depth) {
      d = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, d);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, w, h);
      ps();
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, d, 0);
    }
    return {
      t,
      fb,
      d,
      w,
      h
    };
  }
  resize(force) {
    const gl = this.gl,
      cap = [1100, 1500, 1920][this.q],
      dpr = Math.min(window.devicePixelRatio || 1, 2),
      cw = this.cv.clientWidth || innerWidth,
      ch = this.cv.clientHeight || innerHeight,
      k = Math.min(dpr, cap / Math.max(cw, ch));
    const W = Math.round(cw * k),
      H = Math.round(ch * k);
    if (!force && W === this.W && H === this.H && this.scale === this.lastS) return;
    this.W = W;
    this.H = H;
    this.lastS = this.scale;
    this.cv.width = W;
    this.cv.height = H;
    if (this.R)
      for (const r of Object.values(this.R).flat()) {
        gl.deleteTexture(r.t);
        gl.deleteFramebuffer(r.fb);
        if (r.d) gl.deleteTexture(r.d);
      }
    const w = Math.round(W * this.scale),
      h = Math.round(H * this.scale),
      F = this.fmt,
      L = [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE];
    this.R = {
      c: this.rt(w, h, F, true),
      v: this.rt(w / 2, h / 2, F),
      o: this.rt(w / 2, h / 2, L),
      l: this.rt(w, h, L),
      b: []
    };
    for (let i = 0, x = w / 2, y = h / 2; i < 6; i++, x /= 2, y /= 2) this.R.b.push(this.rt(x, y, F));
  }
  mesh(g) { // upload a Geo
    const gl = this.gl,
      vao = gl.createVertexArray(),
      vb = gl.createBuffer(),
      ib = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vb);
    gl.bufferData(gl.ARRAY_BUFFER, g.f.subarray(0, g.n * STRIDE), gl.STATIC_DRAW);
    [
      [3, 0],
      [3, 3],
      [2, 6],
      [4, 8]
    ].forEach(([n, o], i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, STRIDE * 4, o * 4);
    });
    gl.enableVertexAttribArray(4);
    gl.vertexAttribPointer(4, 4, gl.UNSIGNED_BYTE, true, STRIDE * 4, 48);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(g.i), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return {
      vao,
      vb,
      ib,
      n: g.i.length
    };
  }
  free(m) {
    const gl = this.gl;
    if (!m) return;
    gl.deleteVertexArray(m.vao);
    gl.deleteBuffer(m.vb);
    gl.deleteBuffer(m.ib);
  }
  draw(m) {
    const gl = this.gl;
    gl.bindVertexArray(m.vao);
    gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_INT, 0);
    this.stats.tris += m.n / 3;
    this.stats.draws++;
  }
  // particle: type 0 glow 1 flame 2 smoke 3 rain 4 moth 5 flake 6 ring; add: 1 = additive
  part(x, y, z, s, r, g, b, a, type = 0, rot = 0, seed = 0, add = 1) {
    if (this.pN >= this.pMax) return;
    this.pData.set([x, y, z, s, r, g, b, a, type, rot, seed, add], this.pN++ * 12);
  }
  lights(P, list, max = 11) {
    const gl = this.gl,
      n = Math.min(list.length, max);
    for (let i = 0; i < n; i++) {
      const l = list[i],
        k = i * 4,
        f = l.i * (l.fl || 1);
      this.lp[k] = l.x;
      this.lp[k + 1] = l.y;
      this.lp[k + 2] = l.z;
      this.lp[k + 3] = l.r;
      this.lc[k] = l.c[0] * f;
      this.lc[k + 1] = l.c[1] * f;
      this.lc[k + 2] = l.c[2] * f;
      this.lc[k + 3] = l.soft || .5;
      const b = l.b || [-1e4, -1e4, 1e4, 1e4];
      this.lb[k] = b[0];
      this.lb[k + 1] = b[1];
      this.lb[k + 2] = b[2];
      this.lb[k + 3] = b[3];
    }
    gl.uniform1i(P.u.uLN, n);
    if (n) {
      gl.uniform4fv(P.u.uLP, this.lp.subarray(0, n * 4));
      gl.uniform4fv(P.u.uLC, this.lc.subarray(0, n * 4));
      if (P.u.uLB) gl.uniform4fv(P.u.uLB, this.lb.subarray(0, n * 4));
    }
  }
  planes(m) {
    const p = [];
    for (let i = 0; i < 3; i++)
      for (const s of [1, -1]) {
        const a = [0, 1, 2, 3].map(c => m[c * 4 + 3] + s * m[c * 4 + i]);
        p.push(a);
      }
    return p;
  }
  vis(pl, b) {
    for (const p of pl) {
      if (p[0] * (p[0] > 0 ? b[3] : b[0]) + p[1] * (p[1] > 0 ? b[4] : b[1]) + p[2] * (p[2] > 0 ? b[5] : b[2]) + p[3] <
        0) return false;
    }
    return true;
  }
  bind(P, s, vp) {
    const gl = this.gl,
      u = P.u,
      e = s.env;
    gl.useProgram(P.p);
    gl.uniformMatrix4fv(u.uVP, false, vp);
    if (u.uM) gl.uniformMatrix4fv(u.uM, false, this.I);
    gl.uniform1f(u.uT, s.t);
    if (u.uWind) gl.uniform1f(u.uWind, e.wind ?? .1);
    if (u.tA) gl.uniform1i(u.tA, 0);
    if (u.tN) gl.uniform1i(u.tN, 1);
    if (!u.uEye) return;
    gl.uniform1i(u.tS, 2);
    gl.uniform3fv(u.uEye, s.eye);
    gl.uniform3fv(u.uAmbA, e.ambA);
    gl.uniform3fv(u.uAmbB, e.ambB);
    gl.uniform3fv(u.uKeyP, s.key.p);
    gl.uniform3fv(u.uKeyC, s.key.c);
    gl.uniform1f(u.uKeyR, s.key.r);
    gl.uniform1f(u.uWet, e.wet || 0);
    gl.uniformMatrix4fv(u.uSM, false, this.SM);
    gl.uniform1f(u.uSOn, e.indoor ? 2 : 1);
    this.sky(u, s);
    if (u.uDis) {
      gl.uniform1f(u.uDis, 0);
      gl.uniform3f(u.uFlash, 0, 0, 0);
      gl.uniform3f(u.uDisC, 1, .5, .15);
    }
  }
  sky(u, s) {
    const gl = this.gl,
      e = s.env;
    if (u.uMoonD) gl.uniform3fv(u.uMoonD, e.moonD);
    if (u.uMoonC) gl.uniform3fv(u.uMoonC, e.moonC);
    if (u.uSkyA) gl.uniform3fv(u.uSkyA, e.skyA);
    if (u.uSkyB) gl.uniform3fv(u.uSkyB, e.skyB);
    if (u.uT) gl.uniform1f(u.uT, s.t);
    if (u.uStorm) gl.uniform1f(u.uStorm, e.storm || 0);
    if (u.uFlashL) gl.uniform1f(u.uFlashL, s.lightning || 0);
  }
  render(s) {
    /* s: {t, eye, fwd, view, fov, env, key, chunks, actors, props, dyn, vm, hurt, fade, fadeC, near lights} */
    const gl = this.gl,
      R = this.R,
      e = s.env;
    this.I = this.I || M.id();
    this.fr++;
    this.stats.tris = this.stats.draws = 0;
    const proj = M.persp(s.fov, R.c.w / R.c.h, .06, 240),
      vp = M.mul(proj, s.view),
      ivp = M.inv(vp),
      pl = this.planes(vp),
      far = e.far || 90;
    // --- shadow map
    let sv, sp;
    if (e.indoor) {
      sp = M.persp(1.95, 1, .25, 17);
      sv = M.view(s.key.p, [s.fwd[0], s.fwd[1] * .6 - .12, s.fwd[2]]);
    } else {
      const h = this.q ? 30 : 24,
        tx = 2 * h / this.shS;
      let c = [s.eye[0] + s.fwd[0] * h * .62, s.eye[1], s.eye[2] + s.fwd[2] * h * .62];
      const v0 = M.view([0, 0, 0], e.moonD.map(x => -x));
      let q = M.pt(v0, ...c);
      q[0] = Math.round(q[0] / tx) * tx;
      q[1] = Math.round(q[1] / tx) * tx;
      v0[12] = -q[0];
      v0[13] = -q[1];
      v0[14] = -q[2];
      sv = v0;
      sp = M.ortho(h, -70, 60);
    }
    this.SM = M.mul(sp, sv);
    const spl = this.planes(this.SM);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.texA);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.texN);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shF);
    gl.viewport(0, 0, this.shS, this.shS);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1.5, 3);
    gl.colorMask(false, false, false, false);
    const sc = s.chunks.filter(c => this.vis(spl, c.bb));
    let P = this.P.sst;
    this.bind(P, s, this.SM);
    for (const c of sc)
      if (c.o) this.draw(c.o);
    for (const p of s.props)
      if (!p.hide && !p.noSh) {
        gl.uniformMatrix4fv(P.u.uM, false, p.m);
        this.draw(p.mesh);
      }
    gl.disable(gl.CULL_FACE);
    P = this.P.sct;
    this.bind(P, s, this.SM);
    for (const c of sc)
      if (c.c && !c.noSh) this.draw(c.c);
    gl.enable(gl.CULL_FACE);
    P = this.P.ssk;
    this.bind(P, s, this.SM);
    for (const a of s.actors)
      if (!a.hide && (a.dis || 0) < .6 && this.vis(spl, a.bb)) {
        gl.uniformMatrix4fv(P.u.uM, false, a.m);
        gl.uniformMatrix4fv(P.u.uB, false, a.bones);
        this.draw(a.mesh);
      }
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.colorMask(true, true, true, true);
    // --- main pass
    gl.bindFramebuffer(gl.FRAMEBUFFER, R.c.fb);
    gl.viewport(0, 0, R.c.w, R.c.h);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.shT);
    const ex = s.eye[0],
      ez = s.eye[2],
      cd = c => hyp(Math.max(c.bb[0] - ex, 0, ex - c.bb[3]), Math.max(c.bb[2] - ez, 0, ez - c.bb[5]));
    const vc = s.chunks.filter(c => (c.d = cd(c)) < far && this.vis(pl, c.bb)).sort((a, b) => a.d - b.d),
      ml = [5, 7, 8][this.q];
    if (s.vm) {
      P = this.P.sk;
      this.bind(P, s, vp);
      gl.depthRange(0, .04);
      this.lights(P, s.near.slice(0, 5).concat(s.dyn));
      gl.uniform1f(P.u.uSOn, e.indoor ? 0 : 1);
      for (const v of s.vm) {
        gl.uniformMatrix4fv(P.u.uM, false, v.m);
        gl.uniformMatrix4fv(P.u.uB, false, v.bones);
        this.draw(v.mesh);
      }
      gl.depthRange(0, 1);
    }
    P = this.P.st;
    this.bind(P, s, vp);
    for (const c of vc)
      if (c.o) {
        this.lights(P, c.lights.slice(0, ml).concat(s.dyn));
        this.draw(c.o);
      }
    for (const p of s.props)
      if (!p.hide && hyp(p.m[12] - ex, p.m[14] - ez) < far) {
        gl.uniformMatrix4fv(P.u.uM, false, p.m);
        this.lights(P, s.pick(p.m[12], p.m[13], p.m[14], ml).concat(s.dyn));
        this.draw(p.mesh);
      }
    P = this.P.sk;
    this.bind(P, s, vp);
    for (const a of s.actors)
      if (!a.hide && this.vis(pl, a.bb)) {
        this.lights(P, s.pick(a.m[12], a.m[13] + 1, a.m[14], ml).concat(s.dyn));
        gl.uniformMatrix4fv(P.u.uM, false, a.m);
        gl.uniformMatrix4fv(P.u.uB, false, a.bones);
        gl.uniform1f(P.u.uDis, a.dis || 0);
        gl.uniform3fv(P.u.uFlash, a.flash || [0, 0, 0]);
        if (a.disC) gl.uniform3fv(P.u.uDisC, a.disC);
        this.draw(a.mesh);
      }
    gl.disable(gl.CULL_FACE);
    P = this.P.ct;
    this.bind(P, s, vp);
    for (const c of vc)
      if (c.c && !(c.noSh && c.d > 34)) {
        this.lights(P, c.lights.slice(0, 4).concat(s.dyn));
        this.draw(c.c);
      }
    // --- sky
    gl.bindVertexArray(this.eVAO);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(false);
    P = this.P.sky;
    gl.useProgram(P.p);
    gl.uniformMatrix4fv(P.u.uIVP, false, ivp);
    gl.uniform3fv(P.u.uEye, s.eye);
    this.sky(P.u, s);
    if (!e.noSky) gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthFunc(gl.LESS);
    // --- particles
    if (this.pN) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      P = this.P.pt;
      gl.useProgram(P.p);
      gl.uniformMatrix4fv(P.u.uVP, false, vp);
      gl.uniform1f(P.u.uT, s.t);
      const v = s.view;
      gl.uniform3f(P.u.uR, v[0], v[4], v[8]);
      gl.uniform3f(P.u.uU, v[1], v[5], v[9]);
      gl.bindVertexArray(this.pVAO);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.pBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.pData.subarray(0, this.pN * 12));
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.pN);
      gl.disable(gl.BLEND);
      this.pN = 0;
    }
    gl.depthMask(true);
    gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(this.eVAO);
    const T = (i, t) => {
        gl.activeTexture(gl.TEXTURE3 + i);
        gl.bindTexture(gl.TEXTURE_2D, t);
        return 3 + i;
      },
      pass = (P, r) => {
        gl.useProgram(P.p);
        gl.bindFramebuffer(gl.FRAMEBUFFER, r ? r.fb : null);
        gl.viewport(0, 0, r ? r.w : this.W, r ? r.h : this.H);
        return P.u;
      },
      go = () => gl.drawArrays(gl.TRIANGLES, 0, 3);
    // --- volumetrics, AO, bloom, grade
    let u = pass(this.P.vol, R.v);
    gl.uniform1i(u.tD, T(0, R.c.d));
    gl.uniform1i(u.tS, 2);
    gl.uniformMatrix4fv(u.uIVP, false, ivp);
    gl.uniformMatrix4fv(u.uSM, false, this.SM);
    gl.uniform3fv(u.uEye, s.eye);
    gl.uniform3fv(u.uFogC, e.fogC);
    gl.uniform4fv(u.uFog, e.fog);
    gl.uniform1f(u.uSOn, e.indoor ? 2 : 1);
    gl.uniform1f(u.uShaft, e.shaft ?? 1);
    gl.uniform1f(u.uFr, 0);
    this.sky(u, s);
    gl.uniform3fv(u.uKeyC, s.key.c);
    gl.uniform3fv(u.uKeyP, s.key.p);
    this.lights(this.P.vol, s.near.slice(0, 7).concat(s.dyn), 10);
    go();
    if (this.q) {
      u = pass(this.P.ao, R.o);
      gl.uniform1i(u.tD, T(0, R.c.d));
      gl.uniformMatrix4fv(u.uIP, false, M.inv(proj));
      gl.uniform2f(u.uPx, 1 / R.c.w, 1 / R.c.h);
      gl.uniform1f(u.uPS, proj[5] * .5);
      go();
    }
    u = pass(this.P.br, R.b[0]);
    gl.uniform1i(u.tC, T(0, R.c.t));
    gl.uniform1i(u.tV, T(1, R.v.t));
    go();
    for (let i = 1; i < 6; i++) {
      u = pass(this.P.dn, R.b[i]);
      gl.uniform1i(u.tC, T(0, R.b[i - 1].t));
      gl.uniform2f(u.uPx, 1 / R.b[i - 1].w, 1 / R.b[i - 1].h);
      go();
    }
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = 5; i > 0; i--) {
      u = pass(this.P.up, R.b[i - 1]);
      gl.uniform1i(u.tC, T(0, R.b[i].t));
      gl.uniform2f(u.uPx, 1 / R.b[i].w, 1 / R.b[i].h);
      gl.uniform1f(u.uA, .62);
      go();
    }
    gl.disable(gl.BLEND);
    u = pass(this.P.co, R.l);
    gl.uniform1i(u.tC, T(0, R.c.t));
    gl.uniform1i(u.tV, T(1, R.v.t));
    gl.uniform1i(u.tB, T(2, R.b[0].t));
    gl.uniform1i(u.tO, T(3, R.o.t));
    gl.uniform2f(u.uHP, 1 / R.v.w, 1 / R.v.h);
    gl.uniform1f(u.uAO, this.q ? 1 : 0);
    gl.uniform1f(u.uSat, s.sat ?? e.sat ?? 1);
    gl.uniform1f(u.uExp, (e.exp || 1) * (s.bright || 1));
    gl.uniform3fv(u.uTint, e.tint || [1, 1, 1]);
    go();
    u = pass(this.P.fx, null);
    gl.uniform1i(u.tC, T(0, R.l.t));
    gl.uniform2f(u.uPx, 1 / R.l.w, 1 / R.l.h);
    gl.uniform1f(u.uT, s.t % 10);
    gl.uniform1f(u.uHurt, s.hurt || 0);
    gl.uniform1f(u.uFade, s.fade || 0);
    gl.uniform3fv(u.uFadeC, s.fadeC || [0, 0, 0]);
    gl.uniform1f(u.uVig, e.vig ?? .75);
    go();
    for (let i = 0; i < 4; i++) T(i, null);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.bindVertexArray(null);
  }
}
