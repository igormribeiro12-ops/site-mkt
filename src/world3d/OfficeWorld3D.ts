// Escritório em 3D (Three.js): a loja da empresa vista em terceira pessoa,
// com a fachada de vidro, a calçada e a rua na frente. Segue as MESMAS regras
// do escritório 2D (OfficeScene): móveis, clientes, fila no caixa,
// funcionários nos postos, visitantes de eventos, trabalho do fundador, modo
// construir/organizar, dia e noite. A economia continua no motor (src/game).

import * as THREE from 'three';
import { addWork, buyFurniture, moveFurniture, sellFurniture } from '../game/engine';
import { getEvent } from '../game/events';
import { type FurnitureDef, type Spot, getFurniture } from '../game/furniture';
import { type Tile, canPlace, findPath } from '../game/layout';
import { rngFor } from '../game/rng';
import type { GameState, PlacedItem, RoleId } from '../game/types';
import { characterThumb } from '../screens/play/thumbs';
import { gameStore, isTimeRunning, patchUi, uiStore } from '../state/store';
import { applyGameAction, doQuickAction, openEventDialog, speakerFor } from '../world/actions';
import { type Look, randomLook } from '../world/art/characters';
import { hashRandom } from '../world/art/draw';
import { EV, bus } from '../world/bus';
import { CLOSE, isBusinessHours, lightingAt } from '../world/clock';
import { dueSales, planCustomers, salesBatchLabel } from '../world/customerPlan';
import { remainingDayFraction, tickClock } from '../world/dayCycle';
import { ROLE_LOOK, roleTitle, withGender } from '../world/roleLooks';
import { sfx } from '../world/sound';
import { ghostMaterial, makeFurniture, seatInfo } from './furniture3d';
import { isRainyDay, mixColor, skyAt } from './layout';
import {
  StaticBatch,
  asphaltMaterial,
  boxUV,
  disposeObject,
  glassMat,
  labelSprite,
  makeCar,
  makeClouds,
  makeFacadeBuilding,
  makeHills,
  makeHouse,
  makeProp,
  makeSkyDome,
  mat,
  setNightLights,
  sharedMat,
  texturedMaterial,
  windowMat,
} from './models';
import {
  MARGIN,
  type OfficeDims,
  TILE,
  TOP,
  type Vec2,
  WALL_H,
  WALL_T,
  buildGrid,
  canStandAt,
  ghostTile,
  interiorTile,
  itemCenter,
  officeDims,
  roomBounds,
  spotPoint,
  tileToWorld,
  worldToTile,
} from './officeLayout';
import { type Face, Person } from './people3d';
import { patch3d, world3dStore } from './store';
import { floorTexture, grassTexture, plasterTexture, sidewalkTexture, signTexture, stripeTexture } from './textures';

/** Velocidades (m/s) equivalentes às da cena 2D. */
const PLAYER_SPEED = 4.1;
const PLAYER_RUN = 6.4;
const ROAD_Y = -0.15;
const CURB_Z = 3.0;
const LANES = { west: 5.2, east: 8.6 };

interface MenuOption {
  label: string;
  run: () => void;
}

interface Interactable {
  id: string;
  label: string;
  stand: Vec2;
  face: Face;
  options: MenuOption[];
}

interface FurnitureView {
  item: PlacedItem;
  def: FurnitureDef;
  group: THREE.Group;
}

interface Customer {
  p: Person;
  state: 'arrive' | 'browse' | 'toCounter' | 'queue' | 'pay' | 'leave';
  value: number;
  angry: boolean;
  wait: number;
  seat?: { stand: Vec2; approach: Vec2 };
  spotKey?: string;
  curious?: boolean;
  /** Subiu de elevador: some até descer (volta neste ponto). */
  upstairs?: Vec2;
}

interface Employee {
  p: Person;
  role: RoleId;
  index: number;
  stationId: string | null;
  state: 'arriving' | 'working' | 'idle' | 'leaving' | 'away';
  nextMove: number;
}

interface Effect {
  obj: THREE.Object3D;
  life: number;
  total: number;
  vel?: THREE.Vector3;
  grow?: number;
  spin?: number;
}

const ROLE_LINES: Record<RoleId, string[]> = {
  atendente: ['Atendimento caprichado hoje!', 'Os clientes estão gostando.', 'Mais um cliente satisfeito!'],
  vendedor: ['Converti mais alguns contatos!', 'Tem muita gente interessada.', 'Bora bater a meta!'],
  marketing: ['Preparando o próximo post!', 'O engajamento está subindo.', 'Tenho uma ideia de campanha!'],
  desenvolvedor: ['Melhorando o produto…', 'Corrigi um problema hoje.', 'A qualidade está subindo!'],
  gerente: ['Organizando a operação.', 'Os custos estão sob controle.', 'Equipe alinhada!'],
  financeiro: ['Renegociei os juros com o banco!', 'O caixa está fechando no azul.', 'Planilha em dia!'],
  logistica: ['As entregas estão no prazo.', 'Achei um frete mais barato!', 'Estoque organizado!'],
};
const CUSTOMER_HAPPY = ['Adorei!', 'Voltarei com certeza!', 'Ótimo atendimento!', 'Que lugar legal!', 'Valeu a pena!'];
const CURIOUS_LINES = ['Só estou olhando!', 'Volto outro dia.', 'Interessante…', 'Vou contar para os amigos.'];
const CUSTOMER_ANGRY = ['Fila muito grande!', 'Demorou demais…', 'Não consegui ser atendido.'];
const NEIGHBOR_NAMES = ['Padaria Pão Quente', 'Farmácia Vida', 'Ótica Visão', 'Papelaria Central'];

export class OfficeWorld3D {
  private renderer!: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(50, 1, 0.2, 700);
  private sun = new THREE.DirectionalLight('#fff4d6', 2);
  private hemi = new THREE.HemisphereLight('#dbeafe', '#7a6a55', 0.8);
  private sky!: ReturnType<typeof makeSkyDome>;
  private clouds!: ReturnType<typeof makeClouds>;
  private stars!: THREE.Points;
  private dims: OfficeDims = officeDims(0);
  private grid: boolean[][] = [];
  private accent = '#7c3aed';
  private roomGroup = new THREE.Group();
  private outdoorGroup = new THREE.Group();
  private furnitureGroup = new THREE.Group();
  private peopleGroup = new THREE.Group();
  private fxGroup = new THREE.Group();
  private walls: { group: THREE.Group; side: 'left' | 'right' | 'back' | 'front' }[] = [];
  private doorPivot = new THREE.Group();
  private doorSign: THREE.Mesh | null = null;
  private doorOpen = 0;
  private roomLights: THREE.PointLight[] = [];
  private furnitureLights: THREE.PointLight[] = [];
  private furniture = new Map<string, FurnitureView>();
  private interactables: Interactable[] = [];
  private focused: Interactable | null = null;
  private player!: Person;
  private working: { kind: 'desk' | 'counter' | 'production'; minuteAcc: number; itemId: string } | null = null;
  private customers: Customer[] = [];
  private schedule: number[] = [];
  private visualValue = 0;
  private employees: Employee[] = [];
  private visitor: { p: Person; eventId: string; state: 'coming' | 'talking' | 'leaving' } | null = null;
  private extras: Person[] = [];
  private cars: { root: THREE.Group; lights: THREE.Mesh[]; dir: 1 | -1; speed: number }[] = [];
  private ghost: { type: string; moveId?: string; group: THREE.Group; area: THREE.Mesh; lines: THREE.LineSegments; ok: boolean; tile: Tile } | null = null;
  private effects: Effect[] = [];
  private timers: { at: number; fn: () => void }[] = [];
  private clock = 0;
  private keys = new Set<string>();
  private yaw = 0;
  private pitch = 0.78;
  private dist = 13;
  private camTarget = new THREE.Vector3();
  private drag: { x: number; y: number; moved: boolean; button: number } | null = null;
  private raycaster = new THREE.Raycaster();
  private floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private pointer: { x: number; y: number } | null = null;
  private hoverTimer = 0;
  private unsubs: (() => void)[] = [];
  private raf = 0;
  private last = performance.now();
  private disposed = false;
  private lastInfra = -1;
  private roomSig = '';
  private furnitureSig = '';
  private employeeSig = '';
  private econSig = '';
  private skyKey = '';
  private lightsOn = false;
  private rain: THREE.LineSegments | null = null;
  private rainy = false;
  private ambientTimer = 1.5;
  private curiousTimer = 30;
  private idleTime = 0;
  private replanAt = 0;
  private confetti: { points: THREE.Points; vel: Float32Array; life: number } | null = null;

  constructor(private host: HTMLElement) {}

  private get state(): GameState {
    return gameStore.get()!;
  }

  // --- Coordenadas ------------------------------------------------------------------

  private tc(tx: number, ty: number): Vec2 {
    return tileToWorld(this.dims, tx, ty);
  }

  private toTile(x: number, z: number): Tile {
    return worldToTile(this.dims, x, z);
  }

  private pathPoints(from: Vec2, to: Tile): Vec2[] | null {
    const path = findPath(this.grid, this.toTile(from.x, from.z), to);
    return path ? path.slice(1).map((t) => this.tc(t.x, t.y)) : null;
  }

  /** Um ponto fora da grade, para as pessoas chegarem/saírem andando pela calçada. */
  private offstage(side: -1 | 1, row: number): Vec2 {
    const z = this.tc(0, row).z;
    return { x: side * ((this.dims.cols / 2) * TILE + 14), z };
  }

  private later(ms: number, fn: () => void) {
    this.timers.push({ at: this.clock + ms / 1000, fn });
  }

  // --- Ciclo de vida ---------------------------------------------------------------------

  start() {
    const s = this.state;
    this.accent = s.company.logo.primary;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    const canvas = this.renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.touchAction = 'none';
    canvas.setAttribute('aria-label', 'Escritório em 3D');
    this.host.appendChild(canvas);

    this.scene.fog = new THREE.Fog('#cfe3f4', 60, 260);
    this.scene.add(this.hemi, this.sun, this.sun.target);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -24;
    sc.right = 24;
    sc.top = 24;
    sc.bottom = -24;
    sc.near = 1;
    sc.far = 120;
    this.sun.shadow.bias = -0.0005;
    this.sky = makeSkyDome();
    this.scene.add(this.sky.mesh);
    this.clouds = makeClouds(rngFor(s.seed, 5, 35));
    this.scene.add(this.clouds.group);
    this.buildStars();
    this.scene.add(this.outdoorGroup, this.roomGroup, this.furnitureGroup, this.peopleGroup, this.fxGroup);

    this.buildRoom();
    this.syncFurniture(true);
    patchUi({ scene: 'office' });

    const desk = s.world.furniture.find((f) => f.type === 'mesa_fundador');
    const startTile = desk ? interiorTile(desk.x + 1, desk.y + 1) : { x: this.dims.door.x, y: this.dims.door.y - 1 };
    const start = this.tc(startTile.x, startTile.y);
    this.player = new Person(this.peopleGroup, { ...s.avatar }, start.x, start.z, s.player.name || 'Você', 'rgba(124,58,237,0.85)');
    this.player.speed = PLAYER_SPEED;
    this.player.face('down');
    this.camTarget.set(start.x, 1.2, start.z);

    this.bindInput();
    this.resize();
    this.syncEmployees(true);
    this.planDay(remainingDayFraction());
    this.unsubs.push(gameStore.subscribe(() => this.onStateChange()));
    this.unsubs.push(uiStore.subscribe(() => this.onUiChange()));
    this.unsubs.push(bus.on(EV.quickAction, (p) => this.playQuickAction(p as string)));
    this.unsubs.push(bus.on(EV.celebrate, () => this.celebrate()));
    this.unsubs.push(bus.on(EV.dialogClosed, (p) => this.onDialogClosed(p as { mood?: 'good' | 'bad' } | undefined)));
    patch3d({ loading: false, failed: false, prompt: null, menu: null });
    const pending = uiStore.get().buildItem;
    if (pending) this.startGhost(pending);
    this.last = performance.now();
    this.loop();
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.unsubs.forEach((u) => u());
    this.unsubs = [];
    if (this.ghost) patchUi({ buildItem: null });
    patch3d({ prompt: null, menu: null });
    disposeObject(this.scene);
    this.renderer?.dispose();
    this.renderer?.domElement.remove();
  }

  // --- Cenário --------------------------------------------------------------------------

  private roomKey(s: GameState) {
    return [s.infraLevel, s.world.wallColor, s.world.floorStyle, s.company.name, s.company.logo.primary, s.company.logo.secondary].join('|');
  }

  private buildRoom() {
    const s = this.state;
    for (const g of [this.roomGroup, this.outdoorGroup]) {
      for (const c of [...g.children]) {
        g.remove(c);
        disposeObject(c);
      }
    }
    this.walls = [];
    this.roomLights = [];
    this.roomSig = this.roomKey(s);
    this.lastInfra = s.infraLevel;
    this.dims = officeDims(s.infraLevel);
    this.accent = s.company.logo.primary;
    const d = this.dims;
    const b = roomBounds(d);
    const roomW = b.right - b.left;
    const roomD = -b.back;
    const cx = (b.left + b.right) / 2;
    const wallMat = texturedMaterial(`plaster-${s.world.wallColor}`, plasterTexture(s.world.wallColor), 0.9);
    const trim = mat('#3a3150', 0.7);

    // --- piso ---
    const floorMat = sharedMat(`floor-${s.world.floorStyle}`, () => new THREE.MeshStandardMaterial({ map: floorTexture(s.world.floorStyle), roughness: s.world.floorStyle === 'piso' ? 0.35 : 0.8 }));
    const floor = new THREE.Mesh(boxUV(roomW, 0.12, roomD, TILE * 2), floorMat);
    floor.position.set(cx, -0.06, b.back / 2);
    floor.receiveShadow = true;
    this.roomGroup.add(floor);

    // --- paredes (cortadas quando a câmera está do lado de fora) ---
    const wall = (side: 'left' | 'right' | 'back', w: number, d2: number, x: number, z: number, extra?: (g: THREE.Group) => void) => {
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      const m = new THREE.Mesh(boxUV(w, WALL_H, d2, 2), wallMat);
      m.position.y = WALL_H / 2;
      m.castShadow = true;
      m.receiveShadow = true;
      g.add(m);
      const top = new THREE.Mesh(new THREE.BoxGeometry(w + 0.02, 0.1, d2 + 0.02), trim);
      top.position.y = WALL_H + 0.05;
      g.add(top);
      const base = new THREE.Mesh(new THREE.BoxGeometry(side === 'back' ? w : w + 0.04, 0.14, side === 'back' ? d2 + 0.04 : d2), mat('#e7e5e4', 0.7));
      base.position.y = 0.07;
      g.add(base);
      extra?.(g);
      this.roomGroup.add(g);
      this.walls.push({ group: g, side });
    };
    wall('back', roomW + WALL_T * 2, WALL_T, cx, b.back - WALL_T / 2, (g) => {
      // letreiro da empresa e janelas no fundo
      const { texture, aspect } = signTexture(s.company.name, s.company.logo.primary, '#ffffff');
      texture.userData.cached = true;
      const sw = Math.min(roomW * 0.5, 1.0 * aspect);
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(sw, sw / aspect), sharedMat(`officesign-${s.company.name}-${s.company.logo.primary}`, () => new THREE.MeshStandardMaterial({ map: texture, roughness: 0.5 })));
      sign.position.set(0, 2.3, WALL_T / 2 + 0.02);
      g.add(sign);
      for (let ix = 1; ix < d.W - 1; ix += 3) {
        const x = this.tc(MARGIN + 1 + ix, 0).x + TILE / 2 - cx;
        if (Math.abs(x) < sw / 2 + 1.1) continue;
        const win = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.2, 0.05), windowMat);
        win.position.set(x, 1.9, WALL_T / 2 + 0.01);
        g.add(win);
        const sill = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.08, 0.16), mat('#e7e5e4', 0.7));
        sill.position.set(x, 1.27, WALL_T / 2 + 0.06);
        g.add(sill);
      }
    });
    wall('left', WALL_T, roomD, b.left - WALL_T / 2, b.back / 2);
    wall('right', WALL_T, roomD, b.right + WALL_T / 2, b.back / 2);

    // --- fachada de vidro com porta, toldo e letreiro ---
    const front = new THREE.Group();
    const door = this.tc(d.door.x, d.door.y);
    const doorL = door.x - TILE / 2;
    const doorR = door.x + TILE / 2;
    const facadeDark = mat(mixColor(s.world.wallColor, '#1f1a2e', 0.45), 0.8);
    const glass = sharedMat('storefront', () => new THREE.MeshStandardMaterial({ color: '#cfe8ff', transparent: true, opacity: 0.18, roughness: 0.05, metalness: 0.1, depthWrite: false }));
    const segs: [number, number][] = [
      [b.left - WALL_T, doorL],
      [doorR, b.right + WALL_T],
    ];
    for (const [x0, x1] of segs) {
      const w = x1 - x0;
      const mx = (x0 + x1) / 2;
      const low = new THREE.Mesh(boxUV(w, 0.55, WALL_T, 2), facadeDark);
      low.position.set(mx, 0.275, 0);
      low.castShadow = true;
      front.add(low);
      const pane = new THREE.Mesh(new THREE.BoxGeometry(w, 2.05, 0.04), glass);
      pane.position.set(mx, 1.575, 0);
      pane.renderOrder = 2;
      front.add(pane);
      for (let x = x0 + 0.04; x <= x1 + 0.01; x += Math.max(1.2, w / Math.max(1, Math.round(w / 2.4)))) {
        const mull = new THREE.Mesh(new THREE.BoxGeometry(0.07, 2.05, 0.1), trim);
        mull.position.set(Math.min(x, x1 - 0.04), 1.575, 0);
        front.add(mull);
      }
    }
    const header = new THREE.Mesh(boxUV(roomW + WALL_T * 2, WALL_H - 2.6 + 0.9, WALL_T + 0.04, 2), facadeDark);
    header.position.set(cx, 2.6 + (WALL_H - 2.6 + 0.9) / 2, 0);
    header.castShadow = true;
    // parte de cima da fachada (some quando o jogador está dentro da loja)
    const frontTop = new THREE.Group();
    this.walls.push({ group: frontTop, side: 'front' });
    front.add(frontTop);
    frontTop.add(header);
    // letreiro na fachada
    const { texture, aspect } = signTexture(s.company.name, '#111827', s.company.logo.primary === '#111827' ? '#ffffff' : s.company.logo.primary);
    texture.userData.cached = true;
    const fw = Math.min(roomW - 1, 0.8 * aspect);
    const fsign = new THREE.Mesh(new THREE.PlaneGeometry(fw, fw / aspect), sharedMat(`facade-${s.company.name}-${s.company.logo.primary}`, () => new THREE.MeshStandardMaterial({ map: texture, roughness: 0.5, emissive: new THREE.Color('#ffffff'), emissiveMap: texture, emissiveIntensity: 0.15 })));
    fsign.position.set(cx, 3.35, WALL_T / 2 + 0.03);
    frontTop.add(fsign);
    // toldo listrado na cor da marca
    const awning = sharedMat(`awning-office-${s.company.logo.primary}`, () => new THREE.MeshStandardMaterial({ map: stripeTexture(s.company.logo.primary, '#ffffff'), roughness: 0.85, side: THREE.DoubleSide }));
    const aw = new THREE.Mesh(boxUV(Math.min(roomW, 9), 0.04, 1.3, 1), awning);
    aw.position.set(door.x, 2.75, 0.65);
    aw.rotation.x = 0.35;
    aw.castShadow = true;
    frontTop.add(aw);
    // porta de vidro (abre quando alguém chega perto)
    this.doorPivot = new THREE.Group();
    this.doorPivot.position.set(doorL + 0.04, 0, 0);
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(TILE - 0.1, 2.5, 0.05), glassMat);
    leaf.position.set((TILE - 0.1) / 2, 1.25, 0);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(TILE - 0.06, 2.54, 0.04), trim);
    frame.position.set((TILE - 0.1) / 2, 1.25, -0.01);
    frame.scale.set(1, 1, 0.5);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.4, 0.08), mat('#d1d5db', 0.3, 0.8));
    handle.position.set(TILE - 0.25, 1.1, 0.06);
    this.doorPivot.add(frame, leaf, handle);
    this.doorPivot.userData.door = true;
    this.doorPivot.traverse((o) => (o.userData.door = true));
    this.doorSign = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.16), new THREE.MeshBasicMaterial({ color: '#ffffff' }));
    this.doorSign.position.set((TILE - 0.1) / 2, 1.55, 0.035);
    this.doorPivot.add(this.doorSign);
    this.lastSignOpen = null;
    front.add(this.doorPivot);
    this.roomGroup.add(front);

    // luzes internas (acendem no fim da tarde). Poucas luzes: cada uma pesa na
    // placa de vídeo mesmo apagada, e o jogo precisa rodar em computador de escola.
    const lights = Math.min(3, Math.max(2, Math.round((d.W * d.H) / 30)));
    const cols = Math.ceil(Math.sqrt(lights * (roomW / roomD)));
    const rows = Math.ceil(lights / cols);
    for (let i = 0; i < cols * rows && this.roomLights.length < lights; i++) {
      const l = new THREE.PointLight('#ffe6b0', 0, Math.max(roomW, roomD), 1.4);
      l.position.set(b.left + (roomW * ((i % cols) + 0.5)) / cols, WALL_H - 0.2, b.back + (roomD * (Math.floor(i / cols) + 0.5)) / rows);
      this.roomGroup.add(l);
      this.roomLights.push(l);
    }

    this.buildOutdoors();
    this.grid = buildGrid(d, s.world.furniture);
    this.skyKey = '';
  }

  /** Calçada, rua, vizinhos, árvores, postes e a serra ao fundo. */
  private buildOutdoors() {
    const s = this.state;
    const d = this.dims;
    const b = roomBounds(d);
    const batch = new StaticBatch();
    const slab = (w: number, h: number, depth: number, x: number, top: number, z: number, m: THREE.Material, unit: number) => {
      const mesh = new THREE.Mesh(boxUV(w, h, depth, unit), m);
      mesh.position.set(x, top - h / 2, z);
      mesh.receiveShadow = true;
      batch.add(mesh);
    };
    const L = 220;
    slab(L, 0.1, L, 0, -0.02, -L / 2 + 0.01, texturedMaterial('grass', grassTexture(), 1), 6);
    slab(L, 0.3, CURB_Z + 0.4, 0, 0, (CURB_Z + 0.4) / 2 - 0.4, texturedMaterial('sidewalk', sidewalkTexture(), 0.95), 3);
    slab(L, 0.2, 0.18, 0, 0.0, CURB_Z + 0.09, mat('#a8a29e', 0.8), 1);
    slab(L, 0.2, 10, 0, ROAD_Y, CURB_Z + 0.18 + 5, asphaltMaterial(), 8);
    slab(L, 0.3, 4, 0, 0, CURB_Z + 10.18 + 2, texturedMaterial('sidewalk', sidewalkTexture(), 0.95), 3);
    for (let x = -L / 2; x < L / 2; x += 6) {
      const dash = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.01, 0.14), mat('#f8fafc', 0.7));
      dash.position.set(x, ROAD_Y + 0.006, (LANES.west + LANES.east) / 2);
      batch.add(dash);
    }
    this.outdoorGroup.add(batch.build());

    // vizinhos dos dois lados (com um corredor entre os prédios)
    const rand = rngFor(s.seed, 77, 40);
    const neighbor = (x: number, w: number, i: number) => {
      const floors = 1 + Math.floor(rand() * 2);
      const brick = rand() < 0.5;
      const g = makeFacadeBuilding({
        w,
        d: 9,
        h: 4.2 + (floors - 1) * 3.4,
        floors,
        facing: 1,
        style: brick ? 'brick' : 'plaster',
        color: brick ? ['#9c4a33', '#a86b4c', '#8b3f2c'][i % 3] : ['#e9dcc3', '#c9d6cf', '#e3c9b8'][i % 3],
        sign: NEIGHBOR_NAMES[i % NEIGHBOR_NAMES.length],
        signBg: '#1e293b',
        signFg: '#ffffff',
        awning: rand() < 0.7 ? [['#c81e1e', '#f8fafc'], ['#15803d', '#f0fdf4'], ['#1d4ed8', '#eff6ff']][i % 3] as [string, string] : undefined,
      });
      g.position.set(x, 0, -4.5 - 0.05);
      this.outdoorGroup.add(g);
    };
    const gap = 1.6;
    neighbor(b.left - WALL_T - gap - 4.5, 9, 0);
    neighbor(b.left - WALL_T - gap - 9 - 0.2 - 4, 8, 1);
    neighbor(b.right + WALL_T + gap + 4.5, 9, 2);
    neighbor(b.right + WALL_T + gap + 9 + 0.2 + 4, 8, 3);
    // casas do outro lado da rua
    for (let i = -5; i <= 5; i++) {
      const h = makeHouse({ kind: 'house', x: i * 10 + (rand() - 0.5) * 2, z: CURB_Z + 10.18 + 4 + 5, w: 7.5, d: 7, h: 3.2 + rand(), color: ['#f4e3c1', '#d6e4d0', '#f2d0c4', '#c9d8e8', '#efe6a8'][(i + 5) % 5], roof: ['#b5532c', '#9c4426', '#a0522d'][(i + 5) % 3], facing: -1 });
      this.outdoorGroup.add(h);
    }
    // árvores, postes, banco e lixeira na calçada
    const props: { kind: Parameters<typeof makeProp>[0]['kind']; x: number; z: number; rot: number }[] = [];
    const halfW = (d.cols / 2) * TILE;
    for (const x of [-halfW + 1.5, halfW - 1.5, -halfW - 7, halfW + 7]) props.push({ kind: 'tree', x, z: CURB_Z - 0.55, rot: x });
    for (const x of [-halfW + 4.5, halfW - 4.5, 0]) props.push({ kind: 'lamp', x: x === 0 ? b.right - 1.5 : x, z: CURB_Z - 0.4, rot: 0 });
    props.push({ kind: 'bench', x: -halfW + 7.5, z: CURB_Z - 0.6, rot: Math.PI }, { kind: 'bin', x: -halfW + 9.3, z: CURB_Z - 0.4, rot: 0 });
    for (const p of props) {
      const g = makeProp(p);
      g.position.set(p.x, 0, p.z);
      g.rotation.y = p.rot;
      this.outdoorGroup.add(g);
    }
    // os postes acendem pelo material (lampMat), sem luz extra
    this.outdoorGroup.add(makeHills(150, rngFor(s.seed, 99, 32)));
  }

  private buildStars() {
    const rand = rngFor(this.state.seed, 3, 34);
    const pts = new Float32Array(900);
    for (let i = 0; i < 300; i++) {
      const a = rand() * Math.PI * 2;
      const e = 0.15 + rand() * 1.3;
      pts.set([Math.cos(a) * Math.cos(e) * 400, Math.sin(e) * 400, Math.sin(a) * Math.cos(e) * 400], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
    this.stars = new THREE.Points(geo, new THREE.PointsMaterial({ color: '#ffffff', size: 1.6, sizeAttenuation: false, fog: false }));
    this.stars.visible = false;
    this.stars.frustumCulled = false;
    this.scene.add(this.stars);
  }

  // --- Móveis -----------------------------------------------------------------------------

  private syncFurniture(initial = false) {
    const s = this.state;
    const sig = s.world.furniture.map((i) => `${i.id}:${i.type}:${i.x}:${i.y}`).join('|') + `#${this.roomSig}`;
    if (!initial && sig === this.furnitureSig) return;
    this.furnitureSig = sig;
    const present = new Set(s.world.furniture.map((f) => f.id));
    for (const [id, view] of this.furniture) {
      if (!present.has(id)) {
        this.dust(view.group.position.x, view.group.position.z);
        this.furnitureGroup.remove(view.group);
        disposeObject(view.group);
        this.furniture.delete(id);
      }
    }
    for (const item of s.world.furniture) {
      const existing = this.furniture.get(item.id);
      if (!initial && existing && existing.item.x === item.x && existing.item.y === item.y) continue;
      if (existing) {
        this.furnitureGroup.remove(existing.group);
        disposeObject(existing.group);
      }
      const def = getFurniture(item.type);
      if (!def) continue;
      const group = makeFurniture(item.type, this.accent, s.company.name);
      const c = itemCenter(this.dims, item, def);
      group.position.set(c.x, 0, c.z);
      group.traverse((o) => (o.userData.itemId = item.id));
      this.furnitureGroup.add(group);
      this.furniture.set(item.id, { item, def, group });
      if (!initial) {
        group.scale.setScalar(0.2);
        this.effects.push({ obj: group, life: 0.38, total: 0.38, grow: 1 });
        this.dust(c.x, c.z);
      }
    }
    this.grid = buildGrid(this.dims, s.world.furniture);
    this.buildInteractables();
    this.unstickAll();
    this.syncFurnitureLights();
  }

  private syncFurnitureLights() {
    for (const l of this.furnitureLights) {
      this.furnitureGroup.remove(l);
      l.dispose();
    }
    this.furnitureLights = [];
    for (const v of this.furniture.values()) {
      if (this.furnitureLights.length >= 1) break;
      if (v.item.type !== 'luminaria' && v.item.type !== 'letreiro') continue;
      const l = new THREE.PointLight(v.item.type === 'letreiro' ? this.accent : '#ffd9a0', 0, 7, 1.6);
      l.position.set(v.group.position.x, 1.8, v.group.position.z + 0.3);
      this.furnitureGroup.add(l);
      this.furnitureLights.push(l);
    }
    this.skyKey = '';
  }

  /** Se um móvel foi colocado onde alguém estava, a pessoa dá um passo para o lado. */
  private unstickAll() {
    const people = [this.player, ...this.customers.filter((c) => !c.seat).map((c) => c.p), ...this.employees.map((e) => e.p)];
    for (const p of people) {
      if (!p || p.destroyed) continue;
      const t = this.toTile(p.x, p.z);
      if (this.grid[t.y]?.[t.x] === false) continue;
      const free = this.nearestFree(t);
      if (!free) continue;
      const c = this.tc(free.x, free.y);
      p.stop();
      p.setPosition(c.x, c.z);
    }
  }

  private nearestFree(t: Tile): Tile | null {
    let best: Tile | null = null;
    let bd = Infinity;
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        const n = { x: t.x + dx, y: t.y + dy };
        if (this.grid[n.y]?.[n.x] === false) {
          const dd = Math.abs(dx) + Math.abs(dy);
          if (dd < bd) {
            bd = dd;
            best = n;
          }
        }
      }
    return best;
  }

  // --- Interações -----------------------------------------------------------------------------

  private buildInteractables() {
    const list: Interactable[] = [];
    for (const { item, def } of this.furniture.values()) {
      const options: MenuOption[] = [];
      let label = def.name;
      let spot: Spot | undefined = def.staff;
      if (item.type === 'mesa_fundador') {
        label = 'Computador';
        options.push({ label: 'Abrir o sistema da empresa', run: () => this.useComputer(item.id) });
        options.push({ label: 'Trabalhar no produto', run: () => this.startWork('desk', item.id) });
      } else if (item.type === 'caixa') {
        options.push({ label: 'Atender no balcão', run: () => this.startWork('counter', item.id) });
      } else if (item.type === 'camera') {
        options.push({ label: 'Gravar vídeo para as redes', run: () => doQuickAction('video') });
      } else if (item.type === 'elevador') {
        label = 'Elevador';
        spot = def.customer;
        options.push({ label: 'Pegar o elevador', run: () => this.rideElevator(item.id) });
      } else if (def.staff && def.category === 'producao') {
        options.push({ label: 'Trabalhar aqui', run: () => this.startWork('production', item.id) });
      } else {
        spot = undefined;
        options.push({ label: 'Personalizar o escritório', run: () => patchUi({ panel: 'decor' }) });
      }
      options.push({ label: 'Ver efeito do item', run: () => this.describe(def) });
      let stand: Vec2;
      let face: Face = 'up';
      if (spot) {
        stand = spotPoint(this.dims, item, spot).stand;
        face = spot.face;
      } else {
        // na frente do móvel, se der; senão atrás
        const t = interiorTile(item.x, item.y);
        const below = { x: t.x, y: t.y + def.h };
        const c = itemCenter(this.dims, item, def);
        if (this.grid[below.y]?.[below.x] === false) stand = { x: c.x, z: this.tc(below.x, below.y).z };
        else {
          stand = { x: c.x, z: this.tc(t.x, t.y - 1).z };
          face = 'down';
        }
      }
      list.push({ id: item.id, label, stand, face, options });
    }
    this.interactables = list;
  }

  private doorInteractable(): Interactable {
    const d = this.dims.door;
    return { id: 'door', label: 'Porta', stand: this.tc(d.x, d.y - 1), face: 'down', options: [{ label: 'Sair para a cidade', run: () => this.goToCity() }] };
  }

  private describe(def: FurnitureDef) {
    const e = def.effects;
    const parts = [
      e.capacity ? `+${e.capacity} vendas/mês de capacidade` : '',
      e.satisfaction ? `+${e.satisfaction} de satisfação` : '',
      e.quality ? `+${e.quality} de qualidade` : '',
      e.conversion ? `+${Math.round(e.conversion * 100)}% de conversão` : '',
    ].filter(Boolean);
    this.player.say(`${def.name}: ${parts.length ? parts.join(', ') : def.description}`, 3600);
  }

  private updateFocus() {
    let best: Interactable | null = null;
    if (!this.player.moving && !this.working && !this.ghost) {
      let bd = 1.45;
      for (const it of [...this.interactables, this.doorInteractable()]) {
        const dd = Math.hypot(this.player.x - it.stand.x, this.player.z - it.stand.z);
        if (dd < bd) {
          bd = dd;
          best = it;
        }
      }
    }
    if (best !== this.focused) {
      this.focused = best;
      patch3d({ prompt: best ? `${best.label} · ${best.options[0].label}` : null });
    }
  }

  private interactFocused() {
    if (world3dStore.get().menu || !this.focused || this.blockedByUi()) return;
    const it = this.focused;
    if (it.options.length > 0 && it.options.length <= 2) {
      this.player.face(it.face);
      it.options[0].run();
    } else this.openMenuFor(it);
  }

  private openMenuFor(it: Interactable, direct = false) {
    patch3d({
      menu: {
        title: it.label,
        options: it.options.map((o) => ({ label: o.label, run: () => (direct ? o.run() : this.walkPlayerTo(it.stand, it.face, o.run)) })),
      },
    });
  }

  private closeMenu() {
    if (world3dStore.get().menu) patch3d({ menu: null });
  }

  private walkPlayerTo(stand: Vec2, face: Face, then: () => void) {
    this.stopWork();
    const from = this.toTile(this.player.x, this.player.z);
    const to = this.toTile(stand.x, stand.z);
    if (from.x === to.x && from.y === to.y) {
      this.player.walk([stand], () => {
        this.player.face(face);
        then();
      });
      return;
    }
    const target = this.grid[to.y]?.[to.x] === false ? to : this.nearestFree(to);
    const pts = target && this.pathPoints({ x: this.player.x, z: this.player.z }, target);
    if (!pts) {
      this.player.say('Não consigo chegar até lá.');
      return;
    }
    this.player.walk([...pts, stand], () => {
      this.player.face(face);
      then();
    });
  }

  private onFurnitureClick(id: string) {
    const ui = uiStore.get();
    if (ui.buildItem) return;
    const view = this.furniture.get(id);
    if (!view) return;
    if (ui.editMode) {
      this.openMenuFor(
        {
          id: `edit:${id}`,
          label: view.def.name,
          stand: { x: this.player.x, z: this.player.z },
          face: 'down',
          options: [
            { label: 'Mover', run: () => this.startGhost(view.item.type, id) },
            ...(view.item.type === 'mesa_fundador' ? [] : [{ label: `Vender (+R$ ${Math.round(view.def.price / 2)})`, run: () => applyGameAction((s) => sellFurniture(s, id)) }]),
          ],
        },
        true,
      );
      return;
    }
    const it = this.interactables.find((i) => i.id === id);
    if (it) this.openMenuFor(it);
  }

  private cancelModes() {
    this.closeMenu();
    if (this.ghost) {
      this.clearGhost();
      patchUi({ buildItem: null });
    }
  }

  // --- Trabalho do fundador ----------------------------------------------------------------

  private useComputer(itemId: string) {
    if (this.furniture.get(itemId)) this.player.setPose('sit', 'up');
    patchUi({ panel: 'computer' });
  }

  private startWork(kind: 'desk' | 'counter' | 'production', itemId: string) {
    if (!this.furniture.get(itemId)) return;
    this.player.setPose(kind === 'desk' ? 'sit' : 'work', kind === 'counter' ? 'down' : 'up');
    this.working = { kind, minuteAcc: 0, itemId };
    this.player.say(kind === 'desk' ? 'Trabalhando no produto…' : kind === 'counter' ? 'Atendendo os clientes!' : 'Produzindo!', 1800);
  }

  private stopWork() {
    if (!this.working) return;
    this.working = null;
    this.player.stand();
  }

  private updateWork(dt: number, speed: number) {
    if (!this.working || speed === 0 || !isBusinessHours(uiStore.get().minute)) return;
    this.working.minuteAcc += dt * 20 * speed;
    if (this.working.minuteAcc >= 60) {
      this.working.minuteAcc -= 60;
      const kind = this.working.kind;
      gameStore.set((s) => (s ? addWork(s, kind, 1) : s));
      this.floatText({ x: this.player.x, z: this.player.z }, kind === 'desk' ? '+ qualidade' : kind === 'counter' ? '+ atendimento' : '+ produção', '#a5f3fc', 2.2);
    }
  }

  // --- Jogador ------------------------------------------------------------------------------

  private blockedByUi(): boolean {
    const ui = uiStore.get();
    return Boolean(ui.panel || ui.dialog || ui.monthReportOpen);
  }

  private updatePlayer(dt: number, running: boolean) {
    let mx = 0;
    let mz = 0;
    if (!this.blockedByUi() && !this.riding) {
      const k = this.keys;
      const f = (k.has('w') || k.has('arrowup') ? 1 : 0) - (k.has('s') || k.has('arrowdown') ? 1 : 0);
      const r = (k.has('d') || k.has('arrowright') ? 1 : 0) - (k.has('a') || k.has('arrowleft') ? 1 : 0);
      if (f || r) {
        const fx = -Math.sin(this.yaw);
        const fz = -Math.cos(this.yaw);
        mx = fx * f - fz * r;
        mz = fz * f + fx * r;
      }
    }
    if (mx || mz) {
      if (this.player.moving) this.player.stop();
      this.stopWork();
      this.closeMenu();
      const len = Math.hypot(mx, mz);
      const step = (this.keys.has('shift') ? PLAYER_RUN : PLAYER_SPEED) * dt;
      const dx = (mx / len) * step;
      const dz = (mz / len) * step;
      const ox = this.player.x;
      const oz = this.player.z;
      const nx = canStandAt(this.dims, this.grid, ox + dx, oz) ? ox + dx : ox;
      const nz = canStandAt(this.dims, this.grid, nx, oz + dz) ? oz + dz : oz;
      this.player.setPosition(nx, nz);
      this.player.face(Math.atan2(mx, mz));
      if (this.player.pose !== 'stand') this.player.stand();
      this.idleTime = 0;
      this.player.stepping = this.keys.has('shift') ? 2 : 1;
      this.player.update(dt, 1);
      return;
    }
    this.player.stepping = 0;
    this.player.update(dt, 1);
    if (!this.player.moving && !this.working) {
      this.idleTime += running ? dt : 0;
      const last = this.state.history[this.state.history.length - 1];
      if (this.idleTime > 4 && last && last.profit < 0 && this.player.pose === 'stand') this.player.setPose('sad', 'down');
    } else this.idleTime = 0;
  }

  // --- Clientes -------------------------------------------------------------------------------

  private planDay(fraction: number) {
    const plan = planCustomers(this.state, uiStore.get().minute, fraction);
    this.schedule = plan.times;
    this.visualValue = plan.value;
  }

  private scheduleReplan() {
    this.replanAt = this.clock + 0.4;
  }

  private runReplan() {
    const minute = uiStore.get().minute;
    if (!isBusinessHours(minute)) return;
    const before = this.schedule.filter((t) => t > 0).length;
    this.planDay(remainingDayFraction(minute));
    const after = this.schedule.filter((t) => t > 0).length;
    if (after > before) this.floatText(this.tc(this.dims.door.x, this.dims.door.y), `+${after - before} clientes a caminho!`, '#86efac', 3);
  }

  private spawnCustomer(angry: boolean, curious = false) {
    const side: -1 | 1 = Math.random() < 0.5 ? -1 : 1;
    const row = this.dims.sidewalkRow + (Math.random() < 0.5 ? 0 : 1);
    const start = this.offstage(side, row);
    const p = new Person(this.peopleGroup, randomLook(hashRandom(String(Math.random()))), start.x, start.z);
    p.speed = 2.4 + Math.random() * 0.6;
    const edge = this.tc(side === -1 ? 0 : this.dims.cols - 1, row);
    const c: Customer = { p, state: 'arrive', value: this.visualValue, angry, wait: 0, curious };
    this.customers.push(c);
    p.walk([edge], () => this.sendToBrowse(c));
  }

  private customerSpots() {
    const spots: { key: string; item: PlacedItem; spot: Spot }[] = [];
    for (const v of this.furniture.values()) if (v.def.customer && v.item.type !== 'caixa') spots.push({ key: v.item.id, item: v.item, spot: v.def.customer });
    return spots;
  }

  private sendToBrowse(c: Customer) {
    const taken = new Set(this.customers.map((x) => x.spotKey).filter(Boolean));
    const free = this.customerSpots().filter((s) => !taken.has(s.key));
    const from = { x: c.p.x, z: c.p.z };
    if (free.length && !c.angry) {
      const choice = free[Math.floor(Math.random() * free.length)];
      const sp = spotPoint(this.dims, choice.item, choice.spot);
      const pts = this.pathPoints(from, sp.approachTile);
      if (pts) {
        c.spotKey = choice.key;
        c.state = 'arrive';
        const seated = Boolean(choice.spot.seat);
        c.seat = seated ? { stand: sp.stand, approach: sp.approach } : undefined;
        const face = choice.spot.face;
        c.p.walk(seated ? [...pts, sp.stand] : pts.length ? pts : [sp.stand], () => {
          if (choice.item.type === 'elevador') {
            // entra no elevador e "sobe" para os andares de cima
            const view = this.furniture.get(choice.key);
            c.state = 'browse';
            c.wait = 4 + Math.random() * 3;
            if (view) {
              c.upstairs = { x: c.p.x, z: c.p.z };
              this.elevatorBusy.set(choice.key, this.clock + 1.2);
              c.p.walk([{ x: view.group.position.x, z: view.group.position.z }], () => {
                c.p.visible = false;
              });
            }
            return;
          }
          if (c.seat) {
            const info = seatInfo(choice.item.type);
            c.p.baseY = info.y;
            if (info.pose === 'walk') {
              c.p.inPlaceWalk = true;
              c.p.face(face);
            } else c.p.setPose(info.pose, face);
          } else c.p.face(face);
          c.state = 'browse';
          c.wait = (seated ? 5 : 2.2) + Math.random() * 1.8;
          if (Math.random() < 0.5) c.p.emote(seated ? 'star' : 'bag', 1500);
        });
        return;
      }
    }
    // sem móveis livres: dá uma volta pelo salão
    for (let tries = 0; tries < 12; tries++) {
      const tx = MARGIN + 1 + Math.floor(Math.random() * this.dims.W);
      const ty = TOP + Math.max(0, this.dims.H - 1 - Math.floor(Math.random() * 3));
      if (this.grid[ty]?.[tx] !== false) continue;
      const pts = this.pathPoints(from, { x: tx, y: ty });
      if (!pts) continue;
      c.state = 'arrive';
      c.p.walk(pts, () => {
        c.p.face('up');
        c.state = 'browse';
        c.wait = 1.5 + Math.random() * 1.5;
      });
      return;
    }
    c.state = 'browse';
    c.wait = 0.4;
  }

  private counterTile(): Tile | null {
    for (const v of this.furniture.values()) if (v.item.type === 'caixa' && v.def.customer) return spotPoint(this.dims, v.item, v.def.customer).standTile;
    return null;
  }

  private counterStaffed() {
    if (this.working?.kind === 'counter') return true;
    return this.employees.some((e) => e.state === 'working' && (e.role === 'atendente' || e.role === 'vendedor') && e.stationId && this.furniture.get(e.stationId)?.item.type === 'caixa');
  }

  private updateCustomers(dt: number, speed: number) {
    const minute = uiStore.get().minute;
    while (this.schedule.length && isBusinessHours(minute) && Math.abs(this.schedule[0]) <= minute) {
      const t = this.schedule.shift()!;
      this.spawnCustomer(t < 0);
    }
    if (speed > 0 && isBusinessHours(minute) && minute < CLOSE - 60) {
      this.curiousTimer -= dt * 20 * speed;
      if (this.curiousTimer <= 0) {
        const fame = 0.5 + this.state.awareness / 25 + Math.min(1.5, this.state.followers / 2000);
        this.curiousTimer = (50 + Math.random() * 70) / fame;
        if (this.customers.length < 6) this.spawnCustomer(false, true);
      }
    }
    const counter = this.counterTile();
    const queue = this.customers.filter((c) => c.state === 'queue' || c.state === 'pay' || c.state === 'toCounter');
    for (const c of this.customers) {
      c.p.update(dt, speed);
      if (speed === 0) continue;
      if (c.state === 'browse' && !c.p.moving) {
        c.wait -= dt * speed;
        if (c.wait <= 0 && c.curious) {
          c.p.emote(Math.random() < 0.5 ? 'idea' : 'question', 1400);
          if (Math.random() < 0.35) c.p.say(CURIOUS_LINES[Math.floor(Math.random() * CURIOUS_LINES.length)], 1800);
          this.leave(c);
        } else if (c.wait <= 0) this.goToCounter(c, counter);
      } else if (c.state === 'queue') {
        if (queue.indexOf(c) === 0 && !c.p.moving) {
          c.state = 'pay';
          c.wait = this.counterStaffed() ? 0.7 : 1.8;
          if (c.angry) c.wait = 2.6;
        }
      } else if (c.state === 'pay') {
        c.wait -= dt * speed;
        if (c.wait <= 0) this.finishPurchase(c);
      }
    }
    this.customers = this.customers.filter((c) => {
      if (c.state === 'leave' && !c.p.moving) {
        c.p.destroy();
        return false;
      }
      return true;
    });
    if (minute >= CLOSE && this.customers.some((c) => c.state !== 'leave')) for (const c of this.customers) if (c.state !== 'leave') this.leave(c);
  }

  private standUp(c: Customer) {
    if (c.upstairs) {
      // desce do elevador
      if (c.spotKey) this.elevatorBusy.set(c.spotKey, this.clock + 1.2);
      c.p.stop();
      c.p.setPosition(c.upstairs.x, c.upstairs.z);
      c.p.visible = true;
      c.upstairs = undefined;
    }
    if (!c.seat) return;
    c.p.stand();
    c.p.setPosition(c.seat.approach.x, c.seat.approach.z);
    c.seat = undefined;
  }

  private goToCounter(c: Customer, counter: Tile | null) {
    this.standUp(c);
    c.spotKey = undefined;
    if (!counter) {
      this.finishPurchase(c);
      return;
    }
    const inQueue = this.customers.filter((x) => x.state === 'queue' || x.state === 'pay' || x.state === 'toCounter').length;
    const target = { x: counter.x, y: counter.y + Math.min(inQueue, 2) };
    const dest = this.grid[target.y]?.[target.x] === false ? target : counter;
    const pts = this.pathPoints({ x: c.p.x, z: c.p.z }, dest);
    c.state = 'toCounter';
    c.p.walk(pts ?? [], () => {
      c.state = 'queue';
      c.p.face('up');
      if (dest !== counter) {
        const p2 = this.pathPoints({ x: c.p.x, z: c.p.z }, counter);
        if (p2 && p2.length) this.later(900, () => c.state === 'queue' && !c.p.destroyed && c.p.walk(p2, () => c.p.face('up')));
      }
    });
  }

  private finishPurchase(c: Customer) {
    if (c.angry) {
      c.p.emote('angry', 2200);
      c.p.say(CUSTOMER_ANGRY[Math.floor(Math.random() * CUSTOMER_ANGRY.length)], 2200);
    } else {
      const value = Math.max(0, c.value);
      patchUi({ pendingRevenue: uiStore.get().pendingRevenue + value });
      this.coinBurst({ x: c.p.x, z: c.p.z }, value);
      sfx.sale(value);
      const sat = this.state.satisfaction;
      if (sat >= 65 && Math.random() < 0.6) {
        c.p.emote('heart', 1600);
        if (Math.random() < 0.3) c.p.say(CUSTOMER_HAPPY[Math.floor(Math.random() * CUSTOMER_HAPPY.length)], 1800);
      } else if (sat < 45) c.p.emote('angry', 1500);
    }
    this.leave(c);
  }

  private leave(c: Customer) {
    c.state = 'leave';
    this.standUp(c);
    c.spotKey = undefined;
    const side: -1 | 1 = Math.random() < 0.5 ? -1 : 1;
    const row = this.dims.sidewalkRow + 1;
    const pts = this.pathPoints({ x: c.p.x, z: c.p.z }, { x: side === -1 ? 0 : this.dims.cols - 1, y: row });
    c.p.walk([...(pts ?? []), this.offstage(side, row)]);
  }

  // --- Funcionários ---------------------------------------------------------------------------

  private syncEmployees(initial = false) {
    const s = this.state;
    const sig = JSON.stringify(s.employees);
    if (!initial && sig === this.employeeSig) return;
    this.employeeSig = sig;
    const open = isBusinessHours(uiStore.get().minute);
    for (const role of Object.keys(s.employees) as RoleId[]) {
      const want = s.employees[role];
      const have = this.employees.filter((e) => e.role === role && e.state !== 'leaving');
      for (let i = have.length; i < want; i++) {
        const look: Look = { ...randomLook(hashRandom(`${s.seed}-${role}-${i}`)), ...ROLE_LOOK[role] };
        const door = this.dims.door;
        const start = initial && open ? this.tc(door.x, door.y - 1) : this.offstage(1, this.dims.sidewalkRow);
        const p = new Person(this.peopleGroup, look, start.x, start.z, roleTitle(role, look.gender));
        p.speed = 2.6;
        const e: Employee = { p, role, index: i, stationId: null, state: open ? 'arriving' : 'away', nextMove: 0 };
        if (!open) p.visible = false;
        this.employees.push(e);
        if (open) {
          if (!initial) {
            const fem = look.gender === 'feminino';
            p.say(`Olá! Sou ${fem ? 'a nova' : 'o novo'} ${roleTitle(role, look.gender).toLowerCase()}.`, 2600);
          }
          this.sendEmployeeToStation(e);
        }
      }
      for (let i = want; i < have.length; i++) {
        have[i].p.say('Até mais!', 1500);
        this.employeeLeave(have[i], true);
      }
    }
  }

  private sendEmployeeToStation(e: Employee) {
    const taken = new Set(this.employees.filter((x) => x !== e && x.stationId).map((x) => x.stationId));
    if (this.working) taken.add(this.working.itemId);
    const station = [...this.furniture.values()].find((v) => v.def.staff && v.def.roles?.includes(e.role) && v.item.type !== 'mesa_fundador' && !taken.has(v.item.id));
    e.stationId = station?.item.id ?? null;
    e.p.stand();
    if (station && station.def.staff) {
      const sp = spotPoint(this.dims, station.item, station.def.staff);
      const pts = this.pathPoints({ x: e.p.x, z: e.p.z }, sp.standTile);
      e.state = 'arriving';
      const enter = this.entryPath(e.p);
      e.p.walk([...enter, ...(pts ? this.pathFromEntry(enter, sp.standTile) ?? pts : []), sp.stand], () => {
        const face = station.def.staff!.face;
        e.p.setPose(station.item.type === 'mesa_trabalho' ? 'sit' : 'work', face);
        e.state = 'working';
      });
    } else {
      e.state = 'idle';
      e.nextMove = 0;
      e.p.emote('question', 2400);
      if (['marketing', 'desenvolvedor', 'gerente', 'financeiro', 'logistica'].includes(e.role)) e.p.say('Preciso de uma estação de trabalho!', 2600);
    }
  }

  /** Quem está fora da grade (na calçada distante) primeiro volta até a ponta da calçada. */
  private entryPath(p: Person): Vec2[] {
    const t = this.toTile(p.x, p.z);
    if (t.x >= 0 && t.x < this.dims.cols && this.grid[t.y]?.[t.x] === false) return [];
    return [this.tc(p.x < 0 ? 0 : this.dims.cols - 1, this.dims.sidewalkRow)];
  }

  private pathFromEntry(enter: Vec2[], to: Tile): Vec2[] | null {
    if (!enter.length) return null;
    return this.pathPoints(enter[enter.length - 1], to);
  }

  private employeeLeave(e: Employee, fired = false) {
    e.state = 'leaving';
    e.stationId = null;
    e.p.stand();
    const row = this.dims.sidewalkRow;
    const pts = this.pathPoints({ x: e.p.x, z: e.p.z }, { x: this.dims.cols - 1, y: row });
    e.p.walk([...(pts ?? []), this.offstage(1, row)], () => {
      if (fired) {
        e.p.destroy();
        this.employees = this.employees.filter((x) => x !== e);
      } else {
        e.state = 'away';
        e.p.visible = false;
      }
    });
  }

  private updateEmployees(dt: number, speed: number) {
    for (const e of this.employees) {
      e.p.update(dt, e.state === 'leaving' || e.state === 'arriving' ? Math.max(speed, 1) : speed);
      if (speed === 0 || e.state !== 'idle' || e.p.moving) continue;
      e.nextMove -= dt * speed;
      if (e.nextMove <= 0) {
        e.nextMove = 3 + Math.random() * 4;
        const tx = MARGIN + 1 + Math.floor(Math.random() * this.dims.W);
        const ty = TOP + Math.floor(Math.random() * this.dims.H);
        if (this.grid[ty]?.[tx] === false) {
          const pts = this.pathPoints({ x: e.p.x, z: e.p.z }, { x: tx, y: ty });
          if (pts) e.p.walk(pts);
        }
      }
    }
  }

  private talkTo(e: Employee) {
    const lines = ROLE_LINES[e.role];
    e.p.say(e.stationId ? lines[Math.floor(Math.random() * lines.length)] : 'Estou sem posto de trabalho…', 2600);
  }

  // --- Visitantes de eventos ------------------------------------------------------------------

  private visitorLook(eventId: string): Look {
    const base = withGender(randomLook(hashRandom(eventId)), speakerFor(eventId).gender);
    if (eventId === 'investidor') return { ...base, style: 'social', shirt: '#111827', pants: '#111827', accessory: 'briefcase' };
    if (eventId === 'influenciador' || eventId === 'viral') return { ...base, style: 'criativo', shirt: '#ec4899', accessory: 'camera' };
    if (eventId === 'fornecedor' || eventId === 'inflacao' || eventId === 'crise_custos') return { ...base, shirt: '#a16207', accessory: 'box' };
    if (eventId === 'fiscalizacao') return { ...base, style: 'social', shirt: '#475569', accessory: 'briefcase' };
    if (eventId === 'imprensa') return { ...base, style: 'criativo', shirt: '#0ea5e9', accessory: 'camera' };
    return base;
  }

  private updateVisitor(dt: number, speed: number) {
    const s = this.state;
    const ui = uiStore.get();
    if (!this.visitor && s.pendingEvent && s.world.eventDay !== null && s.world.day >= s.world.eventDay && ui.minute >= 600 && isBusinessHours(ui.minute) && !ui.dialog) {
      const eventId = s.pendingEvent.eventId;
      const look = this.visitorLook(eventId);
      const row = this.dims.sidewalkRow;
      const start = this.offstage(-1, row);
      const p = new Person(this.peopleGroup, look, start.x, start.z);
      p.speed = 3.1;
      this.visitor = { p, eventId, state: 'coming' };
      const pt = this.toTile(this.player.x, this.player.z + TILE);
      const near = this.nearestFree(pt) ?? this.dims.door;
      const edge = this.tc(0, row);
      const pts = this.pathPoints(edge, near);
      p.walk([edge, ...(pts ?? [])], () => {
        if (!this.visitor || this.visitor.p !== p) return;
        this.visitor.state = 'talking';
        p.lookAt(this.player.x, this.player.z);
        p.setPose('talk');
        p.emote('alert', 1500);
        this.stopWork();
        this.player.stand();
        this.player.lookAt(p.x, p.z);
        this.later(700, () => {
          if (getEvent(eventId) && this.visitor?.p === p) openEventDialog(characterThumb(look, 'idle-down-0', 2));
        });
      });
    }
    const v = this.visitor;
    if (v) v.p.update(dt, v.state === 'leaving' || (v.state === 'coming' && !ui.dialog) ? Math.max(speed, 1) : speed);
  }

  private onDialogClosed(payload?: { mood?: 'good' | 'bad' }) {
    if (this.visitor?.state !== 'talking') return;
    const v = this.visitor;
    v.state = 'leaving';
    if (payload?.mood === 'good') {
      v.p.setPose('cheer');
      v.p.emote('heart', 1500);
    } else if (payload?.mood === 'bad') v.p.emote('angry', 1500);
    this.later(1100, () => {
      const row = this.dims.sidewalkRow + 1;
      const pts = this.pathPoints({ x: v.p.x, z: v.p.z }, { x: this.dims.cols - 1, y: row });
      v.p.walk([...(pts ?? []), this.offstage(1, row)], () => {
        v.p.destroy();
        if (this.visitor === v) this.visitor = null;
      });
    });
  }

  // --- Ações de marketing animadas ----------------------------------------------------------

  private playQuickAction(id: string) {
    this.stopWork();
    if (id === 'video') {
      this.player.setPose('talk', 'down');
      const cam = makeFurniture('camera', this.accent);
      cam.position.set(this.player.x, 0, this.player.z + 1.6);
      cam.rotation.y = Math.PI;
      this.fxGroup.add(cam);
      const rec = labelSprite('● REC', 0.3, { bg: 'rgba(17,24,39,0.85)', color: '#ef4444' });
      rec.position.set(cam.position.x, 2.1, cam.position.z);
      this.fxGroup.add(rec);
      this.later(2600, () => {
        for (const o of [cam, rec]) {
          this.fxGroup.remove(o);
          disposeObject(o);
        }
        this.player.setPose('cheer', 'down');
        this.later(900, () => this.player.stand('down'));
      });
    } else if (id === 'post') {
      this.player.setPose('work', 'down');
      this.player.emote('idea', 1500);
      this.later(1600, () => this.player.stand('down'));
    } else if (id === 'influencer') {
      const look: Look = { ...withGender(randomLook(hashRandom('influencer')), 'feminino'), style: 'criativo', shirt: '#ec4899', accessory: 'camera' };
      const row = this.dims.sidewalkRow;
      const start = this.offstage(1, row);
      const inf = new Person(this.peopleGroup, look, start.x, start.z);
      inf.speed = 3.5;
      this.extras.push(inf);
      const edge = this.tc(this.dims.cols - 1, row);
      const near = this.nearestFree(this.toTile(this.player.x + TILE, this.player.z)) ?? this.dims.door;
      const pts = this.pathPoints(edge, near);
      inf.walk([edge, ...(pts ?? [])], () => {
        inf.lookAt(this.player.x, this.player.z);
        inf.setPose('cheer');
        inf.say('Oi, gente! Olha que lugar incrível!', 2400);
        this.player.setPose('cheer', 'down');
        this.later(2600, () => {
          this.player.stand('down');
          const back = this.pathPoints({ x: inf.x, z: inf.z }, { x: this.dims.cols - 1, y: row });
          inf.walk([...(back ?? []), start], () => inf.destroy());
        });
      });
    } else {
      this.player.setPose('talk', 'down');
      this.later(1500, () => this.player.stand('down'));
    }
    this.scheduleReplan();
  }

  // --- Construção (posicionar móveis) -------------------------------------------------------

  private onUiChange() {
    if (this.disposed) return;
    const ui = uiStore.get();
    if (ui.buildItem && (!this.ghost || this.ghost.type !== ui.buildItem)) this.startGhost(ui.buildItem);
    if (!ui.buildItem && this.ghost) this.clearGhost();
  }

  private startGhost(type: string, moveId?: string) {
    this.clearGhost();
    const def = getFurniture(type);
    if (!def) return;
    this.closeMenu();
    const group = makeFurniture(type, this.accent);
    group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = false;
        m.renderOrder = 5;
      }
    });
    const area = new THREE.Mesh(new THREE.PlaneGeometry(def.w * TILE, def.h * TILE), ghostMaterial(true));
    area.rotation.x = -Math.PI / 2;
    area.position.y = 0.03;
    group.add(area);
    // grade do piso
    const b = roomBounds(this.dims);
    const pts: number[] = [];
    for (let ix = 0; ix <= this.dims.W; ix++) {
      const x = b.left + ix * TILE;
      pts.push(x, 0.025, b.back, x, 0.025, 0);
    }
    for (let iy = 0; iy <= this.dims.H; iy++) {
      const z = b.back + iy * TILE;
      pts.push(b.left, 0.025, z, b.right, 0.025, z);
    }
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const lines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.35 }));
    this.scene.add(group, lines);
    this.ghost = { type, moveId, group, area, lines, ok: true, tile: { x: 0, y: 0 } };
    if (moveId) {
      const view = this.furniture.get(moveId);
      if (view) view.group.visible = false;
      if (uiStore.get().buildItem !== type) patchUi({ buildItem: type });
    }
    const p = this.pointer ? this.floorPoint(this.pointer.x, this.pointer.y) : null;
    const c = roomBounds(this.dims);
    this.positionGhost(p?.x ?? (c.left + c.right) / 2, p?.z ?? c.back / 2);
  }

  private clearGhost() {
    const g = this.ghost;
    if (!g) return;
    if (g.moveId) {
      const view = this.furniture.get(g.moveId);
      if (view) view.group.visible = true;
    }
    this.scene.remove(g.group, g.lines);
    disposeObject(g.group);
    disposeObject(g.lines);
    this.ghost = null;
  }

  private positionGhost(x: number, z: number) {
    const g = this.ghost;
    if (!g) return;
    const def = getFurniture(g.type)!;
    const it = ghostTile(this.dims, def, x, z);
    const c = itemCenter(this.dims, it, def);
    g.group.position.set(c.x, 0, c.z);
    g.tile = it;
    const ok = canPlace(this.state.world.furniture, this.state.infraLevel, g.type, it.x, it.y, g.moveId).ok;
    if (ok !== g.ok || !g.group.userData.tinted) {
      g.ok = ok;
      g.group.userData.tinted = true;
      const m = ghostMaterial(ok);
      g.group.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh) mesh.material = m;
      });
    }
  }

  private placeGhost(x: number, z: number) {
    const g = this.ghost;
    if (!g) return;
    this.positionGhost(x, z);
    const { type, moveId, tile } = g;
    const ok = moveId ? applyGameAction((s) => moveFurniture(s, moveId, tile.x, tile.y)) : applyGameAction((s) => buyFurniture(s, type, tile.x, tile.y));
    if (ok) {
      this.clearGhost();
      patchUi({ buildItem: null });
      this.scheduleReplan();
    }
  }

  // --- Mudanças de estado -----------------------------------------------------------------

  private onStateChange() {
    const s = gameStore.get();
    if (!s || this.disposed) return;
    if (s.infraLevel !== this.lastInfra || this.roomKey(s) !== this.roomSig) {
      const grew = s.infraLevel !== this.lastInfra;
      this.buildRoom();
      for (const v of this.furniture.values()) {
        this.furnitureGroup.remove(v.group);
        disposeObject(v.group);
      }
      this.furniture.clear();
      this.syncFurniture(true);
      if (grew) {
        this.customers.forEach((c) => c.p.destroy());
        this.customers = [];
        const b = roomBounds(this.dims);
        for (let i = 0; i < 10; i++) this.dust(b.left + Math.random() * (b.right - b.left), b.back + Math.random() * -b.back);
        this.floatText({ x: this.player.x, z: this.player.z }, 'Espaço ampliado!', '#fde68a', 2.4);
        this.employees.forEach((e) => e.state === 'working' && this.sendEmployeeToStation(e));
      }
      this.unstickAll();
      if (this.ghost) this.startGhost(this.ghost.type, this.ghost.moveId);
    } else this.syncFurniture();
    this.syncEmployees();
    const sig = JSON.stringify([s.campaigns.map((c) => [c.channel, c.budget, c.active]), s.price, Math.round(s.quality), s.productLines, s.world.furniture.length, s.leads > 0 ? Math.round(Math.log2(s.leads + 1)) : 0]);
    if (sig !== this.econSig) {
      const first = this.econSig === '';
      this.econSig = sig;
      if (!first) this.scheduleReplan();
    }
  }

  private onDayOpened() {
    this.planDay(1);
    for (const e of this.employees) {
      e.p.visible = true;
      const start = this.offstage(1, this.dims.sidewalkRow);
      e.p.setPosition(start.x, start.z);
      this.sendEmployeeToStation(e);
    }
    this.floatText(this.tc(this.dims.door.x, this.dims.door.y), 'Loja aberta!', '#86efac', 3);
  }

  private onDayClosed(net: number) {
    this.schedule = [];
    for (const e of this.employees) if (e.state !== 'away') this.employeeLeave(e);
    this.floatText({ x: this.player.x, z: this.player.z }, `Fechamento do dia: ${net >= 0 ? '+' : '-'}R$ ${Math.abs(Math.round(net)).toLocaleString('pt-BR')}`, net >= 0 ? '#86efac' : '#fca5a5', 2.6);
    if (net < 0) {
      this.player.setPose('sad', 'down');
      this.later(1800, () => this.player.pose === 'sad' && this.player.stand('down'));
    }
  }

  // --- Porta, luz e céu --------------------------------------------------------------------

  private lastSignOpen: boolean | null = null;
  /** Elevadores com a porta aberta até este instante (alguém entrando ou saindo). */
  private elevatorBusy = new Map<string, number>();
  private riding = false;

  /** Portas de correr dos elevadores: abrem quando alguém chega perto ou entra. */
  private updateElevators(dt: number) {
    const people = [this.player, ...this.customers.map((c) => c.p), ...this.employees.map((e) => e.p)];
    for (const v of this.furniture.values()) {
      if (v.item.type !== 'elevador') continue;
      const doors = v.group.getObjectByName('elevator-doors');
      if (!doors) continue;
      const front = { x: v.group.position.x, z: v.group.position.z + TILE };
      const near = people.some((p) => !p.destroyed && p.visible && Math.hypot(p.x - front.x, p.z - front.z) < 1.1);
      const busy = (this.elevatorBusy.get(v.item.id) ?? 0) > this.clock;
      const target = near || busy ? 1 : 0;
      const k = (doors.userData.open ?? 0) + (target - (doors.userData.open ?? 0)) * Math.min(1, dt * 6);
      doors.userData.open = k;
      for (const leaf of doors.children) leaf.position.x = (leaf.name === 'left' ? -1 : 1) * (0.235 + k * 0.42);
    }
  }

  /** O jogador pega o elevador: entra, a porta fecha, "sobe" e volta. */
  private rideElevator(itemId: string) {
    const view = this.furniture.get(itemId);
    if (!view || this.riding) return;
    const floors = [1, 1, 2, 3, 4][Math.min(4, this.state.infraLevel)];
    const out = { x: this.player.x, z: this.player.z };
    const inside = { x: view.group.position.x, z: view.group.position.z };
    this.riding = true;
    this.elevatorBusy.set(itemId, this.clock + 1.3);
    this.player.walk([inside], () => {
      this.player.face('down');
      this.later(1300, () => {
        this.player.visible = false;
        const lines = Array.from({ length: floors - 1 }, (_, i) => `${i + 2}º andar`);
        this.floatText(inside, `Subindo… ${lines.join(' · ') || 'andar de cima'}`, '#e0f2fe', 3.4);
        this.later(1700, () => this.floatText(inside, 'Lá em cima: escritório da equipe e estoque', '#c4b5fd', 3.4));
        this.later(3600, () => {
          this.elevatorBusy.set(itemId, this.clock + 1.4);
          this.player.visible = true;
          this.player.setPosition(inside.x, inside.z);
          this.player.walk([out], () => {
            this.riding = false;
            this.player.face('up');
          });
        });
      });
    });
  }

  private updateDoor(dt: number) {
    const d = this.tc(this.dims.door.x, this.dims.door.y);
    const people = [this.player, ...this.customers.map((c) => c.p), ...this.employees.map((e) => e.p), ...(this.visitor ? [this.visitor.p] : []), ...this.extras];
    const near = people.some((p) => !p.destroyed && p.visible && Math.abs(p.x - d.x) < TILE && Math.abs(p.z - d.z) < TILE * 1.4);
    this.doorOpen += ((near ? 1 : 0) - this.doorOpen) * Math.min(1, dt * 8);
    this.doorPivot.rotation.y = this.doorOpen * 1.45;
    const open = isBusinessHours(uiStore.get().minute);
    if (open !== this.lastSignOpen && this.doorSign) {
      this.lastSignOpen = open;
      const { texture } = signTexture(open ? 'ABERTO' : 'FECHADO', open ? '#16a34a' : '#dc2626', '#ffffff');
      texture.userData.cached = true;
      const m = this.doorSign.material as THREE.MeshBasicMaterial;
      m.map = texture;
      m.needsUpdate = true;
    }
  }

  private updateSky(dt: number) {
    const ui = uiStore.get();
    const s = this.state;
    const rainy = isRainyDay(s.seed, s.month, s.world.day);
    const sky = skyAt(ui.minute, rainy);
    const light = lightingAt(ui.minute);
    const dir = new THREE.Vector3(sky.sun.x, sky.sun.y, sky.sun.z).normalize();
    const key = `${Math.floor(ui.minute / 4)}|${rainy}`;
    if (key !== this.skyKey) {
      this.skyKey = key;
      const horizon = new THREE.Color(sky.sky);
      this.scene.background = horizon;
      const fog = this.scene.fog as THREE.Fog;
      fog.color.copy(horizon);
      fog.far = rainy ? 170 : 260;
      this.sky.set(sky.zenith, sky.sky, dir, sky.night ? 0 : rainy ? 0.15 : 1);
      this.sun.intensity = sky.sunIntensity;
      this.sun.color.set(sky.night ? '#9fb4ff' : '#fff4d6');
      this.hemi.intensity = sky.ambient * 0.95;
      this.hemi.color.set(sky.night ? '#6d7fc4' : '#dbeafe');
      this.hemi.groundColor.set(sky.night ? '#1f2a44' : '#7a6a55');
      const cloud = this.clouds.material;
      cloud.color.set(sky.night ? '#3b4256' : rainy ? '#9ca3af' : mixColor('#ffffff', sky.sky, 0.25));
      cloud.emissiveIntensity = sky.night ? 0.03 : rainy ? 0.15 : 0.35;
      this.stars.visible = sky.night && !rainy;
      this.lightsOn = light.lightsOn;
      setNightLights(light.lightsOn);
      for (const l of this.roomLights) l.intensity = light.lightsOn ? 14 : 0;
      for (const l of this.furnitureLights) l.intensity = light.lightsOn ? 9 : 0;
      for (const c of this.cars) for (const l of c.lights) l.visible = light.lightsOn;
      if (rainy !== this.rainy) this.setRain(rainy);
    }
    this.clouds.group.rotation.y += dt * 0.004;
    this.sun.position.set(this.camTarget.x + dir.x * 60, Math.max(8, dir.y * 60), this.camTarget.z + dir.z * 60);
    this.sun.target.position.set(this.camTarget.x, 0, this.camTarget.z);
    if (this.rain) {
      const pos = this.rain.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = pos.array as Float32Array;
      for (let i = 0; i < arr.length; i += 6) {
        arr[i + 1] -= 30 * dt;
        arr[i + 4] -= 30 * dt;
        if (arr[i + 4] < ROAD_Y) {
          const x = this.camTarget.x + (Math.random() * 2 - 1) * 30;
          const z = 0.3 + Math.random() * 18;
          const y = 14 + Math.random() * 8;
          arr.set([x, y, z, x + 0.08, y - 0.8, z], i);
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
    const n = 900;
    const arr = new Float32Array(n * 6);
    for (let i = 0; i < n; i++) {
      const x = (Math.random() * 2 - 1) * 30;
      const z = 0.3 + Math.random() * 18;
      const y = Math.random() * 20;
      arr.set([x, y, z, x + 0.08, y - 0.8, z], i * 6);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    this.rain = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: '#c7d2fe', transparent: true, opacity: 0.5 }));
    this.rain.frustumCulled = false;
    this.scene.add(this.rain);
  }

  // --- Rua: carros e pedestres --------------------------------------------------------------

  private updateAmbient(dt: number, speed: number) {
    for (const c of [...this.cars]) {
      c.root.position.x += c.dir * c.speed * dt * Math.max(1, speed || 1) * (speed === 0 ? 0 : 1);
      if (Math.abs(c.root.position.x) > 70) {
        this.outdoorGroup.remove(c.root);
        disposeObject(c.root);
        this.cars = this.cars.filter((x) => x !== c);
      }
    }
    this.extras = this.extras.filter((p) => !p.destroyed);
    for (const p of this.extras) p.update(dt, Math.max(1, speed));
    if (speed === 0) return;
    this.ambientTimer -= dt * speed;
    if (this.ambientTimer > 0) return;
    this.ambientTimer = 2.5 + Math.random() * 3.5;
    const minute = uiStore.get().minute;
    const night = minute < 7 * 60 || minute > 20 * 60;
    if (Math.random() < 0.55) {
      const colors = ['#ef4444', '#3b82f6', '#22c55e', '#f59e0b', '#e5e7eb', '#8b5cf6', '#111827'];
      const dir: 1 | -1 = Math.random() < 0.5 ? 1 : -1;
      const { root, lights } = makeCar(colors[Math.floor(Math.random() * colors.length)]);
      root.position.set(-dir * 68, ROAD_Y, dir === 1 ? LANES.east : LANES.west);
      root.rotation.y = dir === 1 ? Math.PI / 2 : -Math.PI / 2;
      for (const l of lights) l.visible = this.lightsOn;
      this.outdoorGroup.add(root);
      this.cars.push({ root, lights, dir, speed: 9 + Math.random() * 4 });
    } else if (!night) {
      const dir: -1 | 1 = Math.random() < 0.5 ? 1 : -1;
      const row = this.dims.sidewalkRow + 1;
      const start = this.offstage(dir === 1 ? -1 : 1, row);
      const end = this.offstage(dir, row);
      const p = new Person(this.peopleGroup, randomLook(hashRandom(String(Math.random()))), start.x, start.z + 0.3);
      p.speed = 1.75 + Math.random() * 0.75;
      this.extras.push(p);
      p.walk([{ x: end.x, z: end.z + 0.3 }], () => p.destroy());
    }
  }

  // --- Efeitos --------------------------------------------------------------------------------

  private floatText(at: Vec2, text: string, color = '#ffffff', height = 2.4) {
    const sprite = labelSprite(text, 0.42, { color, bg: 'rgba(5,7,15,0.72)' });
    sprite.position.set(at.x, height, at.z);
    this.fxGroup.add(sprite);
    this.effects.push({ obj: sprite, life: 2, total: 2, vel: new THREE.Vector3(0, 0.6, 0) });
  }

  private coinBurst(at: Vec2, value: number) {
    const coin = sharedMat('coin', () => new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.3, metalness: 0.8, emissive: new THREE.Color('#a16207'), emissiveIntensity: 0.3 }));
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.02, 14), coin);
      m.position.set(at.x, 1.8, at.z);
      m.rotation.x = Math.PI / 2;
      this.fxGroup.add(m);
      const a = Math.random() * Math.PI * 2;
      this.effects.push({ obj: m, life: 0.9, total: 0.9, vel: new THREE.Vector3(Math.cos(a) * 1.2, 2.6 + Math.random() * 1.2, Math.sin(a) * 1.2), spin: 10 });
    }
    if (value >= 1) this.floatText(at, `+R$ ${Math.round(value).toLocaleString('pt-BR')}`, '#fde047', 2.3);
  }

  private dust(x: number, z: number) {
    const m = sharedMat('dust', () => new THREE.MeshBasicMaterial({ color: '#e7e5e4', transparent: true, opacity: 0.6, depthWrite: false }));
    for (let i = 0; i < 5; i++) {
      const s = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), m);
      s.position.set(x + (Math.random() - 0.5) * 1.2, 0.2, z + (Math.random() - 0.5) * 1.2);
      this.fxGroup.add(s);
      this.effects.push({ obj: s, life: 0.7, total: 0.7, vel: new THREE.Vector3(0, 0.8, 0), grow: 2.2 });
    }
  }

  private updateEffects(dt: number) {
    for (const e of [...this.effects]) {
      e.life -= dt;
      const k = 1 - Math.max(0, e.life) / e.total;
      if (e.grow === 1) {
        // móvel novo surgindo (efeito de "pulo")
        const s = 1 + 0.25 * Math.sin(Math.min(1, k) * Math.PI) - 0.8 * (1 - Math.min(1, k)) ** 2;
        e.obj.scale.setScalar(Math.max(0.2, Math.min(1.25, s)));
      } else if (e.grow) e.obj.scale.setScalar(1 + k * e.grow);
      if (e.vel) {
        e.obj.position.addScaledVector(e.vel, dt);
        if (e.spin) {
          e.vel.y -= 7 * dt;
          e.obj.rotation.z += e.spin * dt;
        }
      }
      const mat = (e.obj as THREE.Sprite).material as THREE.Material | undefined;
      if (mat && (e.obj as THREE.Sprite).isSprite) (mat as THREE.SpriteMaterial).opacity = Math.min(1, e.life / 0.5);
      if (e.life <= 0) {
        if (e.grow === 1) e.obj.scale.setScalar(1);
        else {
          this.fxGroup.remove(e.obj);
          disposeObject(e.obj);
        }
        this.effects = this.effects.filter((x) => x !== e);
      }
    }
  }

  private celebrate() {
    this.stopWork();
    this.player.setPose('cheer', 'down');
    if (this.confetti) {
      this.fxGroup.remove(this.confetti.points);
      disposeObject(this.confetti.points);
    }
    const n = 140;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const vel = new Float32Array(n * 3);
    const palette = ['#f43f5e', '#fbbf24', '#34d399', '#60a5fa', '#a78bfa'].map((c) => new THREE.Color(c));
    for (let i = 0; i < n; i++) {
      pos.set([this.player.x, 2.1, this.player.z], i * 3);
      const a = Math.random() * Math.PI * 2;
      const sp = 1.5 + Math.random() * 3;
      vel.set([Math.cos(a) * sp, 4 + Math.random() * 4, Math.sin(a) * sp], i * 3);
      const c = palette[i % palette.length];
      col.set([c.r, c.g, c.b], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const points = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.12, vertexColors: true }));
    this.fxGroup.add(points);
    this.confetti = { points, vel, life: 2 };
    this.later(1500, () => this.player.pose === 'cheer' && this.player.stand('down'));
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
      arr[i + 1] = Math.max(0.03, arr[i + 1] + c.vel[i + 1] * dt);
      arr[i + 2] += c.vel[i + 2] * dt;
    }
    attr.needsUpdate = true;
    if (c.life <= 0) {
      this.fxGroup.remove(c.points);
      disposeObject(c.points);
      this.confetti = null;
    }
  }

  private goToCity() {
    this.cancelModes();
    patchUi({ scene: 'city' });
  }

  // --- Entrada (teclado, mouse e toque) -------------------------------------------------------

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
        if (k.startsWith('arrow')) e.preventDefault();
      }
      if ((k === 'e' || k === ' ') && !this.blockedByUi()) {
        e.preventDefault();
        this.interactFocused();
      }
      if (k === 'escape') this.cancelModes();
    };
    const up = (e: KeyboardEvent) => this.keys.delete(e.key.toLowerCase());
    const blur = () => this.keys.clear();
    const canvas = this.renderer.domElement;
    const pdown = (e: PointerEvent) => {
      this.drag = { x: e.clientX, y: e.clientY, moved: false, button: e.button };
      canvas.setPointerCapture?.(e.pointerId);
    };
    const pmove = (e: PointerEvent) => {
      this.pointer = { x: e.clientX, y: e.clientY };
      if (this.ghost) {
        const p = this.floorPoint(e.clientX, e.clientY);
        if (p) this.positionGhost(p.x, p.z);
      }
      if (!this.drag) return;
      const dx = e.clientX - this.drag.x;
      const dy = e.clientY - this.drag.y;
      if (!this.drag.moved && Math.hypot(dx, dy) < 6) return;
      this.drag.moved = true;
      this.yaw = Math.max(-1.25, Math.min(1.25, this.yaw - dx * 0.006));
      this.pitch = Math.max(0.42, Math.min(1.35, this.pitch + dy * 0.004));
      this.drag.x = e.clientX;
      this.drag.y = e.clientY;
    };
    const pup = (e: PointerEvent) => {
      const d = this.drag;
      this.drag = null;
      if (!d || d.moved || this.blockedByUi()) return;
      if (d.button === 2) {
        this.cancelModes();
        return;
      }
      if (d.button === 0) this.clickAt(e.clientX, e.clientY);
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      this.dist = Math.max(5, Math.min(26, this.dist * (1 + Math.sign(e.deltaY) * 0.1)));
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

  private ndc(cx: number, cy: number): THREE.Vector2 {
    const rect = this.renderer.domElement.getBoundingClientRect();
    return new THREE.Vector2(((cx - rect.left) / rect.width) * 2 - 1, -((cy - rect.top) / rect.height) * 2 + 1);
  }

  private floorPoint(cx: number, cy: number): Vec2 | null {
    this.raycaster.setFromCamera(this.ndc(cx, cy), this.camera);
    const p = new THREE.Vector3();
    return this.raycaster.ray.intersectPlane(this.floorPlane, p) ? { x: p.x, z: p.z } : null;
  }

  /** O que está sob o ponteiro: móvel, pessoa ou porta. */
  private pick(cx: number, cy: number): { itemId?: string; person?: Person; door?: boolean } | null {
    this.raycaster.setFromCamera(this.ndc(cx, cy), this.camera);
    const targets = [this.furnitureGroup, this.peopleGroup, this.doorPivot];
    const hits = this.raycaster.intersectObjects(targets, true);
    for (const h of hits) {
      if ((h.object as THREE.Sprite).isSprite) continue;
      const ud = h.object.userData;
      if (ud.itemId) return { itemId: ud.itemId as string };
      if (ud.person) return { person: ud.person as Person };
      if (ud.door) return { door: true };
    }
    return null;
  }

  private clickAt(cx: number, cy: number) {
    if (this.ghost) {
      const p = this.floorPoint(cx, cy);
      if (p) this.placeGhost(p.x, p.z);
      return;
    }
    const hit = this.pick(cx, cy);
    if (hit?.itemId) {
      this.onFurnitureClick(hit.itemId);
      return;
    }
    if (hit?.person) {
      const e = this.employees.find((x) => x.p === hit.person);
      if (e && e.state !== 'away') {
        this.openMenuFor({ id: `npc:${e.role}:${e.index}`, label: roleTitle(e.role, e.p.look.gender), stand: { x: e.p.x, z: e.p.z }, face: 'down', options: [{ label: 'Conversar', run: () => this.talkTo(e) }] }, true);
        return;
      }
    }
    if (hit?.door) {
      this.openMenuFor(this.doorInteractable());
      return;
    }
    if (world3dStore.get().menu) {
      this.closeMenu();
      return;
    }
    const p = this.floorPoint(cx, cy);
    if (!p) return;
    const t = this.toTile(p.x, p.z);
    if (this.grid[t.y]?.[t.x] !== false) return;
    this.stopWork();
    const pts = this.pathPoints({ x: this.player.x, z: this.player.z }, t);
    if (pts) {
      this.player.walk(pts);
      this.marker(p);
    }
  }

  private marker(p: Vec2) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.3, 24), sharedMat('marker', () => new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85, depthWrite: false })));
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(p.x, 0.04, p.z);
    this.fxGroup.add(ring);
    this.effects.push({ obj: ring, life: 0.45, total: 0.45, grow: -0.7 });
  }

  private updateHover(dt: number) {
    this.hoverTimer -= dt;
    if (this.hoverTimer > 0 || !this.pointer || this.drag) return;
    this.hoverTimer = 0.12;
    const hit = this.ghost ? null : this.pick(this.pointer.x, this.pointer.y);
    const want = hit ? 'pointer' : this.ghost ? 'crosshair' : 'default';
    if (this.renderer.domElement.style.cursor !== want) this.renderer.domElement.style.cursor = want;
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

  // --- Câmera e paredes cortadas --------------------------------------------------------------

  private updateCamera(dt: number) {
    const b = roomBounds(this.dims);
    // a câmera segue o jogador, mas sem sair muito da loja
    const tx = Math.max(b.left - 6, Math.min(b.right + 6, this.player.x));
    const tz = Math.max(b.back, Math.min(CURB_Z + 2, this.player.z));
    this.camTarget.x += (tx - this.camTarget.x) * Math.min(1, dt * 6);
    this.camTarget.z += (tz - this.camTarget.z) * Math.min(1, dt * 6);
    this.camTarget.y = 1.2;
    const flat = Math.cos(this.pitch) * this.dist;
    this.camera.position.set(this.camTarget.x + Math.sin(this.yaw) * flat, this.camTarget.y + Math.sin(this.pitch) * this.dist, this.camTarget.z + Math.cos(this.yaw) * flat);
    this.camera.lookAt(this.camTarget);
    this.sky.mesh.position.copy(this.camera.position);
    // paredes entre a câmera e a loja ficam baixinhas (como numa maquete)
    const cam = this.camera.position;
    const inside = this.player.z < -0.4;
    for (const w of this.walls) {
      const cut =
        w.side === 'left' ? cam.x < b.left - 0.3 : w.side === 'right' ? cam.x > b.right + 0.3 : w.side === 'back' ? cam.z < b.back - 0.3 : inside && cam.z > 0;
      const target = cut ? (w.side === 'front' ? 0 : 0.1) : 1;
      w.group.scale.y += (target - w.group.scale.y) * Math.min(1, dt * 10);
      if (w.side === 'front') w.group.visible = w.group.scale.y > 0.05;
    }
  }

  // --- Laço principal --------------------------------------------------------------------------

  private loop = () => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.clock += dt;
    const ui = uiStore.get();
    const running = isTimeRunning(ui);
    const speed = running ? ui.speed : 0;

    const tick = tickClock(dt * 1000);
    if (this.disposed) return;
    if (tick.closed) this.onDayClosed(tick.closed.day.revenue - tick.closed.day.totalCosts);
    if (tick.opened) this.onDayOpened();
    if (this.replanAt && this.clock >= this.replanAt) {
      this.replanAt = 0;
      this.runReplan();
    }
    const due = this.timers.filter((t) => t.at <= this.clock);
    if (due.length) {
      this.timers = this.timers.filter((t) => t.at > this.clock);
      for (const t of due) t.fn();
    }

    this.updatePlayer(dt, running);
    this.updateCustomers(dt, speed);
    for (const b of dueSales(uiStore.get().minute)) {
      // pedidos online, entregas e filiais: entram no caixa sem aparecer andando
      patchUi({ pendingRevenue: uiStore.get().pendingRevenue + b.amount });
      this.floatText(this.tc(this.dims.door.x, this.dims.door.y), salesBatchLabel(this.state, b), '#fde047', 3.2);
      sfx.sale(b.amount);
    }
    this.updateEmployees(dt, speed);
    this.updateVisitor(dt, speed);
    this.updateWork(dt, speed);
    this.updateAmbient(dt, speed);
    this.updateDoor(dt);
    this.updateElevators(dt);
    this.updateSky(dt);
    this.updateFocus();
    this.updateHover(dt);
    this.updateEffects(dt);
    this.updateConfetti(dt);
    this.updateCamera(dt);
    this.renderer.render(this.scene, this.camera);
  };
}
