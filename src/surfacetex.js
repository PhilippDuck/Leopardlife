// LeoLife – Oberflächen für Fels, Höhlenwände, Höhlenboden, Rinde und Laub: kachelbare Texturen, beim Start berechnet (keine Dateien im Offline-Cache).
// Sie werden aus drei Richtungen aufgelegt (triplanar, aus der Weltposition), daher brauchen die Modelle keine Texturkoordinaten.
// Jede Textur enthält: R/G = Neigung der Oberfläche (für plastisches Licht), B = Helligkeit, A = Maske (Flechten bzw. Moos).
// Bei niedriger Grafik aus.
import { SUN_OFF } from './engine.js';
import { on } from './events.js';
import { seeded } from './noise.js';
import { quality } from './quality.js';

const SN=256;
/** Kachelbares Wertrauschen mit cx × cy Feldern: Funktion (u,v in 0…1) → -1…1 */
function tileNoise(r,cx,cy){
  const g=Float32Array.from({length:cx*cy},()=>r()*2-1), at=(i,j)=>g[((j%cy+cy)%cy)*cx+((i%cx+cx)%cx)];
  return (u,v)=>{ const x=u*cx, y=v*cy, i=Math.floor(x), j=Math.floor(y), a=x-i, b=y-j, p=a*a*(3-2*a), q=b*b*(3-2*b);
    const k=at(i,j)+(at(i+1,j)-at(i,j))*p, l=at(i,j+1)+(at(i+1,j+1)-at(i,j+1))*p; return k+(l-k)*q; };
}
/** Abstand zur nächsten Grenze zwischen n × n zufälligen Zellen (0 = genau auf der Grenze): ergibt Risse */
function tileCracks(r,n){
  const px=[], py=[]; for(let i=0;i<n*n;i++){ px.push(0.1+r()*0.8); py.push(0.1+r()*0.8); }
  return (u,v)=>{ const x=(u-Math.floor(u))*n, y=(v-Math.floor(v))*n, i=Math.floor(x), j=Math.floor(y); let a=9, b=9;
    for(let dj=-1;dj<=1;dj++) for(let di=-1;di<=1;di++){ const k=((j+dj+n)%n)*n+((i+di+n)%n), d=Math.hypot(i+di+px[k]-x,j+dj+py[k]-y); if(d<a){ b=a; a=d; } else if(d<b) b=d; }
    return b-a; };
}
const sstep=(a,b,x)=>{ const t=Math.max(0,Math.min(1,(x-a)/(b-a))); return t*t*(3-2*t); };
/** Textur aus einer Funktion (u,v) → [Höhe, Helligkeit -1…1, Maske 0…1]; bump = Stärke der Neigung */
function surfaceTexture(fn,bump){
  const h=new Float32Array(SN*SN), d=new Uint8Array(SN*SN*4), c8=v=>Math.max(0,Math.min(255,Math.round(v)));
  for(let y=0;y<SN;y++) for(let x=0;x<SN;x++){ const k=y*SN+x, o=fn(x/SN,y/SN); h[k]=o[0]; d[k*4+2]=c8(128+o[1]*127); d[k*4+3]=c8(o[2]*255); }
  for(let y=0;y<SN;y++) for(let x=0;x<SN;x++){ const k=y*SN+x, w=(i,j)=>h[((j+SN)%SN)*SN+((i+SN)%SN)];
    d[k*4]=c8(128+(w(x-1,y)-w(x+1,y))*bump*127); d[k*4+1]=c8(128+(w(x,y-1)-w(x,y+1))*bump*127); }
  const t=new THREE.DataTexture(d,SN,SN,THREE.RGBAFormat); t.wrapS=t.wrapT=THREE.RepeatWrapping; t.magFilter=THREE.LinearFilter; t.minFilter=THREE.LinearMipmapLinearFilter; t.generateMipmaps=true; t.anisotropy=4; t.needsUpdate=true; return t;
}
/** Granit: Körnung, Flecken, einzelne Risse, Flechten */
const rockTex=(()=>{ const r=seeded(0x726f636b), a=tileNoise(r,4,4), b=tileNoise(r,9,9), c=tileNoise(r,22,22), e=tileNoise(r,64,64), f=tileNoise(r,128,128), cr=tileCracks(r,3), cr2=tileCracks(r,8), li=tileNoise(r,6,6), l2=tileNoise(r,30,30);
  return surfaceTexture((u,v)=>{ const wu=u+0.055*b(u,v)+0.014*c(u,v), wv=v+0.055*b(v,u)+0.014*c(v,u);
    const k=(1-sstep(0.0,0.045,cr(wu,wv)))*sstep(0.05,0.55,a(v,u)), k2=(1-sstep(0.0,0.08,cr2(wu,wv)))*sstep(0.25,0.7,b(u,v))*0.4, crack=Math.max(k,k2);
    const n=a(u,v)*0.4+b(u,v)*0.3+c(u,v)*0.2, grain=e(u,v)*0.5+f(u,v)*0.5;
    return [n*0.9+grain*0.16-crack*0.9, 0.1+n*0.38+grain*0.3-crack*0.6, sstep(0.18,0.42,li(u,v)*0.75+l2(u,v)*0.45)]; },1.5); })();
/** Rinde: tiefe, senkrechte Furchen mit Querrissen */
const barkTex=(()=>{ const r=seeded(0x6261726b), w=tileNoise(r,5,4), a=tileNoise(r,14,3), b=tileNoise(r,30,6), c=tileNoise(r,64,28), q=tileNoise(r,12,26), m=tileNoise(r,5,5);
  return surfaceTexture((u,v)=>{ const x=u+0.05*w(u,v), ridge=1-Math.abs(a(x,v))*2, r2=1-Math.abs(b(x,v))*2, fur=sstep(0.35,1,ridge)*0.9+sstep(0.5,1,r2)*0.45, cross=sstep(0.55,0.9,q(x,v))*0.5, n=c(u,v);
    return [-fur-cross*0.6+n*0.2, 0.34-fur*0.5-cross*0.22+n*0.2, sstep(0.2,0.6,m(u,v))]; },0.9); })();
/** Festgetretene Erde mit Steinchen (Höhlenboden) */
const soilTex=(()=>{ const r=seeded(0x736f696c), a=tileNoise(r,5,5), b=tileNoise(r,14,14), c=tileNoise(r,60,60), f=tileNoise(r,128,128), p=tileCracks(r,14), z=tileNoise(r,14,14);
  return surfaceTexture((u,v)=>{ const st=sstep(0.45,0.75,p(u,v))*sstep(0.1,0.35,z(u,v)), n=a(u,v)*0.35+b(u,v)*0.3; return [n*0.7+c(u,v)*0.2+f(u,v)*0.1+st*0.6, n*0.4+c(u,v)*0.2+f(u,v)*0.15+st*0.35, 0]; },1.3); })();

/** Laub: viele übereinanderliegende Blätter mit Mittelrippe, dazwischen dunkle Lücken. A = Höhe des obersten Blatts (0 = Lücke) */
const leafTex=(()=>{ const r=seeded(0x6c656166), N=SN*SN, hh=new Float32Array(N), lu=new Float32Array(N).fill(-0.9), n=620;
  for(let i=0;i<n;i++){ const cx=r()*SN, cy=r()*SN, a=r()*6.283, ca=Math.cos(a), sa=Math.sin(a), L=SN*(0.045+r()*0.03), W=L*(0.42+r()*0.16), lay=0.12+0.88*i/n, tone=(r()-0.5)*0.5+(lay-0.55)*1.1;
    for(let y=Math.floor(cy-L);y<=cy+L;y++) for(let x=Math.floor(cx-L);x<=cx+L;x++){ const dx=x-cx, dy=y-cy, p=(dx*ca+dy*sa)/L, q=(dy*ca-dx*sa)/W, w=(1-p*p)*(1-0.35*p); if(Math.abs(p)>=1||Math.abs(q)>=w) continue;
      const k=((y%SN+SN)%SN)*SN+((x%SN+SN)%SN), e=Math.abs(q)/w; hh[k]=lay+0.10*(1-e*e)-0.05*p; lu[k]=tone+(e<0.13?0.16:0)-0.22*sstep(0.7,1,e)+(q>0?0.07:-0.07); } }
  let m=0; for(const v of lu) m+=v/N;   // im Mittel neutral: aus der Ferne bleibt die Farbe gleich
  return surfaceTexture((u,v)=>{ const k=Math.round(v*SN)*SN+Math.round(u*SN); return [hh[k]*2.2,(lu[k]-m)*0.8,Math.min(1,hh[k])]; },1); })();

/** 1 = Texturen an (hoch/ultra), 0 = aus (niedrig) */
const uSurf={value:1};
const setSurf=()=>{ uSurf.value=quality==='low'?0:1; };
setSurf(); on('quality',setSurf);
const uSunDir={value:new THREE.Vector3().copy(SUN_OFF).normalize()};
/** Arten: Textur, Kachelgröße (m) quer und hoch, Stärke von Helligkeit und plastischem Licht, Maskenfarbe und -stärke */
const SURF={
  rock:{tex:rockTex,size:[2.6,2.6],amp:0.95,bump:0.75,mask:[0.62,0.63,0.40],mk:0.6},
  cave:{tex:rockTex,size:[3.4,3.4],amp:1.15,bump:0.8,mask:[0.5,0.45,0.35],mk:0.0},
  bark:{tex:barkTex,size:[1.1,2.6],amp:1.1,bump:0.7,mask:[0.42,0.48,0.24],mk:0.28},
  soil:{tex:soilTex,size:[2.2,2.2],amp:1.0,bump:0.5,mask:[0,0,0],mk:0}
};
/**
 * Oberfläche in ein MeshLambertMaterial einmischen (auch mit Instanzen). Nur für Dinge, die sich nicht bewegen.
 * @param {any} mat @param {'rock'|'cave'|'bark'|'soil'} kind
 */
function applySurface(mat,kind){
  const K=SURF[kind], v2=(a,b)=>new THREE.Vector2(a,b);
  mat.extensions={derivatives:true};
  mat.onBeforeCompile=sh=>{
    Object.assign(sh.uniforms,{uSfT:{value:K.tex},uSfOn:uSurf,uSfSun:uSunDir,uSfS:{value:v2(1/K.size[0],1/K.size[1])},uSfK:{value:new THREE.Vector3(K.amp,K.bump,K.mk)},uSfM:{value:new THREE.Vector3(...K.mask)}});
    sh.vertexShader='varying highp vec3 vSf;\n'+sh.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\n vec4 sfp=vec4(transformed,1.0);\n#ifdef USE_INSTANCING\n sfp=instanceMatrix*sfp;\n#endif\n vSf=(modelMatrix*sfp).xyz;');
    sh.fragmentShader='uniform sampler2D uSfT; uniform float uSfOn; uniform vec3 uSfSun; uniform vec2 uSfS; uniform vec3 uSfK; uniform vec3 uSfM; varying highp vec3 vSf;\n'+sh.fragmentShader.replace('#include <color_fragment>',
      '#include <color_fragment>\n if(uSfOn>0.5){\n'+
      '  vec3 sn=normalize(cross(dFdx(vSf),dFdy(vSf))); vec3 w=pow(abs(sn),vec3(4.0)); w/=w.x+w.y+w.z;\n'+
      '  vec4 tx=texture2D(uSfT,vSf.zy*uSfS), ty=texture2D(uSfT,vSf.xz*uSfS.xx), tz=texture2D(uSfT,vSf.xy*uSfS);\n'+
      '  vec4 big=texture2D(uSfT,(vSf.xz+vSf.y*vec2(0.55,0.35))*uSfS.x*0.23);\n'+
      '  float lum=(tx.b*w.x+ty.b*w.y+tz.b*w.z-0.5)*2.0*uSfK.x+(big.b-0.5)*0.55;\n'+
      '  vec3 dn=vec3(0.0,tx.g-0.5,tx.r-0.5)*w.x+vec3(ty.r-0.5,0.0,ty.g-0.5)*w.y+vec3(tz.r-0.5,tz.g-0.5,0.0)*w.z;\n'+
      '  float lit=dot(dn,uSfSun)*2.0*uSfK.y;\n'+
      '  float mk=(tx.a*w.x+ty.a*w.y+tz.a*w.z)*smoothstep(0.42,0.62,big.b)*smoothstep(-0.3,0.7,sn.y)*uSfK.z;\n'+
      '  float sf=clamp(1.0+lum+lit,0.25,1.9);\n'+
      '  diffuseColor.rgb=mix(diffuseColor.rgb,uSfM*dot(diffuseColor.rgb,vec3(0.6,0.7,0.5)),mk)*sf; totalEmissiveRadiance*=sf; }');
  };
  mat.customProgramCacheKey=()=>'surface';
  return mat;
}

/**
 * Liegende Stämme (Zylinder, Achse y, mit Instanzen): Rinde läuft den Stamm entlang, an den Enden Schnittfläche mit Jahresringen.
 * Aufgelegt über die Texturkoordinaten des Zylinders, damit sich die Rinde mit dem Stamm dreht.
 */
function applyLog(mat){
  mat.onBeforeCompile=sh=>{
    Object.assign(sh.uniforms,{uSfT:{value:barkTex},uSfOn:uSurf});
    sh.vertexShader='varying vec3 vLg; varying float vCap;\n'+sh.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\n float lgL=1.0;\n#ifdef USE_INSTANCING\n lgL=length(instanceMatrix[1].xyz);\n#endif\n vCap=step(0.9,abs(normal.y)); vLg=vec3(uv,uv.y*lgL);');
    sh.fragmentShader='uniform sampler2D uSfT; uniform float uSfOn; varying vec3 vLg; varying float vCap;\n'+sh.fragmentShader.replace('#include <color_fragment>',
      '#include <color_fragment>\n if(uSfOn>0.5){\n'+
      '  if(vCap>0.5){ vec2 c=vLg.xy-0.5; float n=texture2D(uSfT,vLg.xy*0.7).b, d=length(c)*2.0, ring=sin((d+n*0.10)*46.0)*0.5+0.5, rim=smoothstep(0.86,0.93,d+(n-0.5)*0.12);\n'+
      '   diffuseColor.rgb=mix(vec3(0.46,0.32,0.19)*(0.72+ring*0.4),diffuseColor.rgb*0.7,rim)*(0.7+n*0.6); }\n'+
      '  else { vec4 t=texture2D(uSfT,vec2(vLg.x*2.0,vLg.z/2.4)); diffuseColor.rgb*=clamp(1.0+(t.b-0.5)*2.1+(t.r-0.5)*0.8,0.25,1.9); } }');
  };
  mat.customProgramCacheKey=()=>'log';
  return mat;
}

/** Weiche Normalen (Attribut sn) zu einem Modell mit flachen Flächen: Mittel aller Flächen an derselben Ecke */
function addSoftNormals(g){
  const p=g.attributes.position, n=g.attributes.normal, S=new Map(), key=i=>Math.round(p.getX(i)*500)+','+Math.round(p.getY(i)*500)+','+Math.round(p.getZ(i)*500);
  for(let i=0;i<p.count;i++){ const k=key(i), s=S.get(k)||[0,0,0]; s[0]+=n.getX(i); s[1]+=n.getY(i); s[2]+=n.getZ(i); S.set(k,s); }
  const o=new Float32Array(p.count*3); for(let i=0;i<p.count;i++){ const s=S.get(key(i)), l=Math.hypot(s[0],s[1],s[2])||1; o.set([s[0]/l,s[1]/l,s[2]/l],i*3); }
  g.setAttribute('sn',new THREE.BufferAttribute(o,3)); return g;
}
/**
 * Laub (auch mit Instanzen und Wind): Blatttextur aus drei Richtungen, weiches Licht über die Flächen hinweg, ausgefranster Rand.
 * Die Geometrie braucht addSoftNormals. size = Kachelgröße in m (kleiner = kleinere Blätter).
 */
function applyLeaves(mat,size){
  const before=mat.onBeforeCompile; mat.extensions={derivatives:true};
  mat.onBeforeCompile=(sh,rend)=>{ before.call(mat,sh,rend);
    Object.assign(sh.uniforms,{uSfT:{value:leafTex},uSfOn:uSurf,uSfSun:uSunDir,uLfS:{value:1/size}});
    // vRim = wie sehr die Stelle zur Kamera zeigt (aus der Blickmatrix: cameraPosition gibt es bei Lambert nicht)
    sh.vertexShader='attribute vec3 sn; uniform float uSfOn; varying highp vec3 vSf; varying float vRim;\n'+sh.vertexShader
      .replace('#include <beginnormal_vertex>','#include <beginnormal_vertex>\n objectNormal=normalize(mix(objectNormal,sn,0.75*uSfOn));')
      .replace('#include <begin_vertex>','#include <begin_vertex>\n vec4 sfp=vec4(transformed,1.0); vec3 sfn=sn;\n#ifdef USE_INSTANCING\n sfp=instanceMatrix*sfp; sfn=mat3(instanceMatrix)*sfn;\n#endif\n'+
        ' sfp=modelMatrix*sfp; vSf=sfp.xyz; vRim=dot(normalize(mat3(viewMatrix)*(mat3(modelMatrix)*sfn)),normalize(-(viewMatrix*sfp).xyz));');
    sh.fragmentShader='uniform sampler2D uSfT; uniform float uSfOn; uniform vec3 uSfSun; uniform float uLfS; varying highp vec3 vSf; varying float vRim;\n'+sh.fragmentShader.replace('#include <color_fragment>',
      '#include <color_fragment>\n if(uSfOn>0.5){\n'+
      '  vec3 w=pow(abs(normalize(cross(dFdx(vSf),dFdy(vSf)))),vec3(4.0)); w/=w.x+w.y+w.z; vec3 q=vSf*uLfS;\n'+
      '  vec4 tx=texture2D(uSfT,q.zy), ty=texture2D(uSfT,q.xz), tz=texture2D(uSfT,q.xy);\n'+
      '  float hgt=tx.a*w.x+ty.a*w.y+tz.a*w.z; if(hgt<0.92-vRim*2.1) discard;\n'+
      '  float big=texture2D(uSfT,(q.xz+q.y*vec2(0.5,0.3))*0.11,3.0).b-0.5;\n'+
      '  float lum=(tx.b*w.x+ty.b*w.y+tz.b*w.z-0.5)*1.9+big*0.9;\n'+
      '  vec3 dn=vec3(0.0,tx.g-0.5,tx.r-0.5)*w.x+vec3(ty.r-0.5,0.0,ty.g-0.5)*w.y+vec3(tz.r-0.5,tz.g-0.5,0.0)*w.z;\n'+
      '  float sf=clamp(1.0+lum+dot(dn,uSfSun)*0.7,0.25,1.9);\n'+
      '  diffuseColor.rgb=mix(vec3(dot(diffuseColor.rgb,vec3(0.3,0.59,0.11))),diffuseColor.rgb,0.82)*sf*mix(vec3(0.94,0.98,1.06),vec3(1.06,1.02,0.86),smoothstep(0.6,1.5,sf)); }');
  };
  mat.customProgramCacheKey=()=>'leaves'+(before===THREE.Material.prototype.onBeforeCompile?0:1);
  return mat;
}

export { SN, addSoftNormals, applyLeaves, applyLog, applySurface, soilTex, sstep, surfaceTexture, tileNoise, uSunDir, uSurf };
