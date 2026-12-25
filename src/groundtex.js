// LeoLife – Boden: Gras, trockenes Gras, Erde mit Steinchen und gerippter Sand, dazu nasser Boden am Wasser.
// Die Texturen werden beim Start berechnet (surfacetex.js) und von oben aufgelegt. Wie viel wovon an einer Stelle liegt, steht je Ecke
// im Attribut gk (chunks.js: Trockenheit, Erde, Sand, Nässe); die Grenzen folgen der Struktur der Texturen, damit sie natürlich ausfransen.
// Die mittlere Farbe bleibt die der Vertexfarben, so passt der Boden weiter zu Grashalmen und Fernlandschaft. Bei niedriger Grafik aus.
import { sun } from './engine.js';
import { seeded } from './noise.js';
import { SN, soilTex, sstep, surfaceTexture, tileNoise, uSunDir, uSurf } from './surfacetex.js';

/** Grasnarbe von oben: viele kurze, kreuz und quer liegende Halme; Maske = trockene Halme */
const turfTex=(()=>{
  const r=seeded(0x74757266), n=SN*SN, hh=new Float32Array(n).fill(-0.7), li=new Float32Array(n).fill(-0.42), dr=new Float32Array(n);
  const a=tileNoise(r,5,5), b=tileNoise(r,13,13);
  for(let i=0;i<3400;i++){
    let x=r()*SN, y=r()*SN; const len=7+r()*17, top=i/3400, l=-0.3+top*0.42+(r()-0.5)*0.5, dry=r()<0.2?1:0; let w=r()*6.283; const bend=(r()-0.5)*0.09;
    for(let s=0;s<len;s++){ const u=s/len, h=top+u*0.25; for(let k=0;k<(u<0.65?2:1);k++){ const px=((Math.floor(x+Math.sin(w)*k)%SN)+SN)%SN, py=((Math.floor(y-Math.cos(w)*k)%SN)+SN)%SN, q=py*SN+px;
        if(h>=hh[q]){ hh[q]=h; li[q]=l+u*0.2; dr[q]=dry; } }
      x+=Math.cos(w); y+=Math.sin(w); w+=bend; }
  }
  return surfaceTexture((u,v)=>{ const q=Math.round(v*SN)*SN+Math.round(u*SN), m=a(u,v)*0.16+b(u,v)*0.12; return [hh[q]*0.8+m,li[q]*0.85+m+0.06,dr[q]]; },0.42);
})();
/** Sand: flache Windrippen und feines Korn */
const sandTex=(()=>{ const r=seeded(0x73616e64), a=tileNoise(r,4,4), b=tileNoise(r,10,10), c=tileNoise(r,96,96), f=tileNoise(r,128,128);
  return surfaceTexture((u,v)=>{ const w=Math.sin((v*11+a(u,v)*0.9+b(u,v)*0.25)*6.2832), rip=(w>0?w:w*0.6)*sstep(-0.5,0.3,b(v,u)+0.2), g=c(u,v)*0.5+f(u,v)*0.5; return [rip*0.55+a(u,v)*0.3+g*0.12,rip*0.13+a(u,v)*0.16+g*0.26,0]; },1.0); })();

/** Mit Texturen ist der Boden etwas dunkler und weniger bunt, sonst überstrahlt das Sonnenlicht die Struktur */
const TONE_SAT=0.9, TONE_LUM=0.8;
/** Nur im Sonnenlicht dämpfen, nicht nachts (1 = volle Sonne) */
const uDay={ get value(){ return Math.max(0,Math.min(1,sun.intensity/0.8)); } };
/** Farbe c so tönen wie den texturierten Boden (für die Fernlandschaft) */
function toneGround(c){ if(uSurf.value<0.5) return c; const l=c.r*0.3+c.g*0.59+c.b*0.11, f=v=>(l+(v-l)*TONE_SAT)*TONE_LUM; return c.setRGB(f(c.r),f(c.g),f(c.b)); }
/**
 * Bodentexturen in das Boden-Material einmischen (MeshLambertMaterial mit Vertexfarben und Attribut gk)
 * @param {any} mat @param {{c1:any,c2:any,dirt:any}} cols Farben von grünem und trockenem Gras und Erde
 */
function applyGroundDetail(mat,cols){
  mat.onBeforeCompile=sh=>{
    Object.assign(sh.uniforms,{uTurf:{value:turfTex},uSoil:{value:soilTex},uSand:{value:sandTex},uSfOn:uSurf,uSfDay:uDay,uSfSun:uSunDir,uC1:{value:cols.c1},uC2:{value:cols.c2},uCd:{value:cols.dirt}});
    sh.vertexShader='attribute vec4 gk; varying vec4 vGk; varying highp vec3 vGw;\n'+sh.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\n vGw=(modelMatrix*vec4(transformed,1.0)).xyz; vGk=gk;');
    sh.fragmentShader='uniform sampler2D uTurf; uniform sampler2D uSoil; uniform sampler2D uSand; uniform float uSfOn; uniform float uSfDay; uniform vec3 uSfSun; uniform vec3 uC1; uniform vec3 uC2; uniform vec3 uCd; varying vec4 vGk; varying highp vec3 vGw;\n'+sh.fragmentShader.replace('#include <color_fragment>',
      '#include <color_fragment>\n if(uSfOn>0.5){ highp vec2 p=vGw.xz;\n'+
      '  vec4 g=texture2D(uTurf,p/2.3), s=texture2D(uSoil,p/2.7), d=texture2D(uSand,p/3.1);\n'+
      // große Flecken gegen sichtbare Wiederholung: dieselbe Textur gedreht und stark vergrößert
      '  float m1=texture2D(uSoil,mat2(0.8,-0.6,0.6,0.8)*p/23.0).b-0.5, m2=texture2D(uSand,mat2(0.6,0.8,-0.8,0.6)*p/61.0).b-0.5;\n'+
      // trockene Gegenden: das Gras steht lückig, dazwischen schaut Erde heraus
      '  float bare=clamp(vGk.y+smoothstep(0.45,1.0,vGk.x)*(0.24+m1*1.5),0.0,1.0)*(1.0-vGk.z);\n'+
      '  float e=smoothstep(0.38,0.62,bare+(s.b-g.b)*0.55+m1*0.5), q=smoothstep(0.35,0.65,vGk.z+(d.b-g.b)*0.5+m1*0.3);\n'+
      '  vec3 turf=mix(uC1,uC2,vGk.x); diffuseColor.rgb=max(diffuseColor.rgb+(uCd-turf)*(e-vGk.y)*0.62*(1.0-vGk.z),vec3(0.02));\n'+
      '  float gl=(g.b-0.5)*mix(1.5,1.15,vGk.x); vec2 gn=(g.rg-0.5)*0.55;\n'+
      '  float lum=mix(mix(gl,(s.b-0.5)*1.5,e),(d.b-0.5)*1.5,q); vec2 dn=mix(mix(gn,(s.rg-0.5)*0.9,e),(d.rg-0.5)*0.9,q);\n'+
      '  diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.35,1.12,0.85),g.a*0.55*(1.0-e)*(1.0-q)*(1.0-vGk.x*0.6));\n'+
      '  float wet=smoothstep(0.1,0.9,vGk.w+m1*0.5); lum*=1.0-wet*0.4;\n'+
      '  diffuseColor.rgb*=clamp(1.0+lum+dot(dn,uSfSun.xz)*2.0+(m1+m2)*0.4,0.3,1.8)*(1.0-wet*0.34);\n  diffuseColor.rgb=mix(vec3(dot(diffuseColor.rgb,vec3(0.3,0.59,0.11))),diffuseColor.rgb,'+TONE_SAT.toFixed(3)+')*mix(1.08,'+TONE_LUM.toFixed(3)+',uSfDay); }');
  };
  mat.customProgramCacheKey=()=>'ground';
}

export { applyGroundDetail, toneGround };
