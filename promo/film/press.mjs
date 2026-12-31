// The press: what makes the pictures look like a poster from 1930, printed on stone and sprayed with an airbrush.
// Every surface has three inks. How far it faces the light decides between them, and the change is a spray of dots, not a smooth ramp.
import * as THREE from 'three';

export const all = { sun: { value: new THREE.Vector3(-0.4, 0.7, 0.6).normalize() }, haze: { value: new THREE.Color('#000') }, reach: { value: new THREE.Vector2(1e4, 2e4) }, px: { value: 1.3 }, foot: { value: new THREE.Vector4(0, -1e4, -1e4, 0) } };
const HASH = 'float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}float dots(vec2 f,float px){vec2 c=floor(f/px);return .62*hash(c)+.38*hash(floor(f/(px*2.3))+91.);}';
const VERT = `varying vec3 vN,vP,vL,vV;varying vec2 vUv;
void main(){vUv=uv;vL=position;mat4 m=modelMatrix;
#ifdef USE_INSTANCING
m=modelMatrix*instanceMatrix;
#endif
vec4 w=m*vec4(position,1.);vP=w.xyz;vN=normalize(mat3(m)*(normal/vec3(dot(m[0].xyz,m[0].xyz),dot(m[1].xyz,m[1].xyz),dot(m[2].xyz,m[2].xyz))));
#ifdef USE_INSTANCING_COLOR
vI=instanceColor;
#endif
vV=cameraPosition-w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`;
const FRAG = `uniform vec3 sun,haze,dark,mid,light,rim;uniform vec2 reach,span;uniform vec4 ramp,foot;uniform float px,spray,rimly,op,flat_,cut;uniform sampler2D map;varying vec3 vN,vP,vL,vV;varying vec2 vUv;
#ifdef USE_INSTANCING_COLOR
varying vec3 vI;
#endif
${HASH}
void main(){vec3 n=normalize(vN),v=normalize(vV);if(!gl_FrontFacing)n=-n;
float f=mix(dot(n,sun)*.5+.5,.5,flat_);f=(f-span.x)/(span.y-span.x)+dot(vL,ramp.xyz)+ramp.w;f=clamp(f,0.,1.);
float g=dots(gl_FragCoord.xy,px)-.5;float s=clamp(f+g*spray*4.*f*(1.-f),0.,1.);
vec3 c=s<.5?mix(dark,mid,s*2.):mix(mid,light,s*2.-1.);
#ifdef USE_INSTANCING_COLOR
c*=vI;
#endif
#ifdef HAS_MAP
vec4 t=texture2D(map,vUv);if(t.a<.02)discard;c=t.rgb*mix(vec3(1.),c,cut);float a=t.a*op;
#else
float a=op;
#endif
float r=pow(1.-abs(dot(n,v)),3.)*rimly;c=mix(c,rim,clamp(r+g*.25*r,0.,1.));
float h=smoothstep(foot.y,foot.z,-vP.y)*foot.x;float d=smoothstep(reach.x,reach.y,length(vV));d=clamp(max(d,h),0.,1.);d=clamp(d+g*2.*d*(1.-d),0.,1.);
gl_FragColor=vec4(mix(c,haze,d),a);}`;
const col = (c) => new THREE.Color().setStyle(c, THREE.LinearSRGBColorSpace);
/** Ink for a surface. inks: [dark, mid, light]. span: how soft the spray is. ramp: [x, y, z, plus], lighter along the thing itself. */
export function ink(inks, o = {}) {
  const m = new THREE.ShaderMaterial({ vertexShader: `#ifdef USE_INSTANCING_COLOR\nvarying vec3 vI;\n#endif\n${VERT}`, fragmentShader: FRAG, side: o.side ?? THREE.DoubleSide, transparent: !!o.clear, depthWrite: o.write ?? !o.clear, blending: o.add ? THREE.AdditiveBlending : THREE.NormalBlending, defines: o.map ? { HAS_MAP: 1 } : {},
    uniforms: { ...all, dark: { value: col(inks[0]) }, mid: { value: col(inks[1]) }, light: { value: col(inks[2] ?? inks[1]) }, rim: { value: col(o.rim ?? '#fff') }, rimly: { value: o.rimly ?? 0 }, span: { value: new THREE.Vector2(...(o.span ?? [0.25, 0.85])) }, ramp: { value: new THREE.Vector4(...(o.ramp ?? [0, 0, 0, 0])) }, spray: { value: o.spray ?? 0.8 }, op: { value: o.op ?? 1 }, flat_: { value: o.flat ?? 0 }, cut: { value: o.cut ?? 0 }, map: { value: o.map ?? null } } });
  if (o.nohaze) m.uniforms.reach = { value: new THREE.Vector2(1e5, 2e5) };
  if (o.nohaze) m.uniforms.foot = { value: new THREE.Vector4(0, -1e4, -1e4, 0) };
  return m;
}
/** One ink, no shading at all. */
export const flat = (c, o = {}) => ink([c, c, c], { spray: 0, ...o });
/** A soft light, sprayed on: a plane that always faces the lens. `cone` makes it a beam from its top edge. */
export function glow(c, size, strength = 1, how = 'round') {
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...all, c: { value: col(c) }, k: { value: strength } }, vertexShader: 'varying vec2 u;void main(){u=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform vec3 c;uniform float k,px;varying vec2 u;${HASH}void main(){float f=${how === 'cone' ? '(1.-smoothstep(.72,1.,abs(u.x)/max(.02,mix(1.,.06,u.y*.5+.5))))*smoothstep(-1.,1.,u.y)*(.35+.65*smoothstep(-1.,.9,u.y))' : how === 'bar' ? '(1.-smoothstep(0.,1.,abs(u.x)))*(1.-smoothstep(.6,1.,abs(u.y)))' : 'pow(max(0.,1.-length(u)),1.9)'};f*=k;f+=(dots(gl_FragCoord.xy,px)-.5)*1.3*f*(1.-f*.6);gl_FragColor=vec4(c,clamp(f,0.,1.));}` });
  const g = new THREE.Mesh(new THREE.PlaneGeometry(...(Array.isArray(size) ? size : [size, size])), m); g.k = m.uniforms.k; g.faces = how === 'round'; return g;
}
/** The sky: three inks from top to bottom, a disc for sun or moon, and rays if wanted. */
export const sky = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { ...all, a: { value: new THREE.Color() }, b: { value: new THREE.Color() }, c: { value: new THREE.Color() }, at: { value: 0.5 }, disc: { value: new THREE.Vector3(0, 0, 0) }, dc: { value: new THREE.Color() }, soft: { value: 0.01 }, halo: { value: 0 }, rays: { value: 0 }, turn: { value: 0 }, many: { value: 9 }, size: { value: new THREE.Vector2(1080, 1350) } }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,1.,1.);}',
  fragmentShader: `uniform vec3 a,b,c,dc,disc;uniform float at,soft,halo,rays,turn,many,px;uniform vec2 size;varying vec2 u;${HASH}
  void main(){float g=dots(gl_FragCoord.xy,px)-.5;float y=clamp(u.y+g*.16,0.,1.);vec3 k=y<at?mix(c,b,smoothstep(0.,1.,y/at)):mix(b,a,smoothstep(0.,1.,(y-at)/(1.-at)));
  vec2 p=(u-disc.xy)*vec2(size.x/size.y,1.);float d=length(p);if(rays>0.){float w=abs(fract(atan(p.y,p.x)/6.28318*many+turn)-.5)*2.;float r=smoothstep(.46,.54,w)*rays*(1.-smoothstep(.1,1.25,d));r=clamp(r+g*1.6*r*(1.-r),0.,1.);k=mix(k,dc,r);}
  float h=halo*pow(max(0.,1.-d/(disc.z*3.2+.001)),2.);h=clamp(h+g*1.6*h*(1.-h),0.,1.);k=mix(k,dc,h);if(disc.z>0.)k=mix(k,dc,1.-smoothstep(disc.z-soft,disc.z+soft,d+g*soft*1.4));gl_FragColor=vec4(k,1.);}` });
export function paintSky({ inks, at = 0.45, disc = [0, 0, 0], ink: dc = '#fff', soft = 0.0015, halo = 0, rays = 0, turn = 0, many = 9 }) {
  const u = sky.uniforms; u.a.value = col(inks[0]); u.b.value = col(inks[1]); u.c.value = col(inks[2]); u.at.value = at; u.disc.value.set(...disc); u.dc.value = col(dc); u.soft.value = soft; u.halo.value = halo; u.rays.value = rays; u.turn.value = turn; u.many.value = many;
}
/** The last step: ink on paper. A cream margin, the grain of the stone, and dots where the ink did not take. */
export const print = new THREE.ShaderMaterial({ depthTest: false, uniforms: { t: { value: null }, n: { value: 1 }, over: { value: null }, size: { value: new THREE.Vector2() }, margin: { value: 34 }, black: { value: 0 }, paper: { value: col('#efe3c8') }, k: { value: 1 } }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}',
  fragmentShader: `uniform sampler2D t,over;uniform float n,margin,black,k;uniform vec2 size;uniform vec3 paper;varying vec2 u;${HASH}
  float smooth_(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
  void main(){vec2 p=u*size/k;vec3 c=texture2D(t,u).rgb/n;vec4 o=texture2D(over,u);c=c*(1.-o.a)+o.rgb;c*=1.-black;
  float a=smooth_(p*.9),b=smooth_(p*.21+7.),d=smooth_(p*vec2(.03,.05)+3.),h=hash(floor(p*1.6));
  c+=(a-.5)*.035+(b-.5)*.022+(h-.5)*.03;c=mix(c,paper,.05*smoothstep(.8,.97,a*.6+h*.4));c*=.985+.03*d;
  vec2 e=min(p,size/k-p)-margin-(a-.5)*1.6;float in_=smoothstep(-.6,.6,min(e.x,e.y));vec3 q=paper*(.965+.05*d)+(a-.5)*.03+(h-.5)*.02;
  gl_FragColor=vec4(mix(q,c,in_),1.);}` });
