// Planta do escritório em 3D (dados puros, sem gráficos).
//
// Usa a MESMA grade de tiles do escritório 2D e das regras do jogo
// (src/game/layout): piso, porta na parede da frente e duas faixas de calçada.
// Aqui só se converte tile <-> metros. Assim colocar móveis, caminhos e
// pontos de trabalho seguem exatamente as mesmas regras nos dois modos.

import { type FurnitureDef, type Spot, getFurniture } from '../game/furniture';
import { type Tile, roomSize, spotTiles } from '../game/layout';
import type { PlacedItem } from '../game/types';

export type Vec2 = { x: number; z: number };

/** Tamanho de um tile em metros. */
export const TILE = 1.2;
/** Tiles livres de cada lado da loja (calçada). */
export const MARGIN = 4;
/** Linhas acima do piso (fundos). */
export const TOP = 3;
export const WALL_H = 3.2;
export const WALL_T = 0.24;

export interface OfficeDims {
  /** Piso (tiles). */
  W: number;
  H: number;
  /** Grade inteira (com calçada e fundos). */
  cols: number;
  rows: number;
  door: Tile;
  sidewalkRow: number;
}

export function officeDims(infraLevel: number): OfficeDims {
  const { w, h } = roomSize(infraLevel);
  return { W: w, H: h, cols: w + 2 + MARGIN * 2, rows: h + TOP + 5, door: { x: MARGIN + 1 + Math.floor(w / 2), y: h + TOP }, sidewalkRow: h + TOP + 1 };
}

/** Centro de um tile da grade em metros. A parede da frente fica em z = 0; a rua, em z > 0. */
export function tileToWorld(d: OfficeDims, tx: number, ty: number): Vec2 {
  return { x: (tx - (d.cols - 1) / 2) * TILE, z: (ty - (TOP + d.H)) * TILE };
}

export function worldToTile(d: OfficeDims, x: number, z: number): Tile {
  // + 0 evita o -0 de Math.round (o tile 0 é sempre o mesmo)
  return { x: Math.round(x / TILE + (d.cols - 1) / 2) + 0, y: Math.round(z / TILE + TOP + d.H) + 0 };
}

/** Tile do piso (coordenadas do jogo) para tile da grade. */
export function interiorTile(ix: number, iy: number): Tile {
  return { x: ix + MARGIN + 1, y: iy + TOP };
}

/** Bordas internas do piso, em metros. */
export function roomBounds(d: OfficeDims) {
  const left = tileToWorld(d, MARGIN + 1, 0).x - TILE / 2;
  const right = tileToWorld(d, MARGIN + d.W, 0).x + TILE / 2;
  const back = tileToWorld(d, 0, TOP).z - TILE / 2;
  return { left, right, back, front: 0 };
}

/** Grade de passagem (true = bloqueado): piso, porta e calçada livres; móveis e paredes bloqueiam. */
export function buildGrid(d: OfficeDims, items: PlacedItem[]): boolean[][] {
  const grid = Array.from({ length: d.rows }, () => Array<boolean>(d.cols).fill(true));
  for (let iy = 0; iy < d.H; iy++) for (let ix = 0; ix < d.W; ix++) grid[iy + TOP][ix + MARGIN + 1] = false;
  for (const item of items) {
    const def = getFurniture(item.type);
    if (!def || def.walkable) continue;
    for (let dx = 0; dx < def.w; dx++)
      for (let dy = 0; dy < def.h; dy++) {
        const row = grid[item.y + dy + TOP];
        if (row && item.x + dx + MARGIN + 1 < d.cols) row[item.x + dx + MARGIN + 1] = true;
      }
  }
  grid[d.door.y][d.door.x] = false;
  for (let tx = 0; tx < d.cols; tx++) {
    grid[d.sidewalkRow][tx] = false;
    grid[d.sidewalkRow + 1][tx] = false;
  }
  return grid;
}

/** Centro do móvel (no chão) em metros. */
export function itemCenter(d: OfficeDims, item: { x: number; y: number }, def: Pick<FurnitureDef, 'w' | 'h'>): Vec2 {
  const t = interiorTile(item.x, item.y);
  const c = tileToWorld(d, t.x, t.y);
  return { x: c.x + ((def.w - 1) * TILE) / 2, z: c.z + ((def.h - 1) * TILE) / 2 };
}

/** Onde a pessoa fica para usar o móvel (mesas de 2 tiles: no meio da frente). */
export function spotPoint(d: OfficeDims, item: PlacedItem, spot: Spot) {
  const def = getFurniture(item.type)!;
  const { stand, approach } = spotTiles(item, spot);
  const standTile = interiorTile(stand.x, stand.y);
  const approachTile = interiorTile(approach.x, approach.y);
  const p = tileToWorld(d, standTile.x, standTile.y);
  const offset = def.w === 2 && spot.dx === 0 ? TILE / 2 : 0;
  return { stand: { x: p.x + offset, z: p.z }, standTile, approachTile, approach: tileToWorld(d, approachTile.x, approachTile.y) };
}

/** Tile do piso (coordenadas do jogo) para posicionar um móvel com o ponteiro em (x, z). */
export function ghostTile(d: OfficeDims, def: Pick<FurnitureDef, 'w' | 'h'>, x: number, z: number): Tile {
  const t = worldToTile(d, x - ((def.w - 1) * TILE) / 2, z - ((def.h - 1) * TILE) / 2);
  return { x: t.x - MARGIN - 1, y: t.y - TOP };
}

/** O círculo do personagem cabe nesse ponto (sem invadir móveis e paredes)? */
export function canStandAt(d: OfficeDims, grid: boolean[][], x: number, z: number, r = 0.26): boolean {
  for (const [ox, oz] of [
    [-r, -r],
    [r, -r],
    [-r, r],
    [r, r],
  ]) {
    const t = worldToTile(d, x + ox, z + oz);
    if (grid[t.y]?.[t.x] !== false) return false;
  }
  return true;
}

/** Ângulo (rotação em y) para olhar numa direção da grade. */
export function faceAngle(face: 'up' | 'down' | 'left' | 'right'): number {
  return face === 'up' ? Math.PI : face === 'down' ? 0 : face === 'left' ? -Math.PI / 2 : Math.PI / 2;
}
