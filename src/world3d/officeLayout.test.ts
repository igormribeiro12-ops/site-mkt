import { describe, expect, it } from 'vitest';
import { canPlace, findPath } from '../game/layout';
import { getFurniture } from '../game/furniture';
import type { PlacedItem } from '../game/types';
import { MARGIN, TILE, TOP, buildGrid, canStandAt, ghostTile, interiorTile, itemCenter, officeDims, roomBounds, spotPoint, tileToWorld, worldToTile } from './officeLayout';

const items: PlacedItem[] = [
  { id: 'a', type: 'mesa_fundador', x: 1, y: 0 },
  { id: 'b', type: 'caixa', x: 6, y: 3 },
  { id: 'c', type: 'planta', x: 0, y: 0 },
  { id: 'd', type: 'tapete', x: 3, y: 3 },
];

describe('escritório 3D: planta e conversões', () => {
  it('a grade é a mesma do 2D: piso, porta e calçada livres, móveis bloqueiam (tapete não)', () => {
    const d = officeDims(0);
    expect(d.cols).toBe(d.W + 2 + MARGIN * 2);
    const grid = buildGrid(d, items);
    expect(grid[d.door.y][d.door.x]).toBe(false);
    expect(grid[d.sidewalkRow][0]).toBe(false);
    expect(grid[d.sidewalkRow + 1][d.cols - 1]).toBe(false);
    const desk = interiorTile(1, 0);
    expect(grid[desk.y][desk.x]).toBe(true);
    expect(grid[desk.y][desk.x + 1]).toBe(true);
    const rug = interiorTile(3, 3);
    expect(grid[rug.y][rug.x]).toBe(false);
    // ao lado da porta, na linha da fachada, é parede
    expect(grid[d.door.y][d.door.x - 1]).toBe(true);
  });

  it('tile e metros vão e voltam; a fachada fica em z = 0 e a calçada na frente', () => {
    for (const infra of [0, 2, 4]) {
      const d = officeDims(infra);
      for (const [tx, ty] of [
        [0, 0],
        [d.door.x, d.door.y],
        [d.cols - 1, d.rows - 1],
      ]) {
        const w = tileToWorld(d, tx, ty);
        expect(worldToTile(d, w.x + 0.3, w.z - 0.3)).toEqual({ x: tx, y: ty });
      }
      expect(tileToWorld(d, d.door.x, d.door.y).z).toBe(0);
      expect(tileToWorld(d, 0, d.sidewalkRow).z).toBeGreaterThan(0);
      const b = roomBounds(d);
      expect(b.right - b.left).toBeCloseTo(d.W * TILE);
      expect(-b.back).toBeCloseTo(d.H * TILE + TILE / 2);
    }
  });

  it('o fantasma do modo construir cai no tile sob o ponteiro e respeita canPlace', () => {
    const d = officeDims(0);
    const def = getFurniture('sofa')!;
    const c = itemCenter(d, { x: 2, y: 2 }, def);
    expect(ghostTile(d, def, c.x, c.z)).toEqual({ x: 2, y: 2 });
    expect(ghostTile(d, def, c.x + 0.4, c.z - 0.4)).toEqual({ x: 2, y: 2 });
    expect(canPlace(items, 0, 'sofa', 2, 2).ok).toBe(true);
    // em cima do balcão não cabe
    expect(canPlace(items, 0, 'sofa', 6, 3).ok).toBe(false);
  });

  it('o ponto de trabalho da mesa fica no meio da frente e dá para chegar lá da porta', () => {
    const d = officeDims(0);
    const grid = buildGrid(d, items);
    const desk = items[0];
    const sp = spotPoint(d, desk, getFurniture('mesa_fundador')!.staff!);
    const center = itemCenter(d, desk, getFurniture('mesa_fundador')!);
    expect(sp.stand.x).toBeCloseTo(center.x);
    expect(sp.stand.z).toBeCloseTo(center.z + TILE);
    const path = findPath(grid, { x: d.door.x, y: d.door.y }, sp.standTile);
    expect(path).not.toBeNull();
    expect(canStandAt(d, grid, sp.stand.x, sp.stand.z)).toBe(true);
    expect(canStandAt(d, grid, center.x, center.z)).toBe(false);
    expect(TOP).toBe(3);
  });
});
