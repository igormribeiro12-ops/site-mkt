// Móveis e equipamentos do escritório em 3D, feitos no código (sem arquivos
// externos). Cada modelo tem o centro da área ocupada no chão (y = 0) e a
// frente virada para +z (para a rua), como na arte 2D. A cadeira de quem
// trabalha fica no tile da frente, onde o personagem senta.

import * as THREE from 'three';
import { getFurniture } from '../game/furniture';
import { TILE } from './officeLayout';
import { glassMat, lampMat, mat, sharedMat, windowMat } from './models';
import { screenTexture, signTexture, stripeTexture, whiteboardTexture } from './textures';

const B = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const C = (rt: number, rb: number, h: number, seg = 14) => new THREE.CylinderGeometry(rt, rb, h, seg);

function part(g: THREE.Object3D, geo: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0, cast = true): THREE.Mesh {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = cast;
  m.receiveShadow = true;
  g.add(m);
  return m;
}

/** Material com brilho próprio (telas, neon, luzes). */
function glow(key: string, map: THREE.Texture | null, color = '#ffffff', intensity = 0.9): THREE.MeshStandardMaterial {
  return sharedMat(`glow-${key}`, () => {
    const m = new THREE.MeshStandardMaterial({ color, roughness: 0.4, emissive: new THREE.Color(color), emissiveIntensity: intensity });
    if (map) {
      m.map = map;
      m.emissiveMap = map;
      m.color.set('#ffffff');
      m.emissive.set('#ffffff');
    }
    return m;
  });
}

const darkWood = () => mat('#5b3b22', 0.8);
const metal = () => mat('#9ca3af', 0.35, 0.7);
const darkMetal = () => mat('#374151', 0.45, 0.6);
const white = () => mat('#f1f5f9', 0.6);

/** Cadeira de escritório (assento a 0,47 m), com o encosto para +z. */
export function officeChair(color: string): THREE.Group {
  const g = new THREE.Group();
  const fabric = mat(color, 0.85);
  part(g, B(0.5, 0.08, 0.48), fabric, 0, 0.47, 0);
  part(g, B(0.48, 0.55, 0.07), fabric, 0, 0.8, 0.24);
  part(g, C(0.03, 0.03, 0.36, 8), darkMetal(), 0, 0.27, 0);
  for (let i = 0; i < 5; i++) {
    const leg = part(g, B(0.04, 0.03, 0.3), darkMetal(), 0, 0.06, 0, false);
    leg.rotation.y = (i / 5) * Math.PI * 2;
    leg.translateZ(0.15);
  }
  return g;
}

function simpleChair(color: string): THREE.Group {
  const g = new THREE.Group();
  const m = mat(color, 0.8);
  part(g, B(0.44, 0.06, 0.44), m, 0, 0.46, 0);
  part(g, B(0.44, 0.5, 0.05), m, 0, 0.74, 0.2);
  for (const [x, z] of [
    [-0.19, -0.19],
    [0.19, -0.19],
    [-0.19, 0.19],
    [0.19, 0.19],
  ])
    part(g, B(0.04, 0.46, 0.04), darkMetal(), x, 0.23, z, false);
  return g;
}

function desk(g: THREE.Group, w: number, top: THREE.Material, legs: THREE.Material, d = 0.85, h = 0.76) {
  part(g, B(w, 0.06, d), top, 0, h, 0);
  for (const sx of [-1, 1]) part(g, B(0.06, h, d - 0.1), legs, sx * (w / 2 - 0.06), h / 2, 0);
  part(g, B(w - 0.2, 0.4, 0.04), legs, 0, h - 0.25, -d / 2 + 0.05, false);
}

function monitor(g: THREE.Group, accent: string, x: number, z: number) {
  part(g, B(0.06, 0.25, 0.06), darkMetal(), x, 0.9, z - 0.02);
  part(g, B(0.66, 0.42, 0.04), mat('#111827', 0.4), x, 1.15, z);
  const screen = part(g, new THREE.PlaneGeometry(0.6, 0.36), glow(`desk-${accent}`, screenTexture('desk', accent), '#ffffff', 0.75), x, 1.15, z + 0.021, false);
  screen.receiveShadow = false;
  part(g, B(0.5, 0.02, 0.16), mat('#1f2937', 0.5), x, 0.8, z + 0.25, false);
}

/** Prateleira aberta com produtos coloridos. */
function shelf(g: THREE.Group, w: number, h: number, d: number, frame: THREE.Material, colors: string[], levels = 3, seed = 1) {
  part(g, B(w, h, 0.05), frame, 0, h / 2, -d / 2 + 0.025);
  for (const sx of [-1, 1]) part(g, B(0.05, h, d), frame, sx * (w / 2 - 0.025), h / 2, 0);
  let k = seed;
  for (let i = 0; i < levels; i++) {
    const y = 0.12 + (i * (h - 0.2)) / levels;
    part(g, B(w - 0.1, 0.04, d - 0.04), frame, 0, y, 0, false);
    for (let x = -w / 2 + 0.16; x < w / 2 - 0.12; x += 0.17) {
      k = (k * 9301 + 49297) % 233280;
      const ph = 0.14 + (k % 5) * 0.03;
      part(g, B(0.12, ph, d * 0.55), mat(colors[k % colors.length], 0.7), x, y + 0.02 + ph / 2, 0.02, false);
    }
  }
}

/** Vaso com planta (folhagem arredondada). */
function pottedPlant(g: THREE.Group, x = 0, z = 0, size = 1) {
  part(g, C(0.2 * size, 0.15 * size, 0.38 * size), mat('#c2703d', 0.8), x, 0.19 * size, z);
  const leaf = mat('#3f8a3a', 0.8);
  part(g, new THREE.IcosahedronGeometry(0.32 * size, 1), leaf, x, 0.62 * size, z);
  part(g, new THREE.IcosahedronGeometry(0.24 * size, 1), mat('#4f9e45', 0.8), x + 0.14 * size, 0.82 * size, z + 0.05);
  part(g, new THREE.IcosahedronGeometry(0.2 * size, 1), leaf, x - 0.12 * size, 0.88 * size, z - 0.06);
}

function bottlesRow(g: THREE.Group, w: number, y: number, z: number, colors: string[]) {
  let i = 0;
  for (let x = -w / 2 + 0.1; x < w / 2 - 0.05; x += 0.13) part(g, C(0.04, 0.045, 0.22, 8), mat(colors[i++ % colors.length], 0.4), x, y + 0.11, z, false);
}

/** Cria o modelo 3D de um móvel. accent = cor principal da marca. */
export function makeFurniture(type: string, accent: string, companyName = ''): THREE.Group {
  const def = getFurniture(type);
  const W = (def?.w ?? 1) * TILE;
  const D = (def?.h ?? 1) * TILE;
  const g = new THREE.Group();
  switch (type) {
    case 'mesa_fundador':
    case 'mesa_trabalho': {
      const founder = type === 'mesa_fundador';
      desk(g, W - 0.25, founder ? mat('#6b4a2f', 0.7) : mat('#e5e7eb', 0.6), founder ? darkWood() : darkMetal());
      monitor(g, accent, founder ? -0.25 : 0, -0.15);
      if (founder) {
        monitor(g, accent, 0.45, -0.18);
        part(g, C(0.05, 0.045, 0.1, 10), mat(accent, 0.5), -0.85, 0.84, 0.15);
        const before = g.children.length;
        pottedPlant(g, 0.95, -0.25, 0.45);
        for (const c of g.children.slice(before)) c.position.y += 0.79;
      } else part(g, B(0.3, 0.02, 0.22), mat('#fef3c7', 0.9), 0.65, 0.8, 0.1, false);
      const chair = officeChair(founder ? accent : '#334155');
      chair.position.set(0, 0, TILE - 0.05);
      g.add(chair);
      break;
    }
    case 'caixa': {
      part(g, B(W - 0.2, 1.0, 0.7), mat('#f8fafc', 0.6), 0, 0.5, 0);
      part(g, B(W - 0.18, 0.06, 0.78), mat('#334155', 0.4), 0, 1.03, 0);
      part(g, B(W - 0.24, 0.55, 0.02), mat(accent, 0.5), 0, 0.55, 0.36, false);
      // caixa registradora e maquininha de cartão
      part(g, B(0.45, 0.22, 0.35), mat('#1f2937', 0.4), -0.5, 1.17, -0.1);
      part(g, new THREE.PlaneGeometry(0.36, 0.14), glow('pos', null, '#22d3ee', 0.8), -0.5, 1.3, -0.06, false).rotation.x = -0.5;
      part(g, B(0.1, 0.03, 0.17), mat('#111827', 0.5), 0.4, 1.08, 0.12, false);
      part(g, B(0.35, 0.05, 0.25), mat('#fbbf24', 0.6), 0.75, 1.08, 0, false);
      break;
    }
    case 'planta':
      pottedPlant(g, 0, 0, 1.1);
      break;
    case 'palmeira': {
      part(g, C(0.26, 0.2, 0.45), mat('#e7e5e4', 0.7), 0, 0.22, 0);
      part(g, C(0.06, 0.09, 1.6, 8), mat('#8b6b4a', 0.9), 0, 1.2, 0);
      const frond = mat('#3f8a3a', 0.8);
      for (let i = 0; i < 7; i++) {
        const f = part(g, B(0.16, 0.03, 0.9), frond, 0, 2.0, 0);
        f.rotation.y = (i / 7) * Math.PI * 2;
        f.rotation.x = 0.55;
        f.translateZ(0.38);
      }
      break;
    }
    case 'tapete': {
      const m = sharedMat(`rug-${accent}`, () => new THREE.MeshStandardMaterial({ map: stripeTexture(accent, '#f5f5f4'), roughness: 1 }));
      part(g, B(W - 0.3, 0.02, D - 0.3), m, 0, 0.011, 0, false);
      part(g, B(W - 0.15, 0.015, D - 0.15), mat('#e7e5e4', 1), 0, 0.008, 0, false);
      break;
    }
    case 'luminaria': {
      part(g, C(0.18, 0.2, 0.05), darkMetal(), 0, 0.025, 0);
      part(g, C(0.02, 0.02, 1.6, 8), darkMetal(), 0, 0.82, 0);
      part(g, C(0.16, 0.26, 0.3, 16, ), mat('#fef3c7', 0.7), 0, 1.7, 0);
      part(g, C(0.15, 0.15, 0.02, 16), lampMat, 0, 1.56, 0, false);
      break;
    }
    case 'sofa': {
      const fabric = mat(accent, 0.95);
      part(g, B(W - 0.25, 0.42, 0.85), fabric, 0, 0.21, 0);
      part(g, B(W - 0.25, 0.5, 0.2), fabric, 0, 0.62, -0.33);
      for (const sx of [-1, 1]) part(g, B(0.18, 0.62, 0.85), fabric, sx * (W / 2 - 0.2), 0.31, 0);
      for (const sx of [-1, 1]) part(g, B(0.75, 0.1, 0.62), mat('#f5f5f4', 0.95), sx * 0.42, 0.47, 0.06, false);
      break;
    }
    case 'cafeteira': {
      part(g, B(0.85, 0.9, 0.6), darkWood(), 0, 0.45, 0);
      part(g, B(0.4, 0.5, 0.36), mat('#1f2937', 0.4, 0.4), -0.1, 1.15, -0.05);
      part(g, B(0.2, 0.08, 0.1), metal(), -0.1, 1.05, 0.15, false);
      for (let i = 0; i < 3; i++) part(g, C(0.045, 0.04, 0.09, 10), white(), 0.22 + (i % 2) * 0.1, 0.95, -0.1 + i * 0.1, false);
      break;
    }
    case 'bebedouro': {
      part(g, B(0.4, 0.95, 0.4), white(), 0, 0.47, 0);
      const jug = new THREE.MeshStandardMaterial({ color: '#7dd3fc', transparent: true, opacity: 0.55, roughness: 0.1 });
      part(g, C(0.16, 0.16, 0.45, 16), sharedMat('jug', () => jug), 0, 1.2, 0);
      part(g, B(0.08, 0.05, 0.06), mat('#2563eb', 0.4), 0, 0.8, 0.21, false);
      break;
    }
    case 'camera': {
      for (let i = 0; i < 3; i++) {
        const leg = part(g, C(0.015, 0.015, 1.45, 6), darkMetal(), 0, 0.7, 0);
        leg.rotation.z = 0.18;
        leg.rotation.y = (i / 3) * Math.PI * 2;
      }
      part(g, B(0.25, 0.16, 0.14), mat('#111827', 0.4), 0, 1.45, 0.02);
      part(g, C(0.05, 0.05, 0.12, 12), mat('#111827', 0.3), 0, 1.45, 0.14).rotation.x = Math.PI / 2;
      const ring = part(g, new THREE.TorusGeometry(0.22, 0.03, 8, 24), lampMat, 0.45, 1.6, 0.02);
      ring.rotation.y = 0;
      part(g, C(0.012, 0.012, 1.55, 6), darkMetal(), 0.45, 0.78, 0);
      break;
    }
    case 'letreiro': {
      const text = companyName ? `${companyName}` : 'ABERTO';
      const { texture, aspect } = signTexture(text, '#0b0620', accent);
      texture.userData.cached = true;
      const w = Math.min(W - 0.2, 1.1 * aspect);
      part(g, B(w + 0.1, 1.1 / 1 + 0.1, 0.1), mat('#111827', 0.5), 0, 1.75, 0);
      part(g, new THREE.PlaneGeometry(w, w / aspect), glow(`neon-${text}-${accent}`, texture, '#ffffff', 1.2), 0, 1.75, 0.051, false);
      for (const sx of [-1, 1]) part(g, C(0.03, 0.03, 1.2, 8), darkMetal(), sx * (w / 2 - 0.1), 0.6, 0);
      break;
    }
    case 'servidor': {
      part(g, B(0.75, 2.0, 0.8), mat('#111827', 0.4, 0.4), 0, 1.0, 0);
      for (let i = 0; i < 8; i++) {
        part(g, B(0.62, 0.16, 0.02), mat('#1f2937', 0.4, 0.3), 0, 0.25 + i * 0.22, 0.41, false);
        part(g, B(0.04, 0.03, 0.01), glow('led-green', null, '#22c55e', 1.4), -0.24 + (i % 3) * 0.06, 0.25 + i * 0.22, 0.425, false);
      }
      break;
    }
    case 'quadro_branco': {
      const board = sharedMat('whiteboard', () => new THREE.MeshStandardMaterial({ map: whiteboardTexture(), roughness: 0.35 }));
      part(g, B(W - 0.3, 1.1, 0.05), board, 0, 1.45, 0);
      part(g, B(W - 0.25, 0.06, 0.1), metal(), 0, 0.88, 0.04);
      for (const sx of [-1, 1]) {
        part(g, C(0.025, 0.025, 1.95, 8), metal(), sx * (W / 2 - 0.25), 0.98, 0);
        part(g, B(0.04, 0.04, 0.6), metal(), sx * (W / 2 - 0.25), 0.03, 0);
      }
      break;
    }
    case 'fogao':
    case 'chapa': {
      part(g, B(W - 0.2, 0.9, 0.85), metal(), 0, 0.45, 0);
      part(g, B(W - 0.24, 0.5, 0.02), mat('#4b5563', 0.4, 0.6), 0, 0.42, 0.43, false);
      if (type === 'fogao') {
        for (let i = 0; i < 4; i++) {
          const x = -0.6 + (i % 2) * 0.5 + Math.floor(i / 2) * 0.7;
          part(g, C(0.14, 0.14, 0.03, 16), mat('#111827', 0.6), x, 0.92, (i % 2 ? 0.15 : -0.15));
        }
        part(g, C(0.18, 0.18, 0.22, 16), metal(), -0.35, 1.04, -0.15);
        part(g, C(0.14, 0.12, 0.12, 16), darkMetal(), 0.55, 0.99, 0.15);
      } else {
        part(g, B(W - 0.5, 0.04, 0.6), mat('#1f2937', 0.3, 0.6), 0, 0.92, 0);
        for (let i = 0; i < 4; i++) {
          part(g, C(0.09, 0.09, 0.05, 14), mat('#7c2d12', 0.8), -0.6 + i * 0.4, 0.96, -0.05);
          part(g, C(0.1, 0.1, 0.02, 14), mat('#fbbf24', 0.8), -0.6 + i * 0.4, 0.99, -0.05, false);
        }
      }
      part(g, B(W - 0.2, 0.3, 0.6), metal(), 0, 2.2, -0.15);
      break;
    }
    case 'mesa_clientes': {
      part(g, C(0.42, 0.42, 0.05, 20), mat('#f8fafc', 0.5), 0, 0.74, 0);
      part(g, C(0.04, 0.05, 0.72, 10), darkMetal(), 0, 0.37, 0);
      part(g, C(0.25, 0.25, 0.03, 16), darkMetal(), 0, 0.015, 0);
      part(g, C(0.06, 0.05, 0.12, 10), mat(accent, 0.5), 0.1, 0.83, 0.05, false);
      part(g, C(0.12, 0.12, 0.015, 16), white(), -0.12, 0.775, -0.05, false);
      const chair = simpleChair('#a16207');
      chair.position.set(-TILE + 0.1, 0, 0);
      chair.rotation.y = -Math.PI / 2;
      g.add(chair);
      break;
    }
    case 'vitrine_doces':
    case 'vitrine_celulares': {
      part(g, B(W - 0.2, 0.75, 0.75), mat(type === 'vitrine_doces' ? '#fde68a' : '#e2e8f0', 0.6), 0, 0.375, 0);
      const pane = sharedMat('showcase-glass', () => new THREE.MeshStandardMaterial({ color: '#dbeafe', transparent: true, opacity: 0.35, roughness: 0.05 }));
      part(g, B(W - 0.24, 0.45, 0.7), pane, 0, 0.98, 0, false);
      part(g, B(W - 0.2, 0.04, 0.75), mat('#1f2937', 0.4), 0, 1.22, 0, false);
      const colors = type === 'vitrine_doces' ? ['#f472b6', '#a16207', '#fbbf24', '#ef4444', '#fef3c7'] : ['#111827', '#1d4ed8', '#e5e7eb', '#a855f7', '#22c55e'];
      for (let i = 0; i < 8; i++) {
        const x = -W / 2 + 0.35 + (i % 4) * ((W - 0.6) / 3);
        const z = i < 4 ? -0.15 : 0.15;
        if (type === 'vitrine_doces') part(g, C(0.12, 0.12, 0.12, 14), mat(colors[i % colors.length], 0.7), x, 0.82, z, false);
        else part(g, B(0.14, 0.02, 0.26), mat(colors[i % colors.length], 0.3), x, 0.78, z, false);
      }
      break;
    }
    case 'elevador': {
      // poço do elevador em inox, portas de correr e indicador de andar
      const steel = mat('#cbd5e1', 0.3, 0.75);
      part(g, B(1.1, 2.9, 1.0), steel, 0, 1.45, -0.05);
      part(g, B(0.98, 2.15, 0.04), mat('#1f2937', 0.6), 0, 1.075, 0.46, false);
      const doors = new THREE.Group();
      doors.name = 'elevator-doors';
      doors.position.set(0, 0, 0.47);
      for (const sx of [-1, 1]) {
        const leaf = part(doors, B(0.46, 2.1, 0.04), mat('#94a3b8', 0.25, 0.8), sx * 0.235, 1.05, 0, false);
        leaf.name = sx < 0 ? 'left' : 'right';
      }
      g.add(doors);
      part(g, B(0.3, 0.14, 0.03), mat('#111827', 0.4), 0, 2.4, 0.46, false);
      part(g, new THREE.PlaneGeometry(0.22, 0.08), glow('elevator-floor', null, '#22c55e', 1.2), 0, 2.4, 0.477, false);
      part(g, B(0.08, 0.18, 0.03), mat('#334155', 0.4), 0.48, 1.2, 0.46, false);
      part(g, C(0.02, 0.02, 0.02, 10), glow('elevator-btn', null, '#facc15', 1.2), 0.48, 1.25, 0.48, false).rotation.x = Math.PI / 2;
      break;
    }
    case 'geladeira':
      part(g, B(0.85, 1.9, 0.75), white(), 0, 0.95, 0);
      part(g, B(0.84, 0.02, 0.02), mat('#cbd5e1', 0.5), 0, 1.25, 0.38, false);
      part(g, B(0.04, 0.5, 0.05), metal(), 0.33, 1.55, 0.4, false);
      part(g, B(0.04, 0.4, 0.05), metal(), 0.33, 0.8, 0.4, false);
      break;
    case 'geladeira_bebidas': {
      part(g, B(0.85, 2.0, 0.75), mat('#dc2626', 0.5), 0, 1.0, 0);
      part(g, B(0.7, 1.5, 0.02), sharedMat('fridge-glass', () => new THREE.MeshStandardMaterial({ color: '#e0f2fe', transparent: true, opacity: 0.4, roughness: 0.05, emissive: new THREE.Color('#bae6fd'), emissiveIntensity: 0.25 })), 0, 1.0, 0.38, false);
      for (let i = 0; i < 4; i++) bottlesRow(g, 0.6, 0.35 + i * 0.36, 0.1, ['#16a34a', '#f97316', '#1d4ed8', '#e11d48', '#facc15']);
      break;
    }
    case 'arara': {
      for (const sx of [-1, 1]) {
        part(g, C(0.025, 0.025, 1.6, 8), metal(), sx * (W / 2 - 0.2), 0.8, 0);
        part(g, B(0.05, 0.04, 0.5), metal(), sx * (W / 2 - 0.2), 0.02, 0);
      }
      part(g, C(0.02, 0.02, W - 0.4, 8), metal(), 0, 1.58, 0).rotation.z = Math.PI / 2;
      const cols = ['#ef4444', '#3b82f6', '#f8fafc', '#111827', '#f59e0b', '#a855f7', '#14b8a6', '#ec4899'];
      for (let i = 0; i < 9; i++) part(g, B(0.08, 0.75, 0.48), mat(cols[i % cols.length], 0.9), -W / 2 + 0.4 + i * ((W - 0.8) / 8), 1.15, 0, false);
      break;
    }
    case 'provador': {
      part(g, B(0.95, 2.1, 0.05), mat('#e7e5e4', 0.8), 0, 1.05, -0.45);
      for (const sx of [-1, 1]) part(g, B(0.05, 2.1, 0.95), mat('#e7e5e4', 0.8), sx * 0.47, 1.05, 0);
      part(g, B(0.9, 1.8, 0.04), mat('#7c3aed', 0.95), 0, 1.0, 0.45);
      part(g, B(1.0, 0.06, 1.0), darkWood(), 0, 2.13, 0);
      break;
    }
    case 'manequim': {
      part(g, C(0.2, 0.22, 0.05, 16), darkMetal(), 0, 0.025, 0);
      part(g, C(0.02, 0.02, 0.7, 8), metal(), 0, 0.4, 0);
      part(g, C(0.14, 0.3, 0.75, 14), mat(accent, 0.9), 0, 1.0, 0);
      part(g, C(0.17, 0.13, 0.45, 14), mat(accent, 0.9), 0, 1.55, 0);
      part(g, new THREE.SphereGeometry(0.11, 14, 10), mat('#e7e5e4', 0.5), 0, 1.95, 0);
      break;
    }
    case 'espelho': {
      part(g, B(0.75, 1.9, 0.06), mat('#a16207', 0.6), 0, 1.0, -0.1);
      part(g, new THREE.PlaneGeometry(0.62, 1.75), sharedMat('mirror', () => new THREE.MeshStandardMaterial({ color: '#dbeafe', roughness: 0.05, metalness: 0.2, emissive: new THREE.Color('#9fb6cf'), emissiveIntensity: 0.35 })), 0, 1.0, -0.065, false);
      part(g, B(0.5, 0.04, 0.4), mat('#a16207', 0.6), 0, 0.02, 0.05);
      break;
    }
    case 'cadeira_salao':
    case 'cadeira_barbeiro': {
      const leather = mat(type === 'cadeira_barbeiro' ? '#7f1d1d' : '#111827', 0.5);
      part(g, C(0.25, 0.3, 0.06, 16), metal(), 0, 0.03, 0);
      part(g, C(0.06, 0.06, 0.4, 10), metal(), 0, 0.22, 0);
      part(g, B(0.6, 0.14, 0.55), leather, 0, 0.47, 0);
      part(g, B(0.6, 0.7, 0.12), leather, 0, 0.88, 0.25);
      if (type === 'cadeira_barbeiro') part(g, B(0.35, 0.18, 0.08), leather, 0, 1.33, 0.29);
      for (const sx of [-1, 1]) part(g, B(0.08, 0.06, 0.5), metal(), sx * 0.32, 0.66, 0.02);
      part(g, B(0.45, 0.05, 0.25), metal(), 0, 0.12, -0.38);
      break;
    }
    case 'lavatorio': {
      part(g, B(0.8, 0.85, 0.5), white(), 0, 0.42, -0.25);
      part(g, new THREE.SphereGeometry(0.28, 16, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), white(), 0, 0.95, -0.25).rotation.x = Math.PI;
      part(g, C(0.02, 0.02, 0.3, 8), metal(), 0, 1.15, -0.45);
      part(g, B(0.55, 0.12, 0.5), mat('#111827', 0.5), 0, 0.5, 0.25);
      break;
    }
    case 'estante_cosmeticos':
      shelf(g, W - 0.2, 1.8, 0.45, mat('#f5f5f4', 0.6), ['#f472b6', '#fbbf24', '#a78bfa', '#f8fafc', '#14b8a6'], 4, 3);
      g.children.forEach((c) => (c.position.z -= 0.15));
      break;
    case 'carteira': {
      part(g, B(0.7, 0.04, 0.45), mat('#d6a96a', 0.7), 0, 0.72, -0.3);
      part(g, B(0.04, 0.72, 0.04), darkMetal(), 0.3, 0.36, -0.3);
      const chair = simpleChair('#1d4ed8');
      chair.position.set(0, 0, 0.12);
      g.add(chair);
      break;
    }
    case 'estante_livros':
      shelf(g, W - 0.2, 2.0, 0.4, darkWood(), ['#b91c1c', '#1d4ed8', '#15803d', '#a16207', '#7c3aed', '#f8fafc'], 5, 7);
      g.children.forEach((c) => (c.position.z -= 0.2));
      break;
    case 'projetor': {
      part(g, C(0.02, 0.02, 1.1, 8), darkMetal(), 0, 0.55, 0);
      part(g, B(0.4, 0.04, 0.4), darkMetal(), 0, 0.02, 0);
      part(g, B(0.38, 0.14, 0.32), mat('#e5e7eb', 0.5), 0, 1.16, 0);
      part(g, C(0.05, 0.05, 0.05, 12), glow('lens', null, '#e0f2fe', 1), 0, 1.16, 0.18, false).rotation.x = Math.PI / 2;
      break;
    }
    case 'gondola':
    case 'prateleira_racao':
    case 'estante_pecas': {
      const colors =
        type === 'gondola'
          ? ['#ef4444', '#facc15', '#22c55e', '#3b82f6', '#f97316', '#f8fafc']
          : type === 'prateleira_racao'
            ? ['#a16207', '#dc2626', '#15803d', '#1d4ed8', '#fbbf24']
            : ['#6b7280', '#d97706', '#1f2937', '#64748b'];
      shelf(g, W - 0.2, type === 'gondola' ? 1.55 : 1.9, 0.6, type === 'estante_pecas' ? darkMetal() : mat('#e5e7eb', 0.5, 0.2), colors, 4, type.length);
      g.children.forEach((c) => (c.position.z -= 0.1));
      break;
    }
    case 'cesto_ofertas': {
      part(g, C(0.42, 0.35, 0.6, 16, ), mat('#cbd5e1', 0.4, 0.5), 0, 0.3, 0);
      for (let i = 0; i < 6; i++) part(g, B(0.18, 0.1, 0.14), mat(['#ef4444', '#facc15', '#22c55e', '#3b82f6'][i % 4], 0.7), Math.cos(i) * 0.2, 0.63, Math.sin(i) * 0.2, false);
      const { texture, aspect } = signTexture('OFERTA', '#dc2626', '#ffffff');
      texture.userData.cached = true;
      part(g, C(0.015, 0.015, 0.7, 6), metal(), 0, 0.95, 0);
      part(g, new THREE.PlaneGeometry(0.6, 0.6 / aspect), sharedMat('oferta', () => new THREE.MeshStandardMaterial({ map: texture })), 0, 1.35, 0.01, false);
      break;
    }
    case 'bancada': {
      desk(g, W - 0.2, mat('#78716c', 0.7), darkMetal(), 0.85, 0.9);
      part(g, B(0.5, 0.06, 0.35), mat('#1d4ed8', 0.6), -0.4, 0.96, 0, false);
      part(g, B(0.25, 0.12, 0.2), mat('#111827', 0.5), 0.35, 0.99, -0.1, false);
      part(g, C(0.02, 0.02, 0.5, 8), darkMetal(), 0.75, 1.15, -0.25);
      part(g, C(0.12, 0.1, 0.1, 12), lampMat, 0.75, 1.4, -0.15, false);
      break;
    }
    case 'painel_ferramentas': {
      part(g, B(1.0, 1.3, 0.04), mat('#d6a96a', 0.8), 0, 1.35, -0.4);
      const tools = ['#dc2626', '#1f2937', '#f59e0b', '#2563eb', '#6b7280'];
      for (let i = 0; i < 7; i++) part(g, B(0.06, 0.25 + (i % 3) * 0.08, 0.04), mat(tools[i % tools.length], 0.5), -0.4 + i * 0.13, 1.4 + (i % 2) * 0.2, -0.37, false);
      part(g, B(0.9, 0.85, 0.45), mat('#dc2626', 0.5, 0.3), 0, 0.42, -0.15);
      break;
    }
    case 'fliperama': {
      part(g, B(0.7, 1.8, 0.7), mat('#4c1d95', 0.5), 0, 0.9, -0.05);
      const scr = part(g, new THREE.PlaneGeometry(0.55, 0.45), glow('arcade', screenTexture('arcade', accent), '#ffffff', 1), 0, 1.35, 0.31, false);
      scr.rotation.x = -0.15;
      part(g, B(0.7, 0.08, 0.3), mat('#1f2937', 0.4), 0, 1.0, 0.35);
      part(g, C(0.03, 0.03, 0.1, 8), mat('#dc2626', 0.4), -0.15, 1.08, 0.38, false);
      part(g, B(0.7, 0.2, 0.7), glow(`marquee-${accent}`, null, accent, 0.8), 0, 1.9, -0.05, false);
      break;
    }
    case 'sinuca': {
      part(g, B(W - 0.25, 0.18, D - 0.35), mat('#6b3b1f', 0.6), 0, 0.78, 0);
      part(g, B(W - 0.45, 0.02, D - 0.55), mat('#166534', 1), 0, 0.875, 0, false);
      for (const [x, z] of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ])
        part(g, B(0.12, 0.7, 0.12), mat('#4a2a14', 0.7), x * (W / 2 - 0.3), 0.35, z * (D / 2 - 0.3));
      const balls = ['#f8fafc', '#facc15', '#dc2626', '#1d4ed8', '#111827'];
      balls.forEach((c, i) => part(g, new THREE.SphereGeometry(0.03, 10, 8), mat(c, 0.3), -0.4 + i * 0.18, 0.91, (i % 2) * 0.12, false));
      break;
    }
    case 'caixa_som':
      for (const sx of [-1, 1]) {
        part(g, B(0.38, 1.1, 0.4), mat('#111827', 0.6), sx * 0.22, 0.55, 0);
        part(g, C(0.12, 0.12, 0.02, 16), mat('#374151', 0.4), sx * 0.22, 0.75, 0.21, false).rotation.x = Math.PI / 2;
        part(g, C(0.07, 0.07, 0.02, 16), mat('#374151', 0.4), sx * 0.22, 0.38, 0.21, false).rotation.x = Math.PI / 2;
      }
      break;
    case 'poste_barbeiro': {
      const stripes = sharedMat('barber', () => {
        const t = stripeTexture('#dc2626', '#f8fafc').clone();
        t.needsUpdate = true;
        t.rotation = 0.5;
        t.repeat.set(2, 2);
        return new THREE.MeshStandardMaterial({ map: t, roughness: 0.3 });
      });
      part(g, C(0.12, 0.12, 1.1, 16), stripes, 0, 1.0, 0);
      part(g, C(0.15, 0.15, 0.1, 16), metal(), 0, 0.42, 0);
      part(g, C(0.15, 0.15, 0.1, 16), metal(), 0, 1.6, 0);
      part(g, new THREE.SphereGeometry(0.12, 12, 8), metal(), 0, 1.7, 0);
      part(g, C(0.03, 0.03, 0.4, 8), metal(), 0, 0.2, 0);
      break;
    }
    case 'banho_tosa': {
      part(g, B(0.9, 0.8, 0.7), white(), -0.55, 0.4, 0);
      part(g, B(0.75, 0.3, 0.55), mat('#bae6fd', 0.2), -0.55, 0.81, 0, false);
      part(g, B(0.95, 0.06, 0.7), mat('#64748b', 0.4, 0.4), 0.55, 0.85, 0);
      for (const sx of [-1, 1]) part(g, B(0.05, 0.85, 0.05), metal(), 0.55 + sx * 0.4, 0.42, 0);
      part(g, B(0.4, 0.25, 0.22), mat('#fef3c7', 0.9), 0.55, 1.0, 0);
      break;
    }
    case 'casinha_pet': {
      part(g, B(0.8, 0.6, 0.8), mat('#b45309', 0.8), 0, 0.3, 0);
      const roof = part(g, C(0.01, 0.65, 0.4, 4), mat('#7f1d1d', 0.8), 0, 0.8, 0);
      roof.rotation.y = Math.PI / 4;
      part(g, B(0.3, 0.38, 0.02), mat('#1c1917', 0.9), 0, 0.2, 0.41, false);
      break;
    }
    case 'esteira': {
      part(g, B(0.7, 0.18, 1.1), mat('#1f2937', 0.5), 0, 0.09, 0);
      part(g, B(0.56, 0.02, 1.0), mat('#111827', 0.9), 0, 0.19, 0, false);
      for (const sx of [-1, 1]) part(g, B(0.05, 1.2, 0.05), metal(), sx * 0.32, 0.65, -0.45);
      part(g, B(0.7, 0.25, 0.12), mat('#111827', 0.4), 0, 1.25, -0.45);
      part(g, new THREE.PlaneGeometry(0.3, 0.14), glow('tread', null, '#22d3ee', 1), 0, 1.28, -0.388, false);
      break;
    }
    case 'supino': {
      part(g, B(0.4, 0.08, 1.3), mat('#111827', 0.5), 0, 0.45, 0.1);
      part(g, B(0.08, 0.42, 0.08), metal(), 0, 0.21, 0.55);
      part(g, B(0.08, 0.42, 0.08), metal(), 0, 0.21, -0.35);
      for (const sx of [-1, 1]) part(g, B(0.06, 1.2, 0.06), metal(), sx * 0.55, 0.6, -0.45);
      part(g, C(0.02, 0.02, 1.8, 8), metal(), 0, 1.15, -0.45).rotation.z = Math.PI / 2;
      for (const sx of [-1, 1]) part(g, C(0.22, 0.22, 0.08, 18), mat('#1f2937', 0.6), sx * 0.75, 1.15, -0.45).rotation.z = Math.PI / 2;
      break;
    }
    case 'rack_halteres': {
      part(g, B(W - 0.3, 0.06, 0.45), darkMetal(), 0, 0.5, 0);
      part(g, B(W - 0.3, 0.06, 0.45), darkMetal(), 0, 0.85, -0.05);
      for (const sx of [-1, 1]) part(g, B(0.06, 0.9, 0.45), darkMetal(), sx * (W / 2 - 0.2), 0.45, 0);
      for (let i = 0; i < 6; i++)
        for (const y of [0.58, 0.93]) {
          const x = -W / 2 + 0.45 + i * ((W - 0.9) / 5);
          part(g, C(0.015, 0.015, 0.3, 6), metal(), x, y, 0).rotation.x = Math.PI / 2;
          for (const sz of [-1, 1]) part(g, C(0.05 + i * 0.006, 0.05 + i * 0.006, 0.06, 10), mat('#111827', 0.6), x, y, sz * 0.12).rotation.x = Math.PI / 2;
        }
      break;
    }
    default:
      part(g, B(W - 0.2, 0.9, D - 0.2), mat(accent, 0.7), 0, 0.45, 0);
  }
  g.userData.type = type;
  return g;
}

/** Fantasma do móvel no modo construir: verde se cabe, vermelho se não. */
export function ghostMaterial(ok: boolean): THREE.MeshBasicMaterial {
  return sharedMat(`ghost-${ok}`, () => new THREE.MeshBasicMaterial({ color: ok ? '#4ade80' : '#f87171', transparent: true, opacity: 0.45, depthWrite: false }));
}

/** Altura do assento e pose de quem usa o móvel sentado. */
export function seatInfo(type: string): { y: number; pose: 'sitrelax' | 'sit' | 'lift' | 'walk' } {
  switch (type) {
    case 'esteira':
      return { y: 0.2, pose: 'walk' };
    case 'supino':
      return { y: 0.1, pose: 'lift' };
    case 'cadeira_salao':
    case 'cadeira_barbeiro':
      return { y: 0.08, pose: 'sitrelax' };
    case 'carteira':
      return { y: 0, pose: 'sit' };
    default:
      return { y: 0, pose: 'sitrelax' };
  }
}

export { glassMat, windowMat };
