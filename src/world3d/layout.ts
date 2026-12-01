// Planta da cidade 3D (dados puros, sem gráficos), em metros.
//
// A organização segue o padrão de uma cidade média do sudeste do Pará: uma
// avenida principal com o comércio em fachadas coladas, calçadas largas com
// meio-fio, ruas transversais, bairros residenciais, serviços públicos, uma
// área industrial com galpões e a serra ao fundo.
// É uma REPRESENTAÇÃO APROXIMADA E FICTÍCIA: ruas, prédios e nomes não
// reproduzem lugares reais.

import { rngFor } from '../game/rng';

export type Vec2 = { x: number; z: number };

export interface Box {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** Prédio com o qual o jogador interage (os mesmos da cidade 2D). */
export interface PlaceLot {
  id: string;
  /** Centro do terreno. */
  x: number;
  z: number;
  w: number;
  d: number;
  /** Lado da fachada: -1 = virada para z negativo, 1 = para z positivo. */
  facing: 1 | -1;
  /** Só existe com o centro liberado (empresa atende a cidade toda). */
  center?: boolean;
}

export type FacadeStyle = 'brick' | 'plaster';

export interface FillerBuilding {
  kind: 'house' | 'shop' | 'warehouse' | 'school' | 'hospital' | 'market' | 'gas' | 'church';
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  color: string;
  roof: string;
  facing: 1 | -1;
  label?: string;
  /** Lojas da avenida: acabamento, toldo e letreiro. */
  style?: FacadeStyle;
  awning?: [string, string];
  sign?: string;
  floors?: number;
}

export type PropKind = 'tree' | 'lamp' | 'bench' | 'bin' | 'hydrant' | 'stand' | 'atm' | 'planter';

export interface Prop {
  kind: PropKind;
  x: number;
  z: number;
  /** Rotação em radianos. */
  rot: number;
}

export interface ParkedCar {
  x: number;
  z: number;
  color: string;
  dir: 1 | -1;
}

// --- Medidas das ruas ------------------------------------------------------------

export const AVENUE_Z = 0;
/** Largura do asfalto da avenida (4 faixas). */
export const AVENUE_W = 14;
export const CURB = AVENUE_W / 2;
export const SIDEWALK_W = 4.5;
/** Linha das fachadas (onde começam os prédios da avenida). */
export const BUILD_LINE = CURB + SIDEWALK_W;
/** Linha por onde os pedestres andam na calçada. */
export const SIDEWALK_S = -(CURB + 2.25);
export const SIDEWALK_N = CURB + 2.25;
export const LANES = { moving: 1.75, parking: 5.3 };
export const STREETS_X = [-96, -48, 0, 48, 96];
export const STREET_W = 9;
export const STREET_SIDEWALK = 2.5;
export const CENTER_AVENUE_Z = 60;
export const SIDEWALK_H = 0.15;
export const WORLD_HALF = 150;

const frontZ = (d: number, side: 1 | -1) => side * (BUILD_LINE + d / 2);

/**
 * Prédios interativos. Os do bairro ficam no lado sul da avenida (fachada para
 * o norte); os do centro, no lado norte (liberados com a expansão).
 */
export const PLACE_LOTS: PlaceLot[] = [
  { id: 'hq', x: -33, z: frontZ(14, -1), w: 14, d: 14, facing: 1 },
  { id: 'banco', x: -20.5, z: frontZ(12, -1), w: 11, d: 12, facing: 1 },
  { id: 'prefeitura', x: 25, z: frontZ(16, -1), w: 16, d: 16, facing: 1 },
  { id: 'grafica', x: 37, z: frontZ(10, -1), w: 8, d: 10, facing: 1 },
  { id: 'rival', x: -84, z: frontZ(10, -1), w: 10, d: 10, facing: 1 },
  { id: 'imobiliaria', x: -74, z: frontZ(10, -1), w: 10, d: 10, facing: 1 },
  { id: 'agencia', x: 60, z: frontZ(10, -1), w: 10, d: 10, facing: 1 },
  { id: 'moveis', x: 70.5, z: frontZ(11, -1), w: 11, d: 11, facing: 1 },
  { id: 'eventos', x: -32, z: frontZ(16, 1), w: 18, d: 16, facing: -1, center: true },
  { id: 'torre', x: -17, z: frontZ(12, 1), w: 12, d: 12, facing: -1, center: true },
  { id: 'filial1', x: 12, z: frontZ(10, 1), w: 10, d: 10, facing: -1, center: true },
  { id: 'filial2', x: 22, z: frontZ(10, 1), w: 10, d: 10, facing: -1, center: true },
  { id: 'empresarial', x: 62, z: frontZ(14, 1), w: 14, d: 14, facing: -1, center: true },
  { id: 'outdoor', x: 74, z: frontZ(2, 1), w: 10, d: 2, facing: -1, center: true },
  { id: 'filial3', x: -64, z: frontZ(10, 1), w: 10, d: 10, facing: -1, center: true },
];

/** Praça com chafariz ao lado da prefeitura. */
export const PLAZA: Box = { minX: 7, maxX: 17, minZ: -(BUILD_LINE + 14), maxZ: -BUILD_LINE };

/** Ponto em frente à porta, na calçada. */
export function doorOf(lot: PlaceLot): Vec2 {
  return { x: lot.x, z: lot.z + lot.facing * (lot.d / 2 + 1.6) };
}

export function lotBox(lot: { x: number; z: number; w: number; d: number }, margin = 0.4): Box {
  return { minX: lot.x - lot.w / 2 - margin, maxX: lot.x + lot.w / 2 + margin, minZ: lot.z - lot.d / 2 - margin, maxZ: lot.z + lot.d / 2 + margin };
}

const HOUSE_COLORS = ['#f4e3c1', '#e8c9a0', '#d6e4d0', '#f2d0c4', '#c9d8e8', '#efe6a8', '#e6d3f0', '#f8fafc'];
const BRICK_COLORS = ['#9c4a33', '#b5653f', '#8b3f2c', '#a86b4c', '#7f4a3a'];
const PLASTER_COLORS = ['#e9dcc3', '#d8c7a5', '#c9d6cf', '#e3c9b8', '#f1e7c9', '#cfd8e3', '#d9a98c'];
const ROOF_COLORS = ['#b5532c', '#9c4426', '#7c6f64', '#a0522d', '#8b3a1f'];
const AWNINGS: [string, string][] = [
  ['#c81e1e', '#f8fafc'],
  ['#eab308', '#fefce8'],
  ['#15803d', '#f0fdf4'],
  ['#1d4ed8', '#eff6ff'],
  ['#7c2d12', '#fff7ed'],
];
/** Nomes genéricos e fictícios de comércio. */
const SHOP_NAMES = [
  'Padaria Pão Quente',
  'Mercadinho Bom Preço',
  'Açaí da Serra',
  'Farmácia Vida',
  'Barbearia Navalha',
  'Loja da Moda',
  'Ótica Visão',
  'Papelaria Central',
  'Sorveteria Gelato',
  'Casa de Ferragens',
  'Eletrônicos Conecta',
  'Calçados Passo Firme',
  'Café Ponto Certo',
  'Agropecuária Campo',
  'Joias & Relógios',
  'Restaurante Sabor',
  'Floricultura Ipê',
  'Livraria Saber',
  'Pet Shop Amigo',
  'Lanches do Zé',
];

/** Blocos da avenida entre as calçadas das ruas transversais. */
export function avenueBlocks(): [number, number][] {
  const edges = STREETS_X.map((sx) => [sx - STREET_W / 2 - STREET_SIDEWALK, sx + STREET_W / 2 + STREET_SIDEWALK]);
  const blocks: [number, number][] = [];
  let start = -WORLD_HALF + 8;
  for (const [a, b] of edges) {
    if (a > start) blocks.push([start, a]);
    start = b;
  }
  blocks.push([start, WORLD_HALF - 8]);
  return blocks;
}

/** A caixa invade alguma rua, calçada ou praça? */
function inRoad(b: Box): boolean {
  if (b.minZ < BUILD_LINE && b.maxZ > -BUILD_LINE) return true;
  const c = STREET_W / 2 + STREET_SIDEWALK;
  if (b.minZ < CENTER_AVENUE_Z + c && b.maxZ > CENTER_AVENUE_Z - c) return true;
  return STREETS_X.some((sx) => b.minX < sx + c && b.maxX > sx - c);
}

function overlaps(a: Box, b: Box): boolean {
  return a.minX < b.maxX - 0.01 && a.maxX > b.minX + 0.01 && a.minZ < b.maxZ - 0.01 && a.maxZ > b.minZ + 0.01;
}

export interface CityPlan {
  fillers: FillerBuilding[];
  props: Prop[];
  parked: ParkedCar[];
  /** Postes (posição da lâmpada) para as luzes da noite. */
  lamps: Vec2[];
  trees: Vec2[];
}

/** Gera a cidade (prédios de enchimento, objetos de rua, carros parados) de forma determinística. */
export function buildPlan(seed: number): CityPlan {
  const rand = rngFor(seed, 4242, 30);
  const pick = <T,>(list: T[]) => list[Math.floor(rand() * list.length)];
  const taken: Box[] = [...PLACE_LOTS.map((l) => lotBox(l, 0)), PLAZA];
  const fillers: FillerBuilding[] = [];
  const tryAdd = (f: FillerBuilding, margin = 1.2, ignoreRoad = false) => {
    const b = lotBox(f, margin);
    if (taken.some((t) => overlaps(b, t)) || (!ignoreRoad && inRoad(lotBox(f, 0)))) return false;
    taken.push(lotBox(f, 0));
    fillers.push(f);
    return true;
  };

  // --- Lojas coladas ao longo da avenida (os vãos entre os prédios interativos) ---
  let nameIdx = Math.floor(rand() * SHOP_NAMES.length);
  for (const side of [-1, 1] as const) {
    for (const [a, b] of avenueBlocks()) {
      // vãos livres dentro do bloco
      const busy = [...PLACE_LOTS.filter((l) => Math.sign(l.z) === side), ...(side === -1 ? [{ x: (PLAZA.minX + PLAZA.maxX) / 2, w: PLAZA.maxX - PLAZA.minX }] : [])]
        .map((l) => [l.x - l.w / 2, l.x + l.w / 2] as [number, number])
        .filter(([l, r]) => r > a && l < b)
        .sort((p, q) => p[0] - q[0]);
      let x = a;
      const gaps: [number, number][] = [];
      for (const [l, r] of busy) {
        if (l - x >= 4) gaps.push([x, l]);
        x = Math.max(x, r);
      }
      if (b - x >= 4) gaps.push([x, b]);
      for (const [g0, g1] of gaps) {
        let cx = g0;
        while (g1 - cx >= 4) {
          const remaining = g1 - cx;
          const w = remaining <= 11 ? remaining : Math.min(remaining - 4, 6 + Math.floor(rand() * 5));
          const d = 10 + Math.floor(rand() * 3);
          const floors = 1 + Math.floor(rand() * 3);
          const style: FacadeStyle = rand() < 0.55 ? 'brick' : 'plaster';
          tryAdd(
            {
              kind: 'shop',
              x: cx + w / 2,
              z: frontZ(d, side),
              w,
              d,
              h: 4.2 + (floors - 1) * 3.4,
              floors,
              style,
              color: style === 'brick' ? pick(BRICK_COLORS) : pick(PLASTER_COLORS),
              roof: '#3f3f46',
              facing: side === -1 ? 1 : -1,
              awning: rand() < 0.75 ? pick(AWNINGS) : undefined,
              sign: SHOP_NAMES[nameIdx++ % SHOP_NAMES.length],
            },
            0,
            true,
          );
          cx += w;
        }
      }
    }
  }

  // --- Serviços públicos e comércio grande (nomes genéricos) na avenida do centro ---
  const cz = (d: number) => CENTER_AVENUE_Z + STREET_W / 2 + STREET_SIDEWALK + d / 2;
  tryAdd({ kind: 'school', x: -72, z: cz(16), w: 24, d: 16, h: 7, color: '#fde68a', roof: '#1e3a8a', facing: -1, label: 'Escola municipal' });
  tryAdd({ kind: 'hospital', x: 24, z: cz(18), w: 24, d: 18, h: 11, color: '#f1f5f9', roof: '#94a3b8', facing: -1, label: 'Hospital' });
  tryAdd({ kind: 'market', x: 70, z: cz(20), w: 28, d: 20, h: 7.5, color: '#e2e8f0', roof: '#dc2626', facing: -1, label: 'Supermercado' });
  tryAdd({ kind: 'gas', x: -122, z: cz(14), w: 18, d: 14, h: 5.5, color: '#f8fafc', roof: '#16a34a', facing: -1, label: 'Posto de combustível' });
  tryAdd({ kind: 'church', x: -26, z: cz(18), w: 12, d: 18, h: 10, color: '#fafaf9', roof: '#78716c', facing: -1 });

  // --- Bairros residenciais ---
  const house = (x: number, z: number, facing: 1 | -1) => {
    const w = 7 + rand() * 3;
    const d = 7 + rand() * 3;
    tryAdd({ kind: 'house', x, z, w, d, h: 3 + rand() * 1.5, color: pick(HOUSE_COLORS), roof: pick(ROOF_COLORS), facing });
  };
  for (let z = -42; z >= -138; z -= 15) for (let x = -138; x <= 102; x += 12.5) if (rand() > 0.1) house(x + rand() * 2, z + rand() * 2, 1);
  for (let z = 32; z <= 48; z += 14) for (let x = -138; x <= 102; x += 12.5) if (rand() > 0.25) house(x + rand() * 2, z, -1);
  for (let z = 96; z <= 138; z += 15) for (let x = -138; x <= 102; x += 12.5) if (rand() > 0.2) house(x + rand() * 2, z + rand() * 2, -1);

  // --- Área industrial a leste: galpões de logística e fornecedores ---
  for (let z = -130; z <= 130; z += 24) {
    if (Math.abs(z) < 30) continue;
    for (let x = 116; x <= 140; x += 24) tryAdd({ kind: 'warehouse', x, z, w: 20, d: 16, h: 7 + rand() * 3, color: rand() < 0.5 ? '#9f3a2f' : '#64748b', roof: '#475569', facing: -1 });
  }

  // --- Objetos de rua ---
  const doors = PLACE_LOTS.map(doorOf);
  const nearDoor = (x: number) => doors.some((d) => Math.abs(d.x - x) < 3.2);
  const nearCrossing = (x: number) => STREETS_X.some((sx) => Math.abs(x - sx) < STREET_W / 2 + STREET_SIDEWALK + 1.5);
  const props: Prop[] = [];
  const lamps: Vec2[] = [];
  const trees: Vec2[] = [];
  for (const side of [-1, 1] as const) {
    const curbZ = side * (CURB + 0.75);
    const wallZ = side * (BUILD_LINE - 0.6);
    for (let x = -WORLD_HALF + 10; x <= WORLD_HALF - 10; x += 4) {
      if (nearCrossing(x) || nearDoor(x)) continue;
      const slot = Math.round((x + WORLD_HALF) / 4);
      if (slot % 6 === 0) {
        props.push({ kind: 'lamp', x, z: curbZ, rot: side === -1 ? 0 : Math.PI });
        lamps.push({ x, z: curbZ - side * 0.9 });
      } else if (slot % 6 === 3) {
        props.push({ kind: 'tree', x, z: side * (CURB + 1.1), rot: rand() * Math.PI });
        trees.push({ x, z: side * (CURB + 1.1) });
      } else if (slot % 12 === 4) props.push({ kind: 'bench', x, z: side * (CURB + 1.0), rot: side === -1 ? 0 : Math.PI });
      else if (slot % 12 === 5) props.push({ kind: 'bin', x, z: side * (CURB + 0.7), rot: 0 });
      else if (slot % 24 === 8) props.push({ kind: 'hydrant', x, z: side * (CURB + 0.5), rot: 0 });
      if (slot % 9 === 1 && rand() < 0.6) props.push({ kind: pick(['stand', 'planter', 'atm', 'planter'] as PropKind[]), x: x + 1.2, z: wallZ, rot: side === -1 ? 0 : Math.PI });
    }
  }
  // Árvores nos bairros e nos fundos (sem invadir ruas e prédios).
  for (let i = 0; i < 360; i++) {
    const x = (rand() * 2 - 1) * (WORLD_HALF - 4);
    const z = (rand() * 2 - 1) * (WORLD_HALF - 4);
    const b = { minX: x - 1.4, maxX: x + 1.4, minZ: z - 1.4, maxZ: z + 1.4 };
    if (inRoad(b) || taken.some((t) => overlaps(b, t))) continue;
    props.push({ kind: 'tree', x, z, rot: rand() * Math.PI });
    trees.push({ x, z });
  }

  // --- Carros estacionados na faixa junto ao meio-fio ---
  const CAR_COLORS = ['#b91c1c', '#1d4ed8', '#e5e7eb', '#111827', '#a16207', '#166534', '#6b7280', '#f8fafc'];
  const parked: ParkedCar[] = [];
  for (const side of [-1, 1] as const)
    for (let x = -WORLD_HALF + 14; x <= WORLD_HALF - 14; x += 6.5)
      if (!STREETS_X.some((sx) => Math.abs(x - sx) < STREET_W / 2 + 7) && !nearDoor(x) && rand() < 0.38) parked.push({ x, z: side * LANES.parking, color: pick(CAR_COLORS), dir: side === -1 ? -1 : 1 });

  return { fillers, props, parked, lamps, trees };
}

/** Caixas de colisão: prédios, objetos de rua e os prédios interativos que existem agora. */
export function colliders(plan: CityPlan, lots: PlaceLot[]): Box[] {
  const solid = (k: PropKind) => k !== 'planter' || true;
  const propBoxes = plan.props
    .filter((p) => solid(p.kind))
    .map((p) => {
      const r = p.kind === 'tree' ? 0.45 : p.kind === 'lamp' || p.kind === 'hydrant' || p.kind === 'bin' ? 0.3 : p.kind === 'bench' ? 0.9 : 0.6;
      return { minX: p.x - r, maxX: p.x + r, minZ: p.z - (p.kind === 'bench' ? 0.35 : r), maxZ: p.z + (p.kind === 'bench' ? 0.35 : r) };
    });
  const cars = plan.parked.map((c) => ({ minX: c.x - 2.2, maxX: c.x + 2.2, minZ: c.z - 1, maxZ: c.z + 1 }));
  return [...plan.fillers.map((f) => lotBox(f, 0.2)), ...lots.filter((l) => l.id !== 'outdoor').map((l) => lotBox(l, 0.2)), ...propBoxes, ...cars, fountainBox()];
}

export function fountainBox(): Box {
  const cx = (PLAZA.minX + PLAZA.maxX) / 2;
  const cz = (PLAZA.minZ + PLAZA.maxZ) / 2;
  return { minX: cx - 2.8, maxX: cx + 2.8, minZ: cz - 2.8, maxZ: cz + 2.8 };
}

/** Altura do chão: calçadas e praça ficam 15 cm acima do asfalto. */
export function groundHeight(x: number, z: number): number {
  const az = Math.abs(z - AVENUE_Z);
  const inCross = STREETS_X.some((sx) => Math.abs(x - sx) < STREET_W / 2);
  if (az >= CURB && az <= BUILD_LINE + 0.5 && !inCross) return SIDEWALK_H;
  if (x >= PLAZA.minX && x <= PLAZA.maxX && z >= PLAZA.minZ && z <= PLAZA.maxZ) return SIDEWALK_H;
  const cz = Math.abs(z - CENTER_AVENUE_Z);
  if (cz >= STREET_W / 2 && cz <= STREET_W / 2 + STREET_SIDEWALK && !inCross) return SIDEWALK_H;
  if (az > BUILD_LINE && cz > STREET_W / 2 + STREET_SIDEWALK && STREETS_X.some((sx) => Math.abs(x - sx) >= STREET_W / 2 && Math.abs(x - sx) <= STREET_W / 2 + STREET_SIDEWALK))
    return SIDEWALK_H;
  return 0;
}

/** Empurra um círculo (jogador, NPC) para fora das caixas e mantém dentro do mapa. */
export function resolveCollision(p: Vec2, radius: number, boxes: Box[]): Vec2 {
  let { x, z } = p;
  for (const b of boxes) {
    if (x < b.minX - radius || x > b.maxX + radius || z < b.minZ - radius || z > b.maxZ + radius) continue;
    const cx = Math.max(b.minX, Math.min(x, b.maxX));
    const cz = Math.max(b.minZ, Math.min(z, b.maxZ));
    const dx = x - cx;
    const dz = z - cz;
    const d2 = dx * dx + dz * dz;
    if (d2 >= radius * radius) continue;
    if (d2 > 1e-9) {
      const d = Math.sqrt(d2);
      x = cx + (dx / d) * radius;
      z = cz + (dz / d) * radius;
    } else {
      // Centro dentro da caixa: sai pelo lado livre mais próximo (prédios
      // colados não podem devolver o jogador para dentro do vizinho).
      const exits = [
        { v: x - b.minX, fx: b.minX - radius, fz: z },
        { v: b.maxX - x, fx: b.maxX + radius, fz: z },
        { v: z - b.minZ, fx: x, fz: b.minZ - radius },
        { v: b.maxZ - z, fx: x, fz: b.maxZ + radius },
      ].sort((a, c) => a.v - c.v);
      const free = (e: { fx: number; fz: number }) => !boxes.some((o) => o !== b && e.fx > o.minX && e.fx < o.maxX && e.fz > o.minZ && e.fz < o.maxZ);
      const exit = exits.find(free) ?? exits[0];
      x = exit.fx;
      z = exit.fz;
    }
  }
  const lim = WORLD_HALF - 2;
  return { x: Math.max(-lim, Math.min(lim, x)), z: Math.max(-lim, Math.min(lim, z)) };
}

/** Dia chuvoso (sorteio fixo pela semente, mês e dia). */
export function isRainyDay(seed: number, month: number, day: number): boolean {
  return rngFor(seed, month * 100 + day, 31)() < 0.18;
}

export interface SkyState {
  /** Direção do sol (normalizada; y > 0 = dia). */
  sun: { x: number; y: number; z: number };
  /** Cor do horizonte (também usada na neblina). */
  sky: string;
  /** Cor do alto do céu. */
  zenith: string;
  sunIntensity: number;
  ambient: number;
  night: boolean;
}

export function mixColor(a: string, b: string, t: number): string {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  const k = Math.max(0, Math.min(1, t));
  return `#${pa.map((v, i) => Math.round(v + (pb[i] - v) * k).toString(16).padStart(2, '0')).join('')}`;
}

/** Céu e sol pelo horário: amanhecer às 6h, pôr do sol às 18h30. */
export function skyAt(minute: number, rainy: boolean): SkyState {
  const h = (((minute % 1440) + 1440) % 1440) / 60;
  const dayT = (h - 6) / 12.5; // 0 no nascer, 1 no pôr
  const elevation = Math.sin(Math.PI * Math.max(0, Math.min(1, dayT)));
  const night = h < 5.6 || h > 18.9;
  const azimuth = Math.PI * (dayT - 0.5);
  const sun = night ? { x: 0.3, y: 0.8, z: 0.4 } : { x: Math.sin(azimuth) * 0.8, y: Math.max(0.08, elevation), z: -0.45 };
  let sky: string;
  let zenith: string;
  if (night) {
    sky = '#1a2242';
    zenith = '#050816';
  } else if (h < 7) {
    sky = mixColor('#f4a46a', '#cfe3f4', (h - 5.6) / 1.4);
    zenith = mixColor('#36457a', '#3b7dd8', (h - 5.6) / 1.4);
  } else if (h > 17.2) {
    sky = mixColor('#cfe3f4', '#f08a5d', (h - 17.2) / 1.7);
    zenith = mixColor('#3b7dd8', '#2b3566', (h - 17.2) / 1.7);
  } else {
    sky = '#cfe3f4';
    zenith = '#3b7dd8';
  }
  if (rainy && !night) {
    sky = mixColor(sky, '#8a949f', 0.7);
    zenith = mixColor(zenith, '#5b6470', 0.75);
  }
  // À noite, a "luz do sol" vira luar azulado.
  const sunIntensity = night ? 0.35 : (rainy ? 0.5 : 2.4) * (0.35 + 0.65 * elevation);
  const ambient = night ? 0.7 : rainy ? 0.9 : 0.75 + 0.35 * elevation;
  return { sun, sky, zenith, sunIntensity, ambient, night };
}
