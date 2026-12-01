// Modelos 3D feitos no código (sem arquivos externos): personagens, fachadas
// de loja, prédios, objetos de rua, carros, céu, nuvens e serra.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Look } from '../world/art/characters';
import type { FillerBuilding, Prop } from './layout';
import { asphaltTexture, bannerTexture, brickTexture, plasterTexture, roofTileTexture, signTexture, stripeTexture } from './textures';

// --- Materiais ----------------------------------------------------------------------

const matCache = new Map<string, THREE.MeshStandardMaterial>();
const shared = new Set<THREE.Material>();

/** Material compartilhado por cor (menos memória e menos trocas de estado). */
export function mat(color: string, roughness = 0.85, metalness = 0): THREE.MeshStandardMaterial {
  const key = `${color}|${roughness}|${metalness}`;
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness, metalness });
    matCache.set(key, m);
    shared.add(m);
  }
  return m;
}

/** Material guardado em cache e nunca descartado (reaproveitado entre cenas). */
export function sharedMat<M extends THREE.Material>(key: string, make: () => M): M {
  let m = extraCache.get(key) as M | undefined;
  if (!m) {
    m = make();
    extraCache.set(key, m);
    shared.add(m);
  }
  return m;
}
const extraCache = new Map<string, THREE.Material>();

function texMat(key: string, map: THREE.Texture, roughness = 0.9, color = '#ffffff'): THREE.MeshStandardMaterial {
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ map, roughness, color });
    matCache.set(key, m);
    shared.add(m);
  }
  return m;
}

// Vidro sem reflexo de ambiente: pouco metal e um leve brilho próprio, senão fica preto.
export const glassMat = new THREE.MeshStandardMaterial({ color: '#6f8fae', roughness: 0.18, metalness: 0.15, emissive: new THREE.Color('#1c2a3a') });
/** Janelas acendem à noite: um material só, alterado pelo ciclo do dia. */
export const windowMat = new THREE.MeshStandardMaterial({ color: '#5d7896', roughness: 0.2, metalness: 0.15, emissive: new THREE.Color('#141e2b') });
export const lampMat = new THREE.MeshBasicMaterial({ color: '#9ca3af' });
const headlightMat = new THREE.MeshBasicMaterial({ color: '#fef9c3' });
for (const m of [glassMat, windowMat, lampMat, headlightMat]) shared.add(m);

export function setNightLights(on: boolean) {
  windowMat.emissive.set(on ? '#f3c66b' : '#141e2b');
  windowMat.emissiveIntensity = on ? 0.9 : 1;
  glassMat.emissive.set(on ? '#5a4520' : '#1c2a3a');
  lampMat.color.set(on ? '#fff3b0' : '#d1d5db');
}

// --- Geometria ---------------------------------------------------------------------

/** Caixa com UV em metros (a textura repete a cada `unit` metros). */
export function boxUV(w: number, h: number, d: number, unit = 2): THREE.BoxGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  // ordem das faces: +x, -x, +y, -y, +z, -z (4 vértices cada)
  const spans: [number, number][] = [
    [d, h],
    [d, h],
    [w, d],
    [w, d],
    [w, h],
    [w, h],
  ];
  for (let f = 0; f < 6; f++)
    for (let v = 0; v < 4; v++) {
      const i = f * 4 + v;
      uv.setXY(i, uv.getX(i) * (spans[f][0] / unit), uv.getY(i) * (spans[f][1] / unit));
    }
  uv.needsUpdate = true;
  return g;
}

function mesh(geo: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0, shadow = true): THREE.Mesh {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = shadow;
  m.receiveShadow = true;
  return m;
}

const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);

/**
 * Junta a geometria parada (prédios, calçadas, objetos) em poucas malhas, uma
 * por material: muito menos chamadas de desenho para a placa de vídeo.
 */
export class StaticBatch {
  private parts = new Map<THREE.Material, { geos: THREE.BufferGeometry[]; cast: boolean }>();

  add(obj: THREE.Object3D) {
    obj.updateMatrixWorld(true);
    obj.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || Array.isArray(m.material)) return;
      const g = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(m.matrixWorld);
      if (!g.getAttribute('uv')) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * 2), 2));
      for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
      const entry = this.parts.get(m.material) ?? { geos: [], cast: false };
      entry.geos.push(g);
      entry.cast = entry.cast || m.castShadow;
      this.parts.set(m.material, entry);
    });
  }

  build(): THREE.Group {
    const out = new THREE.Group();
    for (const [material, { geos, cast }] of this.parts) {
      const merged = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
      if (!merged) continue;
      const mm = new THREE.Mesh(merged, material);
      mm.castShadow = cast;
      mm.receiveShadow = true;
      out.add(mm);
      if (geos.length > 1) geos.forEach((g) => g.dispose());
    }
    this.parts.clear();
    return out;
  }
}

// --- Personagens ------------------------------------------------------------------

/** Poses de quem está parado (sentado, trabalhando, comemorando...). */
export type CharPose = 'stand' | 'sit' | 'sitrelax' | 'work' | 'cheer' | 'sad' | 'talk' | 'lift';

export interface Character {
  root: THREE.Group;
  /** Avança a animação: speed = 0 parado, 1 andando, 2 correndo. */
  animate: (dt: number, speed: number) => void;
  setPose: (pose: CharPose) => void;
  readonly pose: CharPose;
}

const capsule = (r: number, len: number) => new THREE.CapsuleGeometry(r, len, 4, 10);

export function makeCharacter(look: Look, scale = 1): Character {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const skin = mat(look.skin, 0.6);
  const shirt = mat(look.shirt, 0.85);
  const pants = mat(look.pants, 0.9);
  const hair = mat(look.hairColor, 0.75);
  const shoe = mat('#1c1917', 0.5);
  const fem = look.gender === 'feminino';
  const hipY = 0.88;

  body.add(mesh(box(0.33, 0.16, 0.2), pants, 0, hipY, 0));
  const legs = [-1, 1].map((side) => {
    const thigh = new THREE.Group();
    thigh.position.set(side * 0.095, hipY - 0.02, 0);
    thigh.add(mesh(capsule(0.075, 0.3), pants, 0, -0.2, 0));
    const knee = new THREE.Group();
    knee.position.y = -0.41;
    knee.add(mesh(capsule(0.062, 0.3), pants, 0, -0.19, 0));
    knee.add(mesh(box(0.11, 0.08, 0.25), shoe, 0, -0.42, 0.045));
    thigh.add(knee);
    body.add(thigh);
    return { thigh, knee };
  });
  if (look.skirt) body.add(mesh(new THREE.CylinderGeometry(0.17, 0.28, 0.38, 14), pants, 0, hipY - 0.14, 0));

  const chest = mesh(new THREE.CylinderGeometry(0.19, 0.155, 0.5, 12), shirt, 0, hipY + 0.32, 0);
  chest.scale.z = 0.62;
  body.add(chest);
  const shoulders = mesh(capsule(0.09, 0.3), shirt, 0, hipY + 0.55, 0);
  shoulders.rotation.z = Math.PI / 2;
  shoulders.scale.set(1, 1, 0.75);
  body.add(shoulders);
  if (look.style === 'social') body.add(mesh(box(0.06, 0.34, 0.02), mat('#7f1d1d', 0.6), 0, hipY + 0.36, 0.105, false));
  body.add(mesh(new THREE.CylinderGeometry(0.05, 0.056, 0.1, 10), skin, 0, hipY + 0.66, 0));

  const head = new THREE.Group();
  head.position.set(0, hipY + 0.8, 0);
  const skull = mesh(new THREE.SphereGeometry(0.115, 18, 14), skin);
  skull.scale.set(0.95, 1.1, 1);
  head.add(skull);
  head.add(mesh(box(0.035, 0.05, 0.05), skin, 0, -0.01, 0.112, false));
  const eye = mat('#1c1917', 0.4);
  for (const s of [-1, 1]) {
    head.add(mesh(new THREE.SphereGeometry(0.016, 8, 6), eye, s * 0.042, 0.025, 0.103, false));
    head.add(mesh(new THREE.SphereGeometry(0.028, 8, 6), skin, s * 0.112, 0, 0, false));
  }
  if (look.hairStyle !== 'careca') {
    const cap = mesh(new THREE.SphereGeometry(0.123, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), hair);
    cap.scale.set(0.98, 1.12, 1.04);
    cap.position.y = 0.012;
    cap.rotation.x = -0.25;
    head.add(cap);
    if (look.hairStyle === 'longo' || (fem && look.hairStyle !== 'curto' && look.hairStyle !== 'moicano' && look.hairStyle !== 'coque'))
      head.add(mesh(box(0.22, 0.3, 0.08), hair, 0, -0.1, -0.09));
    if (look.hairStyle === 'coque') head.add(mesh(new THREE.SphereGeometry(0.06, 10, 8), hair, 0, 0.08, -0.12));
    if (look.hairStyle === 'cacheado') {
      const curls = mesh(new THREE.IcosahedronGeometry(0.15, 1), hair, 0, 0.05, -0.01);
      curls.scale.set(1, 0.85, 1);
      head.add(curls);
    }
    if (look.hairStyle === 'moicano') head.add(mesh(box(0.05, 0.1, 0.22), hair, 0, 0.13, -0.01));
  }
  if (look.beard) {
    const beard = mesh(new THREE.SphereGeometry(0.118, 16, 10, 0, Math.PI * 2, Math.PI * 0.58, Math.PI * 0.32), hair);
    beard.scale.set(0.96, 1.1, 1.02);
    head.add(beard);
  }
  if (look.glasses) {
    const frame = mat('#111827', 0.4);
    for (const s of [-1, 1]) head.add(mesh(new THREE.TorusGeometry(0.03, 0.006, 6, 14), frame, s * 0.045, 0.025, 0.118, false));
    head.add(mesh(box(0.03, 0.006, 0.006), frame, 0, 0.028, 0.12, false));
  }
  body.add(head);

  const arms = [-1, 1].map((side) => {
    const upper = new THREE.Group();
    upper.position.set(side * 0.235, hipY + 0.55, 0);
    upper.rotation.z = side * 0.06;
    upper.add(mesh(capsule(0.048, 0.22), shirt, 0, -0.14, 0));
    const elbow = new THREE.Group();
    elbow.position.y = -0.29;
    elbow.add(mesh(capsule(0.042, 0.2), look.style === 'social' ? shirt : skin, 0, -0.13, 0));
    elbow.add(mesh(new THREE.SphereGeometry(0.045, 10, 8), skin, 0, -0.29, 0));
    upper.add(elbow);
    body.add(upper);
    return { upper, elbow };
  });
  if (look.accessory === 'briefcase') arms[1].elbow.add(mesh(box(0.08, 0.26, 0.36), mat('#5b3a1e', 0.6), 0, -0.42, 0));
  if (look.accessory === 'box') {
    const crate = mesh(box(0.42, 0.3, 0.32), mat('#c08a4a', 0.85), 0, hipY + 0.28, 0.28);
    body.add(crate);
  }
  if (look.accessory === 'camera') arms[1].elbow.add(mesh(box(0.14, 0.1, 0.16), mat('#111827', 0.5, 0.3), 0, -0.36, 0.06));
  if (look.apron) {
    const apron = mesh(box(0.3, 0.5, 0.02), mat(look.apron, 0.85), 0, hipY + 0.08, 0.13, false);
    body.add(apron);
  }
  root.scale.setScalar(scale);

  let phase = 0;
  let idle = Math.random() * 10;
  let pose: CharPose = 'stand';
  const ease = (o: { rotation: THREE.Euler }, x: number, k: number) => (o.rotation.x += (x - o.rotation.x) * k);
  /** Parado numa pose: braços, pernas e tronco vão suavemente para a posição. */
  const holdPose = (dt: number) => {
    const k = Math.min(1, dt * 9);
    let thigh = 0;
    let knee = 0.05;
    let upper: [number, number] = [0, 0];
    let elbow: [number, number] = [-0.12, -0.12];
    let bodyY = Math.sin(idle * 2) * 0.004;
    let lean = 0;
    let nod = 0;
    switch (pose) {
      case 'sit':
      case 'sitrelax':
        thigh = -1.5;
        knee = 1.5;
        bodyY = -0.4;
        if (pose === 'sit') {
          // digitando
          upper = [-0.55 + Math.sin(idle * 9) * 0.04, -0.55 - Math.sin(idle * 9) * 0.04];
          elbow = [-0.85, -0.85];
        } else {
          upper = [-0.2, -0.2];
          elbow = [-0.4, -0.4];
        }
        break;
      case 'work':
        upper = [-0.65 + Math.sin(idle * 6) * 0.08, -0.65 - Math.sin(idle * 6) * 0.08];
        elbow = [-0.8, -0.8];
        lean = 0.06;
        break;
      case 'cheer':
        upper = [-2.9, -2.9];
        elbow = [-0.15, -0.15];
        bodyY = Math.abs(Math.sin(idle * 7)) * 0.09;
        break;
      case 'lift':
        thigh = -1.5;
        knee = 1.5;
        bodyY = -0.4;
        upper = [-2.6 + Math.sin(idle * 3) * 0.35, -2.6 + Math.sin(idle * 3) * 0.35];
        elbow = [-0.4, -0.4];
        break;
      case 'sad':
        lean = 0.16;
        nod = 0.4;
        upper = [0.08, 0.08];
        break;
      case 'talk':
        upper = [-0.15, -0.9 + Math.sin(idle * 5) * 0.3];
        elbow = [-0.2, -0.7];
        nod = Math.sin(idle * 4) * 0.06;
        break;
    }
    for (const l of legs) {
      ease(l.thigh, thigh, k);
      ease(l.knee, knee, k);
    }
    arms.forEach((a, i) => {
      ease(a.upper, upper[i], k);
      ease(a.elbow, elbow[i], k);
    });
    body.rotation.x += (lean - body.rotation.x) * k;
    head.rotation.x += (nod - head.rotation.x) * k;
    body.position.y += (bodyY - body.position.y) * Math.min(1, dt * 12);
  };
  return {
    root,
    get pose() {
      return pose;
    },
    setPose: (p) => {
      pose = p;
    },
    animate: (dt, speed) => {
      if (speed <= 0 && pose !== 'stand') {
        idle += dt;
        holdPose(dt);
        return;
      }
      if (head.rotation.x) head.rotation.x *= Math.max(0, 1 - dt * 8);
      const run = speed > 1.5;
      if (speed > 0) phase += dt * (run ? 10.5 : 7.2);
      idle += dt;
      const k = Math.min(1, speed);
      const amp = (run ? 0.9 : 0.55) * k;
      const s = Math.sin(phase);
      const c = Math.cos(phase);
      legs[0].thigh.rotation.x = -s * amp;
      legs[1].thigh.rotation.x = s * amp;
      legs[0].knee.rotation.x = Math.max(0, c) * amp * 1.4 + 0.05;
      legs[1].knee.rotation.x = Math.max(0, -c) * amp * 1.4 + 0.05;
      arms[0].upper.rotation.x = s * amp * 0.85;
      arms[1].upper.rotation.x = -s * amp * 0.85;
      const bend = run ? -1.2 : speed > 0 ? -0.3 : -0.12;
      arms[0].elbow.rotation.x += (bend - arms[0].elbow.rotation.x) * Math.min(1, dt * 10);
      arms[1].elbow.rotation.x += (bend - arms[1].elbow.rotation.x) * Math.min(1, dt * 10);
      body.rotation.x += ((run ? 0.14 : speed > 0 ? 0.03 : 0) - body.rotation.x) * Math.min(1, dt * 8);
      body.position.y = speed > 0 ? Math.abs(s) * (run ? 0.06 : 0.035) : Math.sin(idle * 2) * 0.004;
    },
  };
}

// --- Letreiros e textos --------------------------------------------------------------

export function textTexture(text: string, opts: { bg?: string; color?: string; font?: number; padding?: number } = {}): { texture: THREE.CanvasTexture; aspect: number } {
  const font = opts.font ?? 48;
  const pad = opts.padding ?? 18;
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d');
  const fontCss = `700 ${font}px "Plus Jakarta Sans Variable", system-ui, sans-serif`;
  let width = 256;
  if (ctx) {
    ctx.font = fontCss;
    width = Math.ceil(ctx.measureText(text).width) + pad * 2;
  }
  c.width = Math.max(64, width);
  c.height = font + pad * 2;
  if (ctx) {
    if (opts.bg) {
      ctx.fillStyle = opts.bg;
      ctx.beginPath();
      ctx.roundRect(0, 0, c.width, c.height, c.height / 2.4);
      ctx.fill();
    }
    ctx.font = fontCss;
    ctx.fillStyle = opts.color ?? '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, c.width / 2, c.height / 2 + 2);
  }
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return { texture, aspect: c.width / c.height };
}

/** Texto que sempre olha para a câmera (nome de prédio, "+R$ 120"...). */
export function labelSprite(text: string, height: number, opts: { bg?: string; color?: string; depthTest?: boolean } = {}): THREE.Sprite {
  const { texture, aspect } = textTexture(text, { bg: opts.bg ?? 'rgba(15,11,36,0.82)', color: opts.color });
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: opts.depthTest ?? false, transparent: true }));
  sprite.scale.set(height * aspect, height, 1);
  sprite.renderOrder = 10;
  return sprite;
}

export function disposeObject(obj: THREE.Object3D) {
  obj.traverse((o) => {
    const m = o as THREE.Mesh;
    m.geometry?.dispose();
    const material = m.material as THREE.Material | THREE.Material[] | undefined;
    const list = Array.isArray(material) ? material : material ? [material] : [];
    for (const mt of list) {
      if (shared.has(mt)) continue;
      const map = (mt as THREE.MeshBasicMaterial).map;
      // texturas de letreiro ficam em cache (textures.ts) e são reaproveitadas
      if (map && !map.userData.cached) map.dispose();
      mt.dispose();
    }
  });
}

// --- Fachadas ------------------------------------------------------------------------

export interface FacadeOpts {
  w: number;
  d: number;
  h: number;
  floors: number;
  facing: 1 | -1;
  style: 'brick' | 'plaster' | 'glass' | 'stone';
  color: string;
  sign?: string;
  signBg?: string;
  signFg?: string;
  serifSign?: boolean;
  awning?: [string, string];
  /** Colunas na entrada (prefeitura, banco). */
  columns?: boolean;
  /** Porta de enrolar fechada (ponto comercial vazio). */
  closed?: boolean;
}

function wallMaterial(style: FacadeOpts['style'], color: string): THREE.MeshStandardMaterial {
  if (style === 'brick') return texMat(`brick-${color}`, brickTexture(color), 0.92);
  if (style === 'glass') return mat('#5b7088', 0.2, 0.5);
  if (style === 'stone') return texMat(`stone-${color}`, plasterTexture(color), 0.75);
  return texMat(`plaster-${color}`, plasterTexture(color), 0.9);
}

function cachedSignPlane(text: string, bg: string, fg: string, serif: boolean, maxW: number, height: number): THREE.Mesh {
  const { texture, aspect } = signTexture(text, bg, fg, serif);
  texture.userData.cached = true;
  const sw = Math.min(maxW, height * aspect);
  return mesh(new THREE.PlaneGeometry(sw, sw / aspect), new THREE.MeshStandardMaterial({ map: texture, roughness: 0.6 }), 0, 0, 0, false);
}

/** Prédio comercial com vitrine, porta, letreiro, toldo e janelas nos andares de cima. */
export function makeFacadeBuilding(o: FacadeOpts): THREE.Group {
  const g = new THREE.Group();
  const f = o.facing;
  const front = (o.d / 2) * f;
  const wall = wallMaterial(o.style, o.color);
  g.add(mesh(boxUV(o.w, o.h, o.d, 2), wall, 0, o.h / 2, 0));
  // cornija e friso entre o térreo e o andar de cima
  const trim = mat(o.style === 'brick' ? '#d6cfc4' : '#57534e', 0.8);
  g.add(mesh(box(o.w + 0.16, 0.32, 0.4), trim, 0, o.h - 0.1, front + 0.1 * f));
  if (o.h > 4.5) g.add(mesh(box(o.w + 0.1, 0.16, 0.3), trim, 0, 4.0, front + 0.08 * f));
  // térreo: base escura, vitrines e porta
  const ground = new THREE.Group();
  ground.position.z = front + 0.02 * f;
  const frame = mat('#1f2937', 0.5, 0.3);
  const inner = o.w - 0.6;
  if (o.closed) {
    ground.add(mesh(box(inner, 2.9, 0.08), mat('#9ca3af', 0.5, 0.6), 0, 1.45, 0, false));
    for (let y = 0.2; y < 2.9; y += 0.18) ground.add(mesh(box(inner, 0.02, 0.1), mat('#6b7280', 0.5, 0.6), 0, y, 0, false));
  } else if (o.style === 'glass') {
    ground.add(mesh(box(inner, 3.0, 0.06), glassMat, 0, 1.5, 0, false));
  } else {
    ground.add(mesh(box(inner, 0.5, 0.12), frame, 0, 0.25, 0, false));
    const doorW = 1.2;
    const paneW = (inner - doorW - 0.3) / 2;
    if (paneW > 0.4)
      for (const s of [-1, 1]) {
        ground.add(mesh(box(paneW, 2.3, 0.05), glassMat, s * (doorW / 2 + 0.15 + paneW / 2), 1.65, 0, false));
        ground.add(mesh(box(paneW + 0.1, 0.08, 0.14), frame, s * (doorW / 2 + 0.15 + paneW / 2), 2.84, 0, false));
      }
    ground.add(mesh(box(doorW, 2.45, 0.06), mat('#3b2a20', 0.6), 0, 1.22, 0, false));
    ground.add(mesh(box(doorW * 0.7, 1.4, 0.07), glassMat, 0, 1.45, 0, false));
  }
  if (o.columns) {
    for (const s of [-1, 1]) ground.add(mesh(new THREE.CylinderGeometry(0.28, 0.3, 3.2, 12), mat('#f5f5f4', 0.6), s * Math.min(inner / 2 - 0.6, 2.4), 1.6, 0.9 * f));
    ground.add(mesh(box(Math.min(inner, 6.4), 0.35, 1.4), mat('#f5f5f4', 0.6), 0, 3.35, 0.7 * f));
  }
  g.add(ground);
  // letreiro acima da vitrine
  if (o.sign) {
    const plane = cachedSignPlane(o.sign, o.signBg ?? '#111827', o.signFg ?? '#f5d27a', !!o.serifSign, o.w - 0.8, 0.78);
    plane.position.set(0, o.awning && !o.closed ? 3.55 : 3.25, front + 0.09 * f);
    if (f === -1) plane.rotation.y = Math.PI;
    g.add(plane);
  }
  // toldo listrado inclinado
  if (o.awning && !o.closed) {
    const stripe = stripeTexture(o.awning[0], o.awning[1]);
    const aw = Math.min(o.w - 0.7, 7.5);
    const awMat = texMat(`awning-${o.awning.join('-')}`, stripe, 0.85);
    const top = mesh(boxUV(aw, 0.05, 1.7, 1), awMat, 0, 2.95, front + 0.8 * f);
    top.rotation.x = 0.38 * f;
    g.add(top);
    g.add(mesh(boxUV(aw, 0.28, 0.04, 1), awMat, 0, 2.6, front + 1.6 * f, false));
  }
  // janelas dos andares de cima
  const cols = Math.max(1, Math.floor(o.w / 2.8));
  const sill = mat(o.style === 'brick' ? '#e7e1d6' : '#78716c', 0.8);
  if (o.style !== 'glass')
    for (let fl = 1; fl < o.floors; fl++) {
      const y = 4.2 + (fl - 1) * 3.4 + 1.5;
      for (let c = 0; c < cols; c++) {
        const x = -o.w / 2 + (o.w / cols) * (c + 0.5);
        g.add(mesh(box(1.15, 1.6, 0.06), windowMat, x, y, front + 0.03 * f, false));
        g.add(mesh(box(1.35, 0.1, 0.22), sill, x, y - 0.85, front + 0.1 * f, false));
        g.add(mesh(box(1.35, 0.1, 0.12), sill, x, y + 0.85, front + 0.06 * f, false));
      }
    }
  else {
    for (let y = 3.7; y < o.h - 2.6; y += 3.4) g.add(mesh(box(o.w - 0.2, 2.6, 0.05), windowMat, 0, y + 1.2, front + 0.03 * f, false));
    for (let x = -o.w / 2 + 1.5; x < o.w / 2 - 0.5; x += 2.5) g.add(mesh(box(0.12, o.h - 3.6, 0.12), mat('#cbd5e1', 0.4, 0.6), x, (o.h + 3.4) / 2, front + 0.06 * f, false));
  }
  // equipamentos no telhado
  if (o.w > 7 && o.floors < 4) g.add(mesh(box(1.2, 0.8, 1), mat('#9ca3af', 0.6, 0.3), o.w / 4, o.h + 0.4, -o.d / 4));
  return g;
}

/** Loja da avenida a partir dos dados da planta. */
export function makeShop(f: FillerBuilding): THREE.Group {
  const g = makeFacadeBuilding({
    w: f.w,
    d: f.d,
    h: f.h,
    floors: f.floors ?? 1,
    facing: f.facing,
    style: f.style ?? 'plaster',
    color: f.color,
    sign: f.sign,
    signBg: f.style === 'brick' ? '#111827' : '#1e293b',
    signFg: f.style === 'brick' ? '#f5d27a' : '#ffffff',
    serifSign: (f.sign?.length ?? 0) % 3 === 0,
    awning: f.awning,
  });
  g.position.set(f.x, 0, f.z);
  return g;
}

/** Casa simples dos bairros (reboco + telhado de telha). */
export function makeHouse(f: FillerBuilding): THREE.Group {
  const g = new THREE.Group();
  g.add(mesh(boxUV(f.w, f.h, f.d, 2), wallMaterial('plaster', f.color), 0, f.h / 2, 0));
  const roof = mesh(new THREE.ConeGeometry(Math.max(f.w, f.d) * 0.74, 2, 4), texMat(`roof-${f.roof}`, roofTileTexture(f.roof), 0.85), 0, f.h + 1, 0);
  roof.rotation.y = Math.PI / 4;
  roof.scale.set(f.w / Math.max(f.w, f.d), 1, f.d / Math.max(f.w, f.d));
  g.add(roof);
  const front = (f.d / 2 + 0.02) * f.facing;
  g.add(mesh(box(1.0, 2.1, 0.06), mat('#7c4a2d', 0.7), -f.w / 4, 1.05, front, false));
  g.add(mesh(box(1.2, 1.0, 0.06), windowMat, f.w / 4, 1.7, front, false));
  g.position.set(f.x, 0, f.z);
  return g;
}

/** Galpão de logística com telhado em duas águas e portas de carga. */
export function makeWarehouse(f: FillerBuilding): THREE.Group {
  const g = new THREE.Group();
  const wall = f.color.startsWith('#9f') ? texMat(`brick-${f.color}`, brickTexture(f.color), 0.92) : mat(f.color, 0.7, 0.2);
  g.add(mesh(boxUV(f.w, f.h, f.d, 2), wall, 0, f.h / 2, 0));
  const shape = new THREE.Shape();
  shape.moveTo(-f.w / 2 - 0.2, 0);
  shape.lineTo(0, 2.6);
  shape.lineTo(f.w / 2 + 0.2, 0);
  shape.lineTo(-f.w / 2 - 0.2, 0);
  const roof = new THREE.ExtrudeGeometry(shape, { depth: f.d + 0.4, bevelEnabled: false });
  roof.translate(0, 0, -(f.d + 0.4) / 2);
  g.add(mesh(roof, mat('#475569', 0.5, 0.4), 0, f.h, 0));
  const front = (f.d / 2 + 0.03) * f.facing;
  for (let i = -1; i <= 1; i++) {
    g.add(mesh(box(3.2, 3.6, 0.08), mat('#9ca3af', 0.45, 0.6), i * 5, 1.8, front, false));
    g.add(mesh(box(3.6, 0.3, 0.3), mat('#facc15', 0.6), i * 5, 3.8, front + 0.1 * f.facing, false));
  }
  g.position.set(f.x, 0, f.z);
  return g;
}

/** Serviços públicos e comércio grande (escola, hospital, mercado, posto, igreja). */
export function makePublicBuilding(f: FillerBuilding): THREE.Group {
  if (f.kind === 'gas') {
    const g = new THREE.Group();
    g.add(mesh(boxUV(f.w * 0.45, 4, f.d * 0.6, 2), wallMaterial('plaster', '#f1f5f9'), -f.w * 0.25, 2, f.d * 0.15));
    const canopyY = 5.2;
    g.add(mesh(box(f.w * 0.55, 0.6, f.d * 0.7), mat('#16a34a', 0.5), f.w * 0.2, canopyY, 0));
    for (const x of [-1, 1]) g.add(mesh(new THREE.CylinderGeometry(0.2, 0.2, canopyY, 10), mat('#e5e7eb', 0.5, 0.4), f.w * 0.2 + x * f.w * 0.18, canopyY / 2, 0));
    for (const x of [-1, 1]) g.add(mesh(box(0.7, 1.5, 0.5), mat('#dc2626', 0.5), f.w * 0.2 + x * f.w * 0.09, 0.75, 0));
    const sign = cachedSignPlane(f.label ?? 'Posto', '#16a34a', '#ffffff', false, f.w * 0.5, 0.9);
    sign.position.set(f.w * 0.2, canopyY, f.facing * (f.d * 0.35 + 0.02));
    if (f.facing === -1) sign.rotation.y = Math.PI;
    g.add(sign);
    g.position.set(f.x, 0, f.z);
    return g;
  }
  const g = makeFacadeBuilding({
    w: f.w,
    d: f.d,
    h: f.h,
    floors: Math.max(1, Math.round(f.h / 3.4)),
    facing: f.facing,
    style: f.kind === 'market' ? 'plaster' : 'stone',
    color: f.color,
    sign: f.label,
    signBg: f.kind === 'hospital' ? '#dc2626' : f.kind === 'school' ? '#1e3a8a' : f.kind === 'market' ? '#b91c1c' : '#334155',
    signFg: '#ffffff',
    columns: f.kind === 'school' || f.kind === 'church',
    awning: f.kind === 'market' ? ['#b91c1c', '#fef2f2'] : undefined,
  });
  if (f.kind === 'church') {
    g.add(mesh(boxUV(3, 6, 3, 2), wallMaterial('stone', '#fafaf9'), 0, f.h + 3, 0));
    const spire = mesh(new THREE.ConeGeometry(2.1, 3.5, 4), mat('#78716c', 0.7), 0, f.h + 7.7, 0);
    spire.rotation.y = Math.PI / 4;
    g.add(spire);
  }
  g.position.set(f.x, 0, f.z);
  return g;
}

/** Faixa de "Aluga-se" para ponto comercial ou terreno vazio. */
export function makeBanner(title: string, subtitle: string, w: number): THREE.Mesh {
  const tex = bannerTexture(title, subtitle);
  tex.userData.cached = true;
  const bw = Math.min(w - 0.6, 6);
  return mesh(new THREE.PlaneGeometry(bw, bw / 2), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 }), 0, 0, 0, false);
}

/** Outdoor (painel de propaganda) sobre dois postes, virado para a rua. */
export function makeBillboard(text: string, bg: string, fg: string, w: number, facing: 1 | -1): THREE.Group {
  const g = new THREE.Group();
  const steel = mat('#4b5563', 0.5, 0.6);
  for (const s of [-1, 1]) g.add(mesh(new THREE.CylinderGeometry(0.16, 0.2, 5.2, 10), steel, s * (w / 2 - 1.2), 2.6, 0));
  g.add(mesh(box(w, 3.2, 0.3), mat('#1f2937', 0.6, 0.3), 0, 6.4, 0));
  const plane = cachedSignPlane(text, bg, fg, false, w - 0.4, 2.2);
  plane.position.set(0, 6.4, 0.17 * facing);
  if (facing === -1) plane.rotation.y = Math.PI;
  g.add(plane);
  g.add(mesh(box(w + 0.2, 0.12, 0.6), steel, 0, 4.75, 0.15 * facing, false));
  return g;
}

// --- Objetos de rua ----------------------------------------------------------------------

export function makeProp(p: Prop): THREE.Group {
  const g = new THREE.Group();
  switch (p.kind) {
    case 'tree': {
      g.add(mesh(new THREE.CylinderGeometry(0.14, 0.22, 2.6, 7), mat('#6b4a2f', 0.9), 0, 1.3, 0));
      const leaf = mat(['#3f7d3a', '#4d8c3f', '#5a9e46'][Math.floor(Math.abs(p.x * 7 + p.z * 3)) % 3], 0.8);
      g.add(mesh(new THREE.IcosahedronGeometry(1.5, 1), leaf, 0, 3.4, 0));
      g.add(mesh(new THREE.IcosahedronGeometry(1.1, 1), leaf, 0.7, 2.9, 0.3));
      g.add(mesh(new THREE.IcosahedronGeometry(1.0, 1), leaf, -0.6, 3.1, -0.4));
      g.add(mesh(box(1.3, 0.05, 1.3), mat('#44403c', 0.7, 0.4), 0, 0.02, 0, false));
      break;
    }
    case 'lamp': {
      const pole = mat('#2f3640', 0.4, 0.6);
      g.add(mesh(new THREE.CylinderGeometry(0.07, 0.1, 5.2, 8), pole, 0, 2.6, 0));
      // o braço aponta para +z local (para a rua, com a rotação da planta)
      g.add(mesh(box(0.08, 0.08, 1.1), pole, 0, 5.15, 0.5));
      g.add(mesh(box(0.34, 0.12, 0.5), pole, 0, 5.1, 1.0));
      g.add(mesh(box(0.28, 0.04, 0.42), lampMat, 0, 5.03, 1.0, false));
      break;
    }
    case 'bench': {
      const wood = mat('#8b5a2b', 0.8);
      const iron = mat('#1f2937', 0.5, 0.5);
      for (let i = 0; i < 3; i++) g.add(mesh(box(1.7, 0.05, 0.12), wood, 0, 0.48, -0.14 + i * 0.14));
      for (let i = 0; i < 2; i++) g.add(mesh(box(1.7, 0.1, 0.04), wood, 0, 0.72 + i * 0.16, -0.24));
      for (const s of [-1, 1]) g.add(mesh(box(0.06, 0.48, 0.45), iron, s * 0.75, 0.24, -0.05));
      break;
    }
    case 'bin':
      g.add(mesh(new THREE.CylinderGeometry(0.28, 0.24, 0.85, 12), mat('#14532d', 0.6, 0.3), 0, 0.42, 0));
      g.add(mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.06, 12), mat('#1f2937', 0.5, 0.4), 0, 0.88, 0));
      break;
    case 'hydrant':
      g.add(mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.65, 10), mat('#dc2626', 0.5, 0.2), 0, 0.33, 0));
      g.add(mesh(new THREE.SphereGeometry(0.15, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat('#dc2626', 0.5, 0.2), 0, 0.65, 0));
      g.add(mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.42, 8).rotateZ(Math.PI / 2), mat('#b91c1c', 0.5, 0.2), 0, 0.45, 0));
      break;
    case 'stand': {
      g.add(mesh(box(1.4, 0.8, 0.6), mat('#7c4a2d', 0.8), 0, 0.4, 0));
      const fruit = ['#ef4444', '#f59e0b', '#84cc16', '#f97316'];
      for (let i = 0; i < 4; i++) g.add(mesh(box(0.32, 0.14, 0.5), mat(fruit[i], 0.7), -0.5 + i * 0.33, 0.87, 0));
      g.add(mesh(box(1.5, 0.05, 0.8), mat('#c81e1e', 0.8), 0, 1.6, 0));
      for (const s of [-1, 1]) g.add(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.8, 6), mat('#4b5563', 0.5), s * 0.7, 1.2, 0));
      break;
    }
    case 'planter':
      g.add(mesh(box(1.0, 0.45, 0.5), mat('#78716c', 0.8), 0, 0.22, 0));
      g.add(mesh(new THREE.IcosahedronGeometry(0.42, 1), mat('#4d8c3f', 0.8), 0, 0.62, 0));
      break;
    case 'atm':
      g.add(mesh(box(0.7, 1.6, 0.5), mat('#1e3a8a', 0.4, 0.3), 0, 0.8, 0));
      g.add(mesh(box(0.5, 0.35, 0.02), mat('#22c55e', 0.3), 0, 1.15, 0.26, false));
      break;
  }
  return g;
}

// --- Carros --------------------------------------------------------------------------

export function makeCar(color: string): { root: THREE.Group; lights: THREE.Mesh[] } {
  const g = new THREE.Group();
  const paint = mat(color, 0.35, 0.45);
  g.add(mesh(box(1.86, 0.62, 4.3), paint, 0, 0.62, 0));
  const cabin = mesh(new THREE.CylinderGeometry(0.62, 0.92, 0.62, 4, 1), paint, 0, 1.22, -0.15);
  cabin.rotation.y = Math.PI / 4;
  cabin.scale.set(1.36, 1, 2.0);
  g.add(cabin);
  const win = mesh(new THREE.CylinderGeometry(0.6, 0.9, 0.5, 4, 1), glassMat, 0, 1.24, -0.15, false);
  win.rotation.y = Math.PI / 4;
  win.scale.set(1.39, 1, 2.03);
  g.add(win);
  g.add(mesh(box(1.9, 0.2, 0.25), mat('#d1d5db', 0.3, 0.8), 0, 0.42, 2.17, false));
  g.add(mesh(box(1.9, 0.2, 0.25), mat('#d1d5db', 0.3, 0.8), 0, 0.42, -2.17, false));
  const wheel = new THREE.CylinderGeometry(0.36, 0.36, 0.26, 14).rotateZ(Math.PI / 2);
  const hub = new THREE.CylinderGeometry(0.2, 0.2, 0.27, 10).rotateZ(Math.PI / 2);
  for (const [x, z] of [
    [-0.88, 1.35],
    [0.88, 1.35],
    [-0.88, -1.35],
    [0.88, -1.35],
  ]) {
    g.add(mesh(wheel, mat('#111111', 0.8), x, 0.36, z));
    g.add(mesh(hub, mat('#9ca3af', 0.3, 0.8), x, 0.36, z, false));
  }
  const lights = [mesh(box(0.42, 0.16, 0.05), headlightMat, -0.6, 0.72, 2.16, false), mesh(box(0.42, 0.16, 0.05), headlightMat, 0.6, 0.72, 2.16, false)];
  g.add(...lights);
  const tail = mat('#b91c1c', 0.4);
  g.add(mesh(box(0.4, 0.14, 0.05), tail, -0.62, 0.72, -2.16, false), mesh(box(0.4, 0.14, 0.05), tail, 0.62, 0.72, -2.16, false));
  return { root: g, lights };
}

// --- Céu, nuvens e paisagem -----------------------------------------------------------------

export function makeSkyDome(): { mesh: THREE.Mesh; set: (top: string, horizon: string, sunDir: THREE.Vector3, sunVisible: number) => void } {
  const uniforms = {
    top: { value: new THREE.Color('#3b7dd8') },
    horizon: { value: new THREE.Color('#cfe3f4') },
    sunDir: { value: new THREE.Vector3(0, 1, 0) },
    sunVisible: { value: 1 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: `
      varying vec3 vWorld;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `
      uniform vec3 top;
      uniform vec3 horizon;
      uniform vec3 sunDir;
      uniform float sunVisible;
      varying vec3 vWorld;
      void main() {
        vec3 dir = normalize(vWorld - cameraPosition);
        float h = clamp(dir.y, 0.0, 1.0);
        vec3 col = mix(horizon, top, pow(h, 0.55));
        if (dir.y < 0.0) col = mix(horizon, horizon * 0.7, clamp(-dir.y * 4.0, 0.0, 1.0));
        float d = max(dot(dir, normalize(sunDir)), 0.0);
        col += vec3(1.0, 0.92, 0.75) * (pow(d, 900.0) * 3.0 + pow(d, 14.0) * 0.22) * sunVisible;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(600, 32, 16), material);
  dome.frustumCulled = false;
  dome.renderOrder = -1;
  shared.add(material);
  return {
    mesh: dome,
    set: (top, horizon, sunDir, sunVisible) => {
      uniforms.top.value.set(top).convertSRGBToLinear();
      uniforms.horizon.value.set(horizon).convertSRGBToLinear();
      uniforms.sunDir.value.copy(sunDir);
      uniforms.sunVisible.value = sunVisible;
    },
  };
}

/** Nuvens em blocos fofos, juntas numa malha só (giram devagar com o vento). */
export function makeClouds(rand: () => number): { group: THREE.Group; material: THREE.MeshStandardMaterial } {
  const geos: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 26; i++) {
    const a = rand() * Math.PI * 2;
    const r = 160 + rand() * 260;
    const cx = Math.cos(a) * r;
    const cz = Math.sin(a) * r;
    const cy = 80 + rand() * 50;
    const n = 5 + Math.floor(rand() * 5);
    for (let k = 0; k < n; k++) {
      const s = 7 + rand() * 9;
      const g = new THREE.IcosahedronGeometry(1, 2);
      g.scale(s * (1.2 + rand() * 0.6), s * (0.55 + rand() * 0.25), s);
      g.translate(cx + (k - n / 2) * s * 0.9, cy + rand() * s * 0.4, cz + (rand() - 0.5) * s);
      geos.push(g);
    }
  }
  const merged = mergeGeometries(geos, false)!;
  geos.forEach((g) => g.dispose());
  const material = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0.35, fog: false });
  shared.add(material);
  const group = new THREE.Group();
  group.add(new THREE.Mesh(merged, material));
  return { group, material };
}

/** Morros da serra em volta da cidade (mata e encostas de terra vermelha). */
export function makeHills(radius: number, rand: () => number): THREE.Group {
  const batch = new StaticBatch();
  const greens = ['#3f7d3a', '#4d8c3f', '#2f6b34', '#5a9446'];
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * Math.PI * 2 + rand() * 0.1;
    const r = radius + rand() * 60;
    const h = 30 + rand() * 60;
    const hill = new THREE.Mesh(new THREE.ConeGeometry(36 + rand() * 30, h, 7, 2), mat(greens[i % greens.length], 0.95));
    hill.position.set(Math.cos(a) * r, h / 2 - 2, Math.sin(a) * r);
    hill.rotation.y = rand() * Math.PI;
    batch.add(hill);
    if (rand() < 0.35) {
      const s = new THREE.Mesh(new THREE.ConeGeometry(16 + rand() * 10, h * 0.45, 6), mat('#a0522d', 0.95));
      s.position.set(Math.cos(a) * (r - 24), h * 0.2, Math.sin(a) * (r - 24));
      batch.add(s);
    }
  }
  const g = batch.build();
  g.traverse((o) => ((o as THREE.Mesh).castShadow = false));
  return g;
}

/** Caixa-d'água da cidade (marco comum em cidades do interior). */
export function makeWaterTower(): THREE.Group {
  const g = new THREE.Group();
  const steel = mat('#cbd5e1', 0.4, 0.6);
  for (const [x, z] of [
    [-1.6, -1.6],
    [1.6, -1.6],
    [-1.6, 1.6],
    [1.6, 1.6],
  ])
    g.add(mesh(new THREE.CylinderGeometry(0.15, 0.2, 14, 8), steel, x, 7, z));
  g.add(mesh(new THREE.CylinderGeometry(3, 3, 3.6, 18), steel, 0, 15.6, 0));
  g.add(mesh(new THREE.ConeGeometry(3.1, 1.6, 18), steel, 0, 18.2, 0));
  return g;
}

export function asphaltMaterial(): THREE.MeshStandardMaterial {
  return texMat('asphalt', asphaltTexture(), 0.95);
}

export function texturedMaterial(key: string, map: THREE.Texture, roughness = 0.9): THREE.MeshStandardMaterial {
  return texMat(key, map, roughness);
}
