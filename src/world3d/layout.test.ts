import { describe, expect, it } from 'vitest';
import { PLACE_LOTS, SIDEWALK_S, buildPlan, colliders, doorOf, isRainyDay, lotBox, resolveCollision, skyAt } from './layout';

describe('cidade 3D: planta e regras puras', () => {
  const plan = buildPlan(12345);

  it('a planta é determinística e tem bairros, serviços, galpões e árvores', () => {
    expect(buildPlan(12345)).toEqual(plan);
    const kinds = new Set(plan.fillers.map((f) => f.kind));
    for (const k of ['house', 'shop', 'warehouse', 'school', 'hospital', 'market', 'gas']) expect(kinds.has(k as never)).toBe(true);
    expect(plan.trees.length).toBeGreaterThan(100);
  });

  it('nenhum prédio se sobrepõe a outro nem aos prédios interativos', () => {
    const boxes = [...PLACE_LOTS.map((l) => lotBox(l, 0)), ...plan.fillers.map((f) => lotBox(f, 0))];
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i];
        const b = boxes[j];
        const overlap = a.minX < b.maxX - 0.01 && a.maxX > b.minX + 0.01 && a.minZ < b.maxZ - 0.01 && a.maxZ > b.minZ + 0.01;
        expect(overlap, `prédios ${i} e ${j} sobrepostos`).toBe(false);
      }
  });

  it('a porta de cada prédio fica livre (dá para chegar sem atravessar parede)', () => {
    const boxes = colliders(plan, PLACE_LOTS);
    for (const lot of PLACE_LOTS) {
      if (lot.id === 'outdoor') continue;
      const door = doorOf(lot);
      const pushed = resolveCollision(door, 0.45, boxes);
      expect(Math.hypot(pushed.x - door.x, pushed.z - door.z), lot.id).toBeLessThan(0.05);
    }
  });

  it('a colisão empurra o jogador para fora das paredes e a calçada é livre', () => {
    const boxes = colliders(plan, PLACE_LOTS);
    const hq = PLACE_LOTS.find((l) => l.id === 'hq')!;
    const inside = resolveCollision({ x: hq.x, z: hq.z }, 0.45, boxes);
    const b = lotBox(hq, 0.3);
    const stillInside = inside.x > b.minX && inside.x < b.maxX && inside.z > b.minZ && inside.z < b.maxZ;
    expect(stillInside).toBe(false);
    const walk = { x: 5, z: SIDEWALK_S };
    expect(resolveCollision(walk, 0.45, boxes)).toEqual(walk);
  });

  it('o céu segue o relógio: dia claro ao meio-dia, noite às 22h, chuva escurece', () => {
    const noon = skyAt(12 * 60, false);
    const night = skyAt(22 * 60, false);
    expect(noon.night).toBe(false);
    expect(night.night).toBe(true);
    expect(noon.sunIntensity).toBeGreaterThan(night.sunIntensity);
    expect(skyAt(12 * 60, true).sunIntensity).toBeLessThan(noon.sunIntensity);
    const rainy = Array.from({ length: 200 }, (_, i) => isRainyDay(7, 1 + Math.floor(i / 10), 1 + (i % 10))).filter(Boolean).length;
    expect(rainy).toBeGreaterThan(15);
    expect(rainy).toBeLessThan(70);
  });
});
