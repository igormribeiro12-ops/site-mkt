// Cidade em 3D (Three.js): o jogador caminha em terceira pessoa pela cidade da
// sede, visita os prédios, vê clientes chegando à empresa, carros, pedestres,
// o ciclo de dia e noite e a chuva. A economia continua no motor do jogo
// (src/game): esta cena só mostra e chama as mesmas ações da cidade 2D.

import * as THREE from 'three';
import { homeUnits, presentStates } from '../game/expansion';
import { getEvent } from '../game/events';
import { money } from '../game/format';
import { rngFor } from '../game/rng';
import type { GameState } from '../game/types';
import { gameStore, isTimeRunning, patchUi, uiStore } from '../state/store';
import { openEventDialog, speakerFor } from '../world/actions';
import { type Look, randomLook } from '../world/art/characters';
import { hashRandom } from '../world/art/draw';
import { EV, bus } from '../world/bus';
import { placeOptions } from '../world/cityPlaces';
import { CLOSE, isBusinessHours } from '../world/clock';
import { dueSales, planCustomers, salesBatchLabel } from '../world/customerPlan';
import { remainingDayFraction, tickClock } from '../world/dayCycle';
import { withGender } from '../world/roleLooks';
import { sfx } from '../world/sound';
import {
  AVENUE_W,
  AVENUE_Z,
  BUILD_LINE,
  type Box,
  CENTER_AVENUE_Z,
  CURB,
  type CityPlan,
  LANES,
  PLACE_LOTS,
  PLAZA,
  type PlaceLot,
  SIDEWALK_H,
  SIDEWALK_N,
  SIDEWALK_S,
  SIDEWALK_W,
  STREETS_X,
  STREET_SIDEWALK,
  STREET_W,
  type Vec2,
  WORLD_HALF,
  buildPlan,
  colliders,
  doorOf,
  groundHeight,
  isRainyDay,
  mixColor,
  resolveCollision,
  skyAt,
} from './layout';
import {
  type Character,
  type FacadeOpts,
  StaticBatch,
  asphaltMaterial,
  boxUV,
  disposeObject,
  labelSprite,
  makeBanner,
  makeBillboard,
  makeCar,
  makeCharacter,
  makeClouds,
  makeFacadeBuilding,
  makeHills,
  makeHouse,
  makeProp,
  makePublicBuilding,
  makeShop,
  makeSkyDome,
  makeWarehouse,
  makeWaterTower,
  mat,
  setNightLights,
  texturedMaterial,
} from './models';
import { dirtTexture, grassTexture, sidewalkTexture } from './textures';
import { patch3d, world3dStore } from './store';

const WALK = 4.6;
const RUN = 8.5;
const PLAYER_R = 0.45;
/** Tamanho (m) das áreas em que a geometria parada é agrupada. */
const CHUNK = 50;
const ROAD_Y = 0.01;
/** Caixa-d'água no fim da avenida, perto da área industrial. */
const WATER_TOWER: Vec2 = { x: 132, z: 20 };
const WATER_TOWER_BOX: Box = { minX: WATER_TOWER.x - 3.2, maxX: WATER_TOWER.x + 3.2, minZ: WATER_TOWER.z - 3.2, maxZ: WATER_TOWER.z + 3.2 };

type WalkerKind = 'customer' | 'angry' | 'pedestrian' | 'visitor' | 'crowd';

interface Walker {
  ch: Character;
  kind: WalkerKind;
  path: Vec2[];
  speed: number;
  onArrive?: () => void;
  /** Some no fim do caminho. */
  vanish?: boolean;
  wait?: number;
}

interface Floater {
  sprite: THREE.Sprite;
  life: number;
  rise: number;
}

interface PlaceView {
  lot: PlaceLot;
  group: THREE.Group;
  label: THREE.Sprite;
  title: string;
}

type PlaceSpec = { title: string; h: number } & ({ kind: 'facade'; opts: FacadeOpts } | { kind: 'billboard'; text: string; bg: string });

type FacadeLook = Omit<FacadeOpts, 'w' | 'd' | 'h' | 'facing'>;

function placeSpec(lot: PlaceLot, s: GameState): PlaceSpec | null {
  const c = s.company.logo;
  if (lot.center && s.scopeLevel < 1) return null;
  const facade = (title: string, look: FacadeLook): PlaceSpec => {
    const h = 4.2 + (look.floors - 1) * 3.4;
    return { kind: 'facade', title, h, opts: { w: lot.w, d: lot.d, h, facing: lot.facing, ...look } };
  };
  const company = (sign: string, floors: number, style: FacadeOpts['style']): FacadeLook => ({
    floors,
    style,
    color: s.world.wallColor,
    sign,
    signBg: c.primary,
    signFg: '#ffffff',
    awning: [c.primary, '#ffffff'],
  });
  switch (lot.id) {
    case 'hq': {
      const floors = [1, 1, 2, 3, 4][Math.min(4, s.infraLevel)];
      return facade(s.company.name, company(s.company.name, floors, s.infraLevel >= 3 ? 'glass' : 'plaster'));
    }
    case 'banco':
      return facade('Banco', { floors: 2, style: 'stone', color: '#e2e8f0', sign: 'Banco do Bairro', signBg: '#1d4ed8', signFg: '#ffffff', columns: true });
    case 'grafica':
      return facade('Gráfica', { floors: 1, style: 'plaster', color: '#fde68a', sign: 'Gráfica Rápida', signBg: '#ea580c', signFg: '#ffffff', awning: ['#f97316', '#fff7ed'] });
    case 'prefeitura':
      return facade('Prefeitura', { floors: 3, style: 'stone', color: '#f5f0e1', sign: 'Prefeitura Municipal', signBg: '#166534', signFg: '#ffffff', serifSign: true, columns: true });
    case 'agencia':
      return facade('Agência de marketing', { floors: 2, style: 'plaster', color: '#fbcfe8', sign: 'Agência Criativa', signBg: '#db2777', signFg: '#ffffff' });
    case 'moveis':
      return facade('Loja de móveis', { floors: 1, style: 'brick', color: '#a86b4c', sign: 'Casa dos Móveis', signBg: '#4d7c0f', signFg: '#ffffff', awning: ['#65a30d', '#f7fee7'] });
    case 'imobiliaria':
      return facade('Imobiliária', { floors: 2, style: 'plaster', color: '#bae6fd', sign: 'Imobiliária', signBg: '#0369a1', signFg: '#ffffff' });
    case 'rival':
      return s.world.competitorOpen
        ? facade('Concorrente', { floors: 1, style: 'brick', color: '#9c4a33', sign: 'Concorrente', signBg: '#b91c1c', signFg: '#ffffff', awning: ['#dc2626', '#fef2f2'] })
        : null;
    case 'eventos':
      return facade('Centro de eventos', { floors: 2, style: 'plaster', color: '#ddd6fe', sign: 'Centro de Eventos', signBg: '#7c3aed', signFg: '#ffffff', columns: true });
    case 'empresarial':
      return facade('Centro empresarial', { floors: 5, style: 'glass', color: '#cbd5e1', sign: 'Centro Empresarial', signBg: '#0f172a', signFg: '#f5d27a' });
    case 'filial1':
    case 'filial2':
    case 'filial3': {
      const n = Number(lot.id.slice(-1));
      if (homeUnits(s).length < n) return null;
      return facade(`Unidade ${n + 1}`, { ...company(`${s.company.name} ${n + 1}`, 1, 'plaster'), awning: [c.secondary, '#ffffff'] });
    }
    case 'torre':
      return presentStates(s).size >= 3 ? facade(`Torre ${s.company.name}`, company(s.company.name, 8, 'glass')) : null;
    case 'outdoor':
      return s.branches.some((b) => b.city !== s.homeCity) ? { kind: 'billboard', title: 'Outdoor', h: 8, text: s.company.name, bg: c.primary } : null;
    default:
      return null;
  }
}

function placesSig(s: GameState): string {
  return [s.infraLevel, s.scopeLevel, s.branches.map((b) => b.city).join(','), s.world.competitorOpen, s.company.name, s.world.wallColor, s.company.logo.primary].join('|');
}

export class CityWorld3D {
  private renderer!: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(55, 1, 0.3, 700);
  private sun = new THREE.DirectionalLight('#fff4d6', 1.5);
  private hemi = new THREE.HemisphereLight('#cfe8ff', '#6b8f4e', 0.6);
  private player!: Character;
  private playerLabel!: THREE.Sprite;
  private pos: Vec2 = { x: -30, z: -10.5 };
  private heading = 0;
  /** Câmera na rua (lado +z), olhando para a fachada da empresa. */
  private yaw = 0;
  private pitch = 0.42;
  private dist = 13;
  private camDist = 13;
  private keys = new Set<string>();
  private moveTarget: Vec2 | null = null;
  private onArriveTarget: (() => void) | null = null;
  private plan!: CityPlan;
  private boxes: Box[] = [];
  private places: PlaceView[] = [];
  /** Tudo que rebuildPlaces criou (prédios, nomes e terrenos vazios). */
  private placeObjects: THREE.Object3D[] = [];
  private placesGroup = new THREE.Group();
  private chunks = new Map<string, StaticBatch>();
  private sky!: ReturnType<typeof makeSkyDome>;
  private clouds!: ReturnType<typeof makeClouds>;
  private sunDir = new THREE.Vector3();
  private sig = '';
  private walkers: Walker[] = [];
  private floaters: Floater[] = [];
  private cars: { root: THREE.Group; lights: THREE.Mesh[]; lane: number; x: number; dir: 1 | -1; speed: number }[] = [];
  private schedule: number[] = [];
  private value = 0;
  private visitor: Walker | null = null;
  private visitorState: 'coming' | 'talking' | 'leaving' = 'coming';
  private rain: THREE.LineSegments | null = null;
  private rainy = false;
  private skyKey = '';
  private stars!: THREE.Points;
  private confetti: { points: THREE.Points; vel: Float32Array; life: number } | null = null;
  private raf = 0;
  private last = performance.now();
  private unsubs: (() => void)[] = [];
  private focused: PlaceView | null = null;
  private drag: { x: number; y: number; moved: boolean; button: number } | null = null;
  private raycaster = new THREE.Raycaster();
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private disposed = false;
  private pedestrianTimer = 0;
  /** Luzes dos postes mais próximos do jogador (poucas, para não pesar). */
  private lampLights: THREE.PointLight[] = [];
  private lampTimer = 0;
  private nightOn = false;

  constructor(private host: HTMLElement) {}

  private get state(): GameState {
    return gameStore.get()!;
  }

  start() {
    const s = this.state;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.touchAction = 'none';
    this.renderer.domElement.setAttribute('aria-label', 'Cidade em 3D');
    this.host.appendChild(this.renderer.domElement);

    this.scene.fog = new THREE.Fog('#8ec5f0', 120, 420);
    this.scene.add(this.hemi);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -55;
    sc.right = 55;
    sc.top = 55;
    sc.bottom = -55;
    sc.near = 1;
    sc.far = 260;
    this.sun.shadow.bias = -0.0006;
    this.scene.add(this.sun, this.sun.target);

    this.plan = buildPlan(s.seed);
    this.buildSky();
    this.buildGround();
    this.buildFillers();
    this.scene.add(this.placesGroup);
    this.rebuildPlaces();
    this.buildStars();
    for (let i = 0; i < 4; i++) {
      const l = new THREE.PointLight('#ffd27a', 0, 16, 1.6);
      this.lampLights.push(l);
      this.scene.add(l);
    }
    this.spawnCars();

    const hq = this.places.find((p) => p.lot.id === 'hq');
    if (hq) this.pos = { ...doorOf(hq.lot) };
    this.pos.z += 1.2;
    this.player = makeCharacter({ ...s.avatar });
    this.scene.add(this.player.root);
    this.playerLabel = labelSprite(s.player.name || 'Você', 0.42, { bg: 'rgba(124,58,237,0.85)' });
    this.scene.add(this.playerLabel);

    this.bindInput();
    this.resize();
    this.planDay(remainingDayFraction());
    this.unsubs.push(gameStore.subscribe(() => this.onStateChange()));
    this.unsubs.push(bus.on(EV.quickAction, (p) => this.playQuickAction(p as string)));
    this.unsubs.push(bus.on(EV.celebrate, () => this.celebrate()));
    this.unsubs.push(bus.on(EV.dialogClosed, () => this.onDialogClosed()));
    patch3d({ loading: false, failed: false });
    if (!s.world.missionsDone.includes('unidade')) this.floatText(this.pos, 'Bem-vindo à cidade! WASD para andar, Shift para correr', '#ffffff', 3.2);
    this.last = performance.now();
    this.loop();
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.unsubs.forEach((u) => u());
    this.unsubs = [];
    patch3d({ prompt: null, menu: null });
    disposeObject(this.scene);
    this.renderer?.dispose();
    this.renderer?.domElement.remove();
  }

  // --- Construção do cenário --------------------------------------------------------

  /** Junta a geometria parada por área da cidade: poucas malhas e a câmera ainda descarta o que está fora da tela. */
  private chunkOf(x: number, z: number): StaticBatch {
    const key = `${Math.floor((x + WORLD_HALF) / CHUNK)}|${Math.floor((z + WORLD_HALF) / CHUNK)}`;
    let b = this.chunks.get(key);
    if (!b) {
      b = new StaticBatch();
      this.chunks.set(key, b);
    }
    return b;
  }

  private addStatic(obj: THREE.Object3D) {
    this.chunkOf(obj.position.x, obj.position.z).add(obj);
  }

  private flushStatic() {
    for (const b of this.chunks.values()) this.scene.add(b.build());
    this.chunks.clear();
  }

  private buildGround() {
    const ground = new StaticBatch();
    const slab = (w: number, d: number, x: number, z: number, top: number, material: THREE.Material, unit: number, h = 0.2) => {
      const m = new THREE.Mesh(boxUV(w, h, d, unit), material);
      m.position.set(x, top - h / 2, z);
      m.receiveShadow = true;
      ground.add(m);
    };
    const asphalt = asphaltMaterial();
    const walk = texturedMaterial('sidewalk', sidewalkTexture(), 0.95);
    const L = WORLD_HALF * 2;
    const ROAD = 0.01;
    // grama da cidade e terra vermelha em volta
    slab(L + 40, L + 40, 0, 0, 0, texturedMaterial('grass', grassTexture(), 1), 6, 0.1);
    slab(900, 900, 0, 0, -0.04, texturedMaterial('dirt', dirtTexture(), 1), 10, 0.1);
    // avenida principal e avenida do centro
    slab(L, AVENUE_W, 0, AVENUE_Z, ROAD, asphalt, 8, 0.06);
    slab(L, STREET_W, 0, CENTER_AVENUE_Z, ROAD, asphalt, 8, 0.06);
    // ruas transversais (em trechos, sem sobrepor as avenidas)
    const crossZ: [number, number][] = [
      [-WORLD_HALF, AVENUE_Z - CURB],
      [AVENUE_Z + CURB, CENTER_AVENUE_Z - STREET_W / 2],
      [CENTER_AVENUE_Z + STREET_W / 2, WORLD_HALF],
    ];
    for (const sx of STREETS_X) for (const [z0, z1] of crossZ) slab(STREET_W, z1 - z0, sx, (z0 + z1) / 2, ROAD, asphalt, 8, 0.06);
    // calçadas com meio-fio (mesmas regras de groundHeight)
    const spans = (from: number, to: number, holes: number[], half: number): [number, number][] => {
      const out: [number, number][] = [];
      let x = from;
      for (const h of [...holes].sort((p, q) => p - q)) {
        if (h - half > x) out.push([x, h - half]);
        x = Math.max(x, h + half);
      }
      if (to > x) out.push([x, to]);
      return out;
    };
    const avenueSpans = spans(-WORLD_HALF, WORLD_HALF, STREETS_X, STREET_W / 2);
    const avW = SIDEWALK_W + 0.5;
    for (const side of [-1, 1])
      for (const [x0, x1] of avenueSpans) {
        slab(x1 - x0, avW, (x0 + x1) / 2, AVENUE_Z + side * (CURB + avW / 2), SIDEWALK_H, walk, 3);
        slab(x1 - x0, STREET_SIDEWALK, (x0 + x1) / 2, CENTER_AVENUE_Z + side * (STREET_W / 2 + STREET_SIDEWALK / 2), SIDEWALK_H, walk, 3);
      }
    const outer = STREET_W / 2 + STREET_SIDEWALK;
    const crossWalkZ: [number, number][] = [
      [-WORLD_HALF, -(BUILD_LINE + 0.5)],
      [BUILD_LINE + 0.5, CENTER_AVENUE_Z - outer],
      [CENTER_AVENUE_Z + outer, WORLD_HALF],
    ];
    for (const sx of STREETS_X)
      for (const side of [-1, 1])
        for (const [z0, z1] of crossWalkZ) slab(STREET_SIDEWALK, z1 - z0, sx + side * (STREET_W / 2 + STREET_SIDEWALK / 2), (z0 + z1) / 2, SIDEWALK_H, walk, 3);
    // praça da prefeitura (piso de pedra portuguesa clara)
    slab(PLAZA.maxX - PLAZA.minX, PLAZA.maxZ - PLAZA.minZ - avW + SIDEWALK_W, (PLAZA.minX + PLAZA.maxX) / 2, (PLAZA.minZ + PLAZA.maxZ - avW + SIDEWALK_W) / 2, SIDEWALK_H + 0.005, mat('#e7e1d6', 0.9), 2);
    // faixas: linha dupla amarela no meio, tracejado branco antes do estacionamento
    const paint = (w: number, d: number, x: number, z: number, color: string) => slab(w, d, x, z, ROAD + 0.006, mat(color, 0.7), 4, 0.01);
    for (const [s0, s1] of avenueSpans) {
      // começa depois da faixa de pedestres de cada cruzamento
      const x0 = s0 + 3.6;
      const x1 = s1 - 3.6;
      const len = x1 - x0;
      const cx = (x0 + x1) / 2;
      paint(len, 0.12, cx, AVENUE_Z - 0.14, '#facc15');
      paint(len, 0.12, cx, AVENUE_Z + 0.14, '#facc15');
      for (let x = x0 + 1; x < x1 - 2.5; x += 6) for (const z of [-3.5, 3.5]) paint(2.4, 0.14, x + 1.2, AVENUE_Z + z, '#f8fafc');
      for (let x = x0 + 1; x < x1 - 2.5; x += 6) paint(2.4, 0.14, x + 1.2, CENTER_AVENUE_Z, '#facc15');
    }
    // faixas de pedestres dos dois lados de cada cruzamento
    for (const sx of STREETS_X)
      for (const side of [-1, 1]) {
        const x = sx + side * (STREET_W / 2 + 2);
        for (let z = -CURB + 0.6; z <= CURB - 0.6; z += 1.0) paint(3, 0.5, x, AVENUE_Z + z, '#f8fafc');
      }
    this.scene.add(ground.build());

    // chafariz da praça
    const fx = (PLAZA.minX + PLAZA.maxX) / 2;
    const fz = (PLAZA.minZ + PLAZA.maxZ) / 2;
    const fountain = new THREE.Group();
    fountain.position.set(fx, SIDEWALK_H, fz);
    const stone = mat('#d6d3d1', 0.8);
    const basin = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.8, 0.7, 20), stone);
    basin.position.y = 0.35;
    const water = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.3, 0.1, 20), mat('#38bdf8', 0.1, 0.2));
    water.position.y = 0.62;
    const column = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.45, 1.8, 12), stone);
    column.position.y = 1.2;
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 0.4, 0.4, 16), stone);
    bowl.position.y = 2.2;
    fountain.add(basin, water, column, bowl);
    this.addStatic(fountain);

    const rand = rngFor(this.state.seed, 99, 32);
    this.scene.add(makeHills(WORLD_HALF + 90, rand));
    const tower = makeWaterTower();
    tower.position.set(WATER_TOWER.x, 0, WATER_TOWER.z);
    this.addStatic(tower);
  }

  /** Lojas da avenida, casas, galpões, serviços públicos, objetos de rua e carros parados. */
  private buildFillers() {
    for (const f of this.plan.fillers) {
      const g = f.kind === 'shop' ? makeShop(f) : f.kind === 'house' ? makeHouse(f) : f.kind === 'warehouse' ? makeWarehouse(f) : makePublicBuilding(f);
      this.addStatic(g);
    }
    for (const p of this.plan.props) {
      const g = makeProp(p);
      g.position.set(p.x, groundHeight(p.x, p.z), p.z);
      g.rotation.y = p.rot;
      this.addStatic(g);
    }
    for (const c of this.plan.parked) {
      const { root, lights } = makeCar(c.color);
      lights.forEach((l) => l.removeFromParent());
      root.position.set(c.x, ROAD_Y, c.z);
      root.rotation.y = c.dir === 1 ? Math.PI / 2 : -Math.PI / 2;
      this.addStatic(root);
    }
    this.flushStatic();
  }

  private buildSky() {
    this.sky = makeSkyDome();
    this.scene.add(this.sky.mesh);
    this.clouds = makeClouds(rngFor(this.state.seed, 5, 35));
    this.scene.add(this.clouds.group);
  }

  private buildStars() {
    const rand = rngFor(this.state.seed, 3, 34);
    const pts = new Float32Array(900);
    for (let i = 0; i < 300; i++) {
      const a = rand() * Math.PI * 2;
      const e = 0.15 + rand() * 1.3;
      pts.set([Math.cos(a) * Math.cos(e) * 500, Math.sin(e) * 500, Math.sin(a) * Math.cos(e) * 500], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
    this.stars = new THREE.Points(geo, new THREE.PointsMaterial({ color: '#ffffff', size: 1.6, sizeAttenuation: false, fog: false }));
    this.stars.visible = false;
    this.stars.frustumCulled = false;
    this.scene.add(this.stars);
  }

  /** Terreno vazio: chão de terra, cerca e faixa (ou loja fechada, no ponto do concorrente). */
  private emptyLot(lot: PlaceLot): { group: THREE.Group; solid: boolean } {
    const group = new THREE.Group();
    group.position.set(lot.x, 0, lot.z);
    const front = lot.facing * (lot.d / 2);
    if (lot.id === 'rival') {
      group.add(makeFacadeBuilding({ w: lot.w, d: lot.d, h: 4.2, floors: 1, facing: lot.facing, style: 'brick', color: '#8b3f2c', closed: true }));
      const banner = makeBanner('ALUGA-SE', 'Ponto comercial', lot.w);
      banner.position.set(0, 3.6, front + 0.06 * lot.facing);
      if (lot.facing === -1) banner.rotation.y = Math.PI;
      group.add(banner);
      return { group, solid: true };
    }
    const dirt = new THREE.Mesh(boxUV(lot.w, 0.06, lot.d, 3), texturedMaterial('dirt', dirtTexture(), 1));
    dirt.position.y = 0.02;
    dirt.receiveShadow = true;
    group.add(dirt);
    const wood = mat('#8b5a2b', 0.85);
    for (let x = -lot.w / 2; x <= lot.w / 2 + 0.01; x += 2) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.1, 0.12), wood);
      post.position.set(x, 0.55, front);
      post.castShadow = true;
      group.add(post);
    }
    for (const y of [0.45, 0.9]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(lot.w, 0.08, 0.06), wood);
      rail.position.set(0, y, front);
      group.add(rail);
    }
    const isUnit = lot.id.startsWith('filial');
    const banner = makeBanner(isUnit ? 'LOTE DISPONÍVEL' : 'VENDE-SE', isUnit ? 'Espaço para uma nova unidade' : 'Terreno comercial', lot.w);
    banner.position.set(0, 1.9, front + 0.05 * lot.facing);
    if (lot.facing === -1) banner.rotation.y = Math.PI;
    group.add(banner);
    for (const s of [-1, 1]) {
      const pole = new THREE.Mesh(new THREE.BoxGeometry(0.1, 3.2, 0.1), wood);
      pole.position.set(s * Math.min(lot.w / 2 - 0.3, 3.1), 1.6, front);
      group.add(pole);
    }
    return { group, solid: false };
  }

  private rebuildPlaces() {
    const s = this.state;
    this.sig = placesSig(s);
    for (const g of this.placeObjects) {
      this.placesGroup.remove(g);
      disposeObject(g);
    }
    this.placeObjects = [];
    this.places = [];
    const solid: PlaceLot[] = [];
    for (const lot of PLACE_LOTS) {
      const spec = placeSpec(lot, s);
      if (!spec) {
        if (lot.center && s.scopeLevel < 1) continue;
        const empty = this.emptyLot(lot);
        this.placesGroup.add(empty.group);
        this.placeObjects.push(empty.group);
        if (empty.solid) solid.push(lot);
        continue;
      }
      const group = spec.kind === 'facade' ? makeFacadeBuilding(spec.opts) : makeBillboard(spec.text, spec.bg, '#ffffff', lot.w, lot.facing);
      group.position.set(lot.x, 0, lot.z);
      group.traverse((o) => (o.userData.placeId = lot.id));
      const label = labelSprite(spec.title, 0.8, { depthTest: true });
      label.position.set(lot.x, spec.h + 2.4, lot.z);
      label.visible = false;
      this.placesGroup.add(group, label);
      this.placeObjects.push(group, label);
      this.places.push({ lot, group, label, title: spec.title });
      solid.push(lot);
    }
    this.boxes = [...colliders(this.plan, solid), WATER_TOWER_BOX];
  }

  // --- Entrada -------------------------------------------------------------------------

  private bindInput() {
    const typing = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
    };
    const down = (e: KeyboardEvent) => {
      if (typing(e) || e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift'].includes(k)) {
        this.keys.add(k);
        this.moveTarget = null;
        this.onArriveTarget = null;
        if (k.startsWith('arrow')) e.preventDefault();
      }
      if ((k === 'e' || k === ' ') && !this.blocked()) {
        e.preventDefault();
        this.interact();
      }
      if (k === 'escape' && world3dStore.get().menu) patch3d({ menu: null });
    };
    const up = (e: KeyboardEvent) => this.keys.delete(e.key.toLowerCase());
    const blur = () => this.keys.clear();
    const canvas = this.renderer.domElement;
    const pdown = (e: PointerEvent) => {
      this.drag = { x: e.clientX, y: e.clientY, moved: false, button: e.button };
      canvas.setPointerCapture?.(e.pointerId);
    };
    const pmove = (e: PointerEvent) => {
      if (!this.drag) return;
      const dx = e.clientX - this.drag.x;
      const dy = e.clientY - this.drag.y;
      if (!this.drag.moved && Math.hypot(dx, dy) < 5) return;
      this.drag.moved = true;
      this.yaw -= dx * 0.006;
      this.pitch = Math.max(0.12, Math.min(1.25, this.pitch + dy * 0.004));
      this.drag.x = e.clientX;
      this.drag.y = e.clientY;
    };
    const pup = (e: PointerEvent) => {
      const d = this.drag;
      this.drag = null;
      if (!d || d.moved || d.button !== 0 || this.blocked()) return;
      this.clickAt(e.clientX, e.clientY);
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      this.dist = Math.max(4, Math.min(45, this.dist * (1 + Math.sign(e.deltaY) * 0.1)));
    };
    const ctx = (e: Event) => e.preventDefault();
    const resize = () => this.resize();
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    window.addEventListener('resize', resize);
    canvas.addEventListener('pointerdown', pdown);
    canvas.addEventListener('pointermove', pmove);
    canvas.addEventListener('pointerup', pup);
    canvas.addEventListener('wheel', wheel, { passive: false });
    canvas.addEventListener('contextmenu', ctx);
    const ro = new ResizeObserver(resize);
    ro.observe(this.host);
    this.unsubs.push(() => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
      window.removeEventListener('resize', resize);
      ro.disconnect();
    });
  }

  private blocked(): boolean {
    const ui = uiStore.get();
    return !!(ui.panel || ui.dialog || ui.monthReportOpen || world3dStore.get().menu);
  }

  private resize() {
    const w = this.host.clientWidth || window.innerWidth;
    const h = this.host.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private clickAt(cx: number, cy: number) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((cx - rect.left) / rect.width) * 2 - 1, -((cy - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = this.raycaster.intersectObjects(this.places.map((p) => p.group), true)[0];
    const placeId = hit?.object.userData.placeId as string | undefined;
    const place = placeId ? this.places.find((p) => p.lot.id === placeId) : undefined;
    if (place) {
      this.moveTarget = doorOf(place.lot);
      this.onArriveTarget = () => this.openPlace(place);
      return;
    }
    const p = new THREE.Vector3();
    if (this.raycaster.ray.intersectPlane(this.groundPlane, p)) {
      this.moveTarget = { x: p.x, z: p.z };
      this.onArriveTarget = null;
    }
  }

  private interact() {
    if (this.focused) this.openPlace(this.focused);
  }

  private openPlace(p: PlaceView) {
    const options = placeOptions(p.lot.id, () => this.state, () => patchUi({ scene: 'office' }));
    if (options.length === 1 && p.lot.id === 'hq') {
      options[0].run();
      return;
    }
    patch3d({ menu: { title: p.title, options } });
  }

  // --- Laço principal ---------------------------------------------------------------------

  private loop = () => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    const ui = uiStore.get();
    const running = isTimeRunning(ui);
    const gameSpeed = running ? ui.speed : 0;

    const tick = tickClock(dt * 1000);
    if (tick.closed) {
      const net = tick.closed.day.revenue - tick.closed.day.totalCosts;
      this.floatText(this.pos, `Fechamento do dia: ${net >= 0 ? '+' : '−'}${money(Math.abs(net))}`, net >= 0 ? '#86efac' : '#fca5a5', 3);
      this.schedule = [];
    }
    if (tick.opened) this.planDay(1);

    this.updatePlayer(dt);
    this.updateFocus();
    this.updateCustomers();
    for (const b of dueSales(uiStore.get().minute)) {
      // pedidos online, entregas e filiais: entram no caixa sem aparecer andando
      patchUi({ pendingRevenue: uiStore.get().pendingRevenue + b.amount });
      this.floatText(this.pos, salesBatchLabel(this.state, b), '#fde047', 2.6);
      sfx.sale(b.amount);
    }
    this.updateVisitor();
    this.updatePedestrians(dt);
    this.updateWalkers(dt, gameSpeed);
    this.updateCars(dt);
    this.updateSky(dt);
    this.updateFloaters(dt);
    this.updateConfetti(dt);
    this.updateCamera();
    this.renderer.render(this.scene, this.camera);
  };

  private updatePlayer(dt: number) {
    let mx = 0;
    let mz = 0;
    if (!this.blocked()) {
      const k = this.keys;
      const f = (k.has('w') || k.has('arrowup') ? 1 : 0) - (k.has('s') || k.has('arrowdown') ? 1 : 0);
      const r = (k.has('d') || k.has('arrowright') ? 1 : 0) - (k.has('a') || k.has('arrowleft') ? 1 : 0);
      if (f || r) {
        // frente = direção para onde a câmera olha
        const fx = -Math.sin(this.yaw);
        const fz = -Math.cos(this.yaw);
        // direita = (-fz, fx)
        mx = fx * f - fz * r;
        mz = fz * f + fx * r;
      } else if (this.moveTarget) {
        const dx = this.moveTarget.x - this.pos.x;
        const dz = this.moveTarget.z - this.pos.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.4) {
          this.moveTarget = null;
          const cb = this.onArriveTarget;
          this.onArriveTarget = null;
          cb?.();
        } else {
          mx = dx / d;
          mz = dz / d;
        }
      }
    }
    const len = Math.hypot(mx, mz);
    const running = this.keys.has('shift');
    if (len > 0) {
      mx /= len;
      mz /= len;
      const sp = running ? RUN : WALK;
      const next = resolveCollision({ x: this.pos.x + mx * sp * dt, z: this.pos.z + mz * sp * dt }, PLAYER_R, this.boxes);
      this.pos = next;
      const target = Math.atan2(mx, mz);
      let diff = target - this.heading;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      this.heading += diff * Math.min(1, dt * 12);
    }
    this.player.root.position.set(this.pos.x, groundHeight(this.pos.x, this.pos.z), this.pos.z);
    this.player.root.rotation.y = this.heading;
    this.player.animate(dt, len > 0 ? (running ? 2 : 1) : 0);
    this.playerLabel.position.set(this.pos.x, 2.45 + this.player.root.position.y, this.pos.z);
  }

  private updateFocus() {
    let best: PlaceView | null = null;
    let bestD = 3.4;
    for (const p of this.places) {
      const d = doorOf(p.lot);
      const dist = Math.hypot(d.x - this.pos.x, d.z - this.pos.z);
      if (dist < bestD) {
        bestD = dist;
        best = p;
      }
      const near = Math.hypot(p.lot.x - this.pos.x, p.lot.z - this.pos.z) < 42;
      if (p.label.visible !== near) p.label.visible = near;
    }
    if (best !== this.focused) {
      this.focused = best;
      const opts = best ? placeOptions(best.lot.id, () => this.state, () => undefined) : [];
      patch3d({ prompt: best ? `${best.title} · ${opts.length === 1 ? opts[0].label : 'ver opções'}` : null });
    }
  }

  private updateCamera() {
    const tx = this.pos.x;
    const tz = this.pos.z;
    // Se um prédio ficar entre a câmera e o jogador, a câmera chega mais perto:
    // percorre a linha de visão a partir do jogador e para antes da primeira parede.
    const sx = Math.sin(this.yaw) * Math.cos(this.pitch);
    const sz = Math.cos(this.yaw) * Math.cos(this.pitch);
    const sy = Math.sin(this.pitch);
    const reach = this.dist + 1;
    const near = this.boxes.filter((b) => b.maxX > tx - reach && b.minX < tx + reach && b.maxZ > tz - reach && b.minZ < tz + reach && b.maxX - b.minX > 1.5);
    let dist = this.dist;
    for (let t = 0.8; t <= this.dist; t += 0.4) {
      if (1.5 + sy * t > 16) break;
      const cx = tx + sx * t;
      const cz = tz + sz * t;
      if (near.some((b) => cx > b.minX - 0.25 && cx < b.maxX + 0.25 && cz > b.minZ - 0.25 && cz < b.maxZ + 0.25)) {
        dist = Math.max(2.5, t - 0.5);
        break;
      }
    }
    this.camDist += (dist - this.camDist) * (dist < this.camDist ? 0.5 : 0.08);
    const cy = Math.sin(this.pitch) * this.camDist;
    const flat = Math.cos(this.pitch) * this.camDist;
    this.camera.position.set(tx + Math.sin(this.yaw) * flat, Math.max(1.2, 1.6 + cy), tz + Math.cos(this.yaw) * flat);
    this.camera.lookAt(tx, 1.5, tz);
    this.sky.mesh.position.copy(this.camera.position);
  }

  // --- Céu, luz e chuva ----------------------------------------------------------------------

  private updateSky(dt: number) {
    const ui = uiStore.get();
    const s = this.state;
    const rainy = isRainyDay(s.seed, s.month, s.world.day);
    const sky = skyAt(ui.minute, rainy);
    const key = `${Math.floor(ui.minute / 4)}|${rainy}`;
    const d = this.sunDir.set(sky.sun.x, sky.sun.y, sky.sun.z).normalize();
    if (key !== this.skyKey) {
      this.skyKey = key;
      const horizon = new THREE.Color(sky.sky);
      this.scene.background = horizon;
      const fog = this.scene.fog as THREE.Fog;
      fog.color.copy(horizon);
      fog.far = rainy ? 240 : 430;
      this.sky.set(sky.zenith, sky.sky, d, sky.night ? 0 : rainy ? 0.15 : 1);
      this.sun.intensity = sky.sunIntensity;
      this.hemi.intensity = sky.ambient;
      this.hemi.color.set(sky.night ? '#6d7fc4' : '#cfe8ff');
      this.hemi.groundColor.set(sky.night ? '#1f2a44' : '#6b8f4e');
      this.sun.color.set(sky.night ? '#9fb4ff' : '#fff4d6');
      const cloud = this.clouds.material;
      cloud.color.set(sky.night ? '#3b4256' : rainy ? '#9ca3af' : mixColor('#ffffff', sky.sky, 0.25));
      cloud.emissiveIntensity = sky.night ? 0.03 : rainy ? 0.15 : 0.35;
      this.nightOn = sky.night || ui.minute > 17.8 * 60 || ui.minute < 6.2 * 60;
      this.stars.visible = sky.night && !rainy;
      setNightLights(this.nightOn);
      for (const c of this.cars) for (const l of c.lights) l.visible = this.nightOn;
      if (rainy !== this.rainy) this.setRain(rainy);
    }
    this.clouds.group.rotation.y += dt * 0.004;
    this.lampTimer -= dt;
    if (this.lampTimer <= 0) {
      this.lampTimer = 0.5;
      const near = [...this.plan.lamps].sort((a, b) => Math.hypot(a.x - this.pos.x, a.z - this.pos.z) - Math.hypot(b.x - this.pos.x, b.z - this.pos.z)).slice(0, this.lampLights.length);
      this.lampLights.forEach((l, i) => {
        const p = near[i];
        if (p) l.position.set(p.x, 4.9, p.z);
        l.intensity = this.nightOn && p ? 40 : 0;
      });
    }
    this.sun.position.set(this.pos.x + d.x * 120, d.y * 120, this.pos.z + d.z * 120);
    this.sun.target.position.set(this.pos.x, 0, this.pos.z);
    if (this.rain) {
      const pos = this.rain.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = pos.array as Float32Array;
      for (let i = 0; i < arr.length; i += 6) {
        arr[i + 1] -= 32 * dt;
        arr[i + 4] -= 32 * dt;
        if (arr[i + 4] < 0) {
          const x = this.pos.x + (Math.random() * 2 - 1) * 40;
          const z = this.pos.z + (Math.random() * 2 - 1) * 40;
          const y = 18 + Math.random() * 10;
          arr.set([x, y, z, x + 0.1, y - 0.9, z], i);
        }
      }
      pos.needsUpdate = true;
    }
  }

  private setRain(on: boolean) {
    this.rainy = on;
    if (this.rain) {
      this.scene.remove(this.rain);
      disposeObject(this.rain);
      this.rain = null;
    }
    if (!on) return;
    const n = 1400;
    const arr = new Float32Array(n * 6);
    for (let i = 0; i < n; i++) {
      const x = this.pos.x + (Math.random() * 2 - 1) * 40;
      const z = this.pos.z + (Math.random() * 2 - 1) * 40;
      const y = Math.random() * 28;
      arr.set([x, y, z, x + 0.1, y - 0.9, z], i * 6);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    this.rain = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: '#c7d2fe', transparent: true, opacity: 0.55 }));
    this.rain.frustumCulled = false;
    this.scene.add(this.rain);
  }

  // --- Carros --------------------------------------------------------------------------------

  private spawnCars() {
    const colors = ['#ef4444', '#3b82f6', '#f8fafc', '#111827', '#f59e0b', '#10b981', '#6b7280'];
    for (let i = 0; i < 7; i++) {
      const { root, lights } = makeCar(colors[i % colors.length]);
      const dir: 1 | -1 = i % 2 === 0 ? 1 : -1;
      // mão de direção brasileira: quem vai para +x anda do lado +z
      const lane = i < 5 ? AVENUE_Z + dir * LANES.moving : CENTER_AVENUE_Z + dir * 2;
      const car = { root, lights, lane, x: -WORLD_HALF + ((i * 47) % (WORLD_HALF * 2)), dir, speed: 9 + (i % 3) * 2.5 };
      root.rotation.y = dir === 1 ? Math.PI / 2 : -Math.PI / 2;
      this.cars.push(car);
      this.scene.add(root);
    }
  }

  private updateCars(dt: number) {
    const paused = this.blocked();
    for (const c of this.cars) {
      if (!paused) {
        // freia perto do jogador atravessando
        const ahead = c.x + c.dir * 6;
        const near = Math.abs(this.pos.z - c.lane) < 2.2 && Math.abs(this.pos.x - ahead) < 5;
        if (!near) c.x += c.dir * c.speed * dt;
        if (c.x > WORLD_HALF + 10) c.x = -WORLD_HALF - 10;
        if (c.x < -WORLD_HALF - 10) c.x = WORLD_HALF + 10;
      }
      c.root.position.set(c.x, ROAD_Y, c.lane);
    }
  }

  // --- Pessoas -------------------------------------------------------------------------------

  private makeWalker(look: Look, kind: WalkerKind, start: Vec2, path: Vec2[], speed: number): Walker {
    const ch = makeCharacter(look);
    ch.root.position.set(start.x, groundHeight(start.x, start.z), start.z);
    this.scene.add(ch.root);
    const w: Walker = { ch, kind, path, speed };
    this.walkers.push(w);
    return w;
  }

  private removeWalker(w: Walker) {
    this.scene.remove(w.ch.root);
    disposeObject(w.ch.root);
    this.walkers = this.walkers.filter((x) => x !== w);
    if (this.visitor === w) this.visitor = null;
  }

  private updateWalkers(dt: number, gameSpeed: number) {
    for (const w of [...this.walkers]) {
      const factor = w.kind === 'pedestrian' || w.kind === 'visitor' || w.kind === 'crowd' ? (this.blocked() ? 0 : 1) : Math.min(2, gameSpeed);
      if (w.wait && w.wait > 0) {
        w.wait -= dt * Math.max(factor, 0);
        w.ch.animate(dt, 0);
        continue;
      }
      const target = w.path[0];
      if (!target) {
        w.ch.animate(dt, 0);
        continue;
      }
      const p = w.ch.root.position;
      const dx = target.x - p.x;
      const dz = target.z - p.z;
      const d = Math.hypot(dx, dz);
      const step = w.speed * dt * factor;
      if (d <= step || d < 0.05) {
        p.x = target.x;
        p.z = target.z;
        w.path.shift();
        if (!w.path.length) {
          const cb = w.onArrive;
          w.onArrive = undefined;
          cb?.();
          if (w.vanish) this.removeWalker(w);
        }
      } else if (step > 0) {
        p.x += (dx / d) * step;
        p.z += (dz / d) * step;
        w.ch.root.rotation.y = Math.atan2(dx, dz);
      }
      p.y = groundHeight(p.x, p.z);
      w.ch.animate(dt, step > 0 && d > 0.05 ? 1 : 0);
    }
  }

  private planDay(fraction: number) {
    const plan = planCustomers(this.state, uiStore.get().minute, fraction);
    this.schedule = plan.times;
    this.value = plan.value;
  }

  private updateCustomers() {
    const minute = uiStore.get().minute;
    while (this.schedule.length && isBusinessHours(minute) && Math.abs(this.schedule[0]) <= minute) {
      const t = this.schedule.shift()!;
      this.spawnCustomer(t < 0);
    }
    if (minute >= CLOSE) this.schedule = [];
  }

  private spawnCustomer(angry: boolean) {
    const hq = this.places.find((p) => p.lot.id === 'hq');
    if (!hq) return;
    const door = doorOf(hq.lot);
    const fromLeft = Math.random() < 0.5;
    const start = { x: fromLeft ? door.x - 55 : door.x + 55, z: SIDEWALK_S - 0.3 + Math.random() * 0.6 };
    const w = this.makeWalker(randomLook(hashRandom(String(Math.random()))), angry ? 'angry' : 'customer', start, [{ x: door.x + (Math.random() - 0.5), z: start.z }, door], 3.2 + Math.random());
    w.onArrive = () => {
      if (angry) {
        this.floatText(door, 'Está lotado… volto outro dia.', '#fca5a5', 2);
        w.wait = 1.2;
        w.path = [{ x: start.x, z: SIDEWALK_S }];
        w.vanish = true;
        return;
      }
      patchUi({ pendingRevenue: uiStore.get().pendingRevenue + this.value });
      if (this.value >= 1) this.floatText(door, `+${money(this.value)}`, '#fde047', 1.4);
      sfx.sale(this.value);
      w.vanish = true;
    };
  }

  private updatePedestrians(dt: number) {
    this.pedestrianTimer -= dt;
    const count = this.walkers.filter((w) => w.kind === 'pedestrian').length;
    const minute = uiStore.get().minute;
    const max = minute < 6 * 60 || minute > 21 * 60 ? 3 : 10;
    if (this.pedestrianTimer > 0 || count >= max || this.blocked()) return;
    this.pedestrianTimer = 1.2 + Math.random() * 2;
    const side = Math.random() < 0.5 ? SIDEWALK_S - 0.3 : SIDEWALK_N + 0.3;
    const dir = Math.random() < 0.5 ? 1 : -1;
    const x0 = this.pos.x - dir * (35 + Math.random() * 15);
    const w = this.makeWalker(randomLook(hashRandom(`p${Math.random()}`)), 'pedestrian', { x: x0, z: side }, [{ x: this.pos.x + dir * 50, z: side }], 1.6 + Math.random() * 0.8);
    w.vanish = true;
  }

  // --- Visitante de evento -------------------------------------------------------------------

  private updateVisitor() {
    const s = this.state;
    const ui = uiStore.get();
    if (this.visitor || !s.pendingEvent || s.world.eventDay === null || s.world.day < s.world.eventDay || ui.minute < 600 || !isBusinessHours(ui.minute) || ui.dialog || ui.panel)
      return;
    if (!getEvent(s.pendingEvent.eventId)) return;
    const look: Look = { ...withGender(randomLook(hashRandom(s.pendingEvent.eventId)), speakerFor(s.pendingEvent.eventId).gender), style: 'social', accessory: 'briefcase' };
    const start = { x: this.pos.x + 30, z: SIDEWALK_S };
    const meet = { x: this.pos.x + 1.6, z: this.pos.z };
    const w = this.makeWalker(look, 'visitor', start, [{ x: meet.x, z: SIDEWALK_S }, meet], 3.6);
    this.visitor = w;
    this.visitorState = 'coming';
    w.onArrive = () => {
      this.visitorState = 'talking';
      w.ch.root.lookAt(this.pos.x, 0, this.pos.z);
      this.heading = Math.atan2(meet.x - this.pos.x, meet.z - this.pos.z);
      this.floatText(meet, '!', '#fbbf24', 1);
      window.setTimeout(() => {
        if (!this.disposed) openEventDialog('');
      }, 500);
    };
  }

  private onDialogClosed() {
    const v = this.visitor;
    if (!v || this.visitorState !== 'talking') return;
    this.visitorState = 'leaving';
    v.wait = 0.8;
    v.path = [{ x: v.ch.root.position.x, z: SIDEWALK_S }, { x: v.ch.root.position.x + 40, z: SIDEWALK_S }];
    v.vanish = true;
  }

  // --- Efeitos -------------------------------------------------------------------------------

  private floatText(at: Vec2, text: string, color: string, height = 2) {
    const sprite = labelSprite(text, 0.7, { color, bg: 'rgba(5,7,15,0.72)' });
    sprite.position.set(at.x, height + 1.4, at.z);
    this.scene.add(sprite);
    this.floaters.push({ sprite, life: 2.4, rise: 0.8 });
  }

  private updateFloaters(dt: number) {
    for (const f of [...this.floaters]) {
      f.life -= dt;
      f.sprite.position.y += f.rise * dt;
      (f.sprite.material as THREE.SpriteMaterial).opacity = Math.min(1, f.life / 0.6);
      if (f.life <= 0) {
        this.scene.remove(f.sprite);
        disposeObject(f.sprite);
        this.floaters = this.floaters.filter((x) => x !== f);
      }
    }
  }

  private celebrate() {
    if (this.confetti) {
      this.scene.remove(this.confetti.points);
      disposeObject(this.confetti.points);
    }
    const n = 160;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const vel = new Float32Array(n * 3);
    const palette = ['#f43f5e', '#fbbf24', '#34d399', '#60a5fa', '#a78bfa'].map((c) => new THREE.Color(c));
    for (let i = 0; i < n; i++) {
      pos.set([this.pos.x, 2.2, this.pos.z], i * 3);
      const a = Math.random() * Math.PI * 2;
      const sp = 2 + Math.random() * 4;
      vel.set([Math.cos(a) * sp, 5 + Math.random() * 5, Math.sin(a) * sp], i * 3);
      const c = palette[i % palette.length];
      col.set([c.r, c.g, c.b], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const points = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.25, vertexColors: true }));
    this.scene.add(points);
    this.confetti = { points, vel, life: 2.2 };
  }

  private updateConfetti(dt: number) {
    const c = this.confetti;
    if (!c) return;
    c.life -= dt;
    const attr = c.points.geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    for (let i = 0; i < arr.length; i += 3) {
      c.vel[i + 1] -= 9.8 * dt;
      arr[i] += c.vel[i] * dt;
      arr[i + 1] = Math.max(0.05, arr[i + 1] + c.vel[i + 1] * dt);
      arr[i + 2] += c.vel[i + 2] * dt;
    }
    attr.needsUpdate = true;
    if (c.life <= 0) {
      this.scene.remove(c.points);
      disposeObject(c.points);
      this.confetti = null;
    }
  }

  private playQuickAction(id: string) {
    const label: Record<string, string> = { panfletos: 'Panfletos na rua!', feira: 'Estande montado na feira!', influencer: 'Influenciador gravando!' };
    this.floatText(this.pos, label[id] ?? 'Ação de marketing em andamento!', '#c4b5fd', 2.4);
    for (let i = 0; i < 5; i++) {
      const start = { x: this.pos.x + (i % 2 ? -1 : 1) * (16 + i * 3), z: SIDEWALK_S + (i % 2 ? 0.4 : -0.4) };
      const w = this.makeWalker(randomLook(hashRandom(`crowd${i}${Math.random()}`)), 'crowd', start, [{ x: this.pos.x + (i - 2) * 1.1, z: this.pos.z + 1.6 }], 3.4);
      w.onArrive = () => {
        w.wait = 2 + Math.random();
        w.path = [start];
        w.vanish = true;
      };
    }
    window.setTimeout(() => !this.disposed && isBusinessHours(uiStore.get().minute) && this.planDay(remainingDayFraction()), 500);
  }

  private onStateChange() {
    const s = gameStore.get();
    if (!s || this.disposed) return;
    if (placesSig(s) !== this.sig) {
      this.rebuildPlaces();
      this.celebrate();
    }
  }
}
