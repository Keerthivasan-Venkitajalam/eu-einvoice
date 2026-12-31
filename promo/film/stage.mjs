// The camera and the press. Every picture is the average of a few, with the moment and the edge of each dot slightly moved.
import * as THREE from 'three';
import { SCENES } from './lines.mjs';
import { all, paintSky, print, sky } from './press.mjs';
import { build } from './scenes.mjs';
const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.LinearSRGBColorSpace; THREE.ColorManagement.enabled = false; document.body.append(renderer.domElement);
const gl = renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info'); window.gpu = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : '?';
await Promise.all(['40px Lime', '40px LimeX', '400 40px Jost', '700 40px Jost', '400 40px JostX', '700 40px JostX', '40px Mono', '40px MonoX', '600 40px Inter'].map((f) => document.fonts.load(f, 'aČșł')));
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), sky), ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), board = new THREE.Scene(); quad.frustumCulled = false; board.add(quad);
const add = new THREE.ShaderMaterial({ uniforms: { t: { value: null } }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: 'uniform sampler2D t;varying vec2 u;void main(){gl_FragColor=texture2D(t,u);}', blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, depthTest: false, depthWrite: false });
const over = document.createElement('canvas'), c2 = over.getContext('2d'), overTex = new THREE.CanvasTexture(over); overTex.colorSpace = THREE.NoColorSpace; overTex.premultiplyAlpha = true; overTex.generateMipmaps = false; overTex.minFilter = THREE.LinearFilter;
let one, sum, wide = 0;
const pass = (m, to, clear) => { quad.material = m; renderer.setRenderTarget(to); renderer.autoClear = clear; renderer.render(board, ortho); };
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; }, q = new THREE.Vector3();
function draw({ steps, width = 1080, samples = 6 }) {
  const height = Math.round(width * 1.25), k = width / 1080;
  if (wide !== width) { wide = width; renderer.setSize(width, height, false); one?.dispose(); sum?.dispose(); one = new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, samples: 4 }); sum = new THREE.WebGLRenderTarget(width, height, { type: THREE.FloatType, depthBuffer: false }); overTex.dispose(); Object.assign(over, { width, height }); }
  all.px.value = 1.25 * k; sky.uniforms.size.value.set(width, height);
  renderer.setRenderTarget(sum); renderer.setClearColor('#000', 0); renderer.clear();
  const each = Math.max(1, Math.round(samples / steps.length)); let i = 0, L;
  for (const T of steps) {
    const s = SCENES.findLast((x) => T >= x.start) ?? SCENES[0], part = parts[s.id]; for (const id in parts) parts[id].root.visible = id === s.id;
    L = part.place(T - s.start, T); L.s = s; L.t = T - s.start; L.part = part;
    all.sun.value.set(...(L.sun ?? [-0.4, 0.7, 0.6])).normalize(); all.haze.value.setStyle(L.haze ?? '#000', THREE.LinearSRGBColorSpace); all.reach.value.set(...(L.reach ?? [1e4, 2e4])); all.foot.value.set(...(L.foot ?? [0, -1e4, -1e4, 0])); paintSky(L.sky);
    camera.aspect = width / height; camera.fov = L.cam.fov ?? 38; camera.near = L.cam.near ?? 0.05; camera.far = 900; camera.position.set(...L.cam.eye); camera.up.set(Math.sin(L.cam.roll ?? 0), Math.cos(L.cam.roll ?? 0), L.cam.up ?? 0); camera.lookAt(...L.cam.look); camera.updateMatrixWorld();
    part.root.traverse((o) => { if (o.faces) o.quaternion.copy(camera.quaternion); });
    for (let j = 0; j < each; j++) { i++; camera.setViewOffset(width, height, halton(i, 2) - 0.5 + (L.cam.shift?.[0] ?? 0) * width, halton(i, 3) - 0.5 + (L.cam.shift?.[1] ?? 0) * height, width, height); camera.updateProjectionMatrix(); pass(sky, one, true); renderer.autoClear = false; renderer.render(scene, camera); add.uniforms.t.value = one.texture; pass(add, sum, false); }
  }
  camera.setViewOffset(width, height, (L.cam.shift?.[0] ?? 0) * width, (L.cam.shift?.[1] ?? 0) * height, width, height); camera.updateProjectionMatrix();
  c2.setTransform(1, 0, 0, 1, 0, 0); c2.clearRect(0, 0, width, height); c2.scale(k, k); c2.globalAlpha = 1;
  L.part.over?.(c2, L.t, (x, y, z) => { q.set(x, y, z).project(camera); return [(q.x + 1) * 540, (1 - q.y) * 675]; }); overTex.needsUpdate = true;
  const u = print.uniforms; u.t.value = sum.texture; u.n.value = i; u.over.value = overTex; u.size.value.set(width, height); u.k.value = k; u.black.value = L.black ?? 0; u.margin.value = L.margin ?? 34; pass(print, null, true);
  return renderer.domElement;
}
let parts = {}; const [made, later] = await build(scene, (T, width) => { const c = document.createElement('canvas'); const src = draw({ steps: [T], width, samples: 6 }); Object.assign(c, { width: src.width, height: src.height }); c.getContext('2d').drawImage(src, 0, 0); return c; });
parts = made; for (const f of later) f();
window.render = async (o) => draw(o).toDataURL('image/jpeg', 0.96);
window.ready = true;
