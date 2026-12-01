import { describe, expect, it } from 'vitest';
import { createGame } from '../game/engine';
import { simulateDay, ticketMultiplier } from '../game/simulation';
import type { GameState } from '../game/types';
import { draft } from '../test/bots';
import { OPEN } from './clock';
import { dueSales, planCustomers } from './customerPlan';

function bigStore(): GameState {
  // loja de cosméticos já grande: muitos clientes fiéis, espaço e equipe
  const s = createGame(draft('beleza'), 42);
  return {
    ...s,
    infraLevel: 4,
    activeCustomers: 20_000,
    reputation: 90,
    satisfaction: 90,
    employees: { ...s.employees, atendente: 6, vendedor: 4, gerente: 1 },
  };
}

describe('clientes no cenário: dinheiro realista', () => {
  it('cada cliente da loja paga o tíquete real (preço x itens), nunca a receita do dia inteira', () => {
    const s = bigStore();
    const day = simulateDay(s).day;
    expect(day.unitsSold).toBeGreaterThan(12);
    const plan = planCustomers(s, OPEN, 1);
    // o valor de uma compra fica perto do preço do produto
    expect(plan.value).toBeLessThanOrEqual(s.price * ticketMultiplier(s) + 0.01);
    expect(plan.value).toBeGreaterThan(s.price * 0.5);
    expect(plan.value).toBeCloseTo(day.revenue / day.unitsSold, 6);
  });

  it('loja + pedidos online/filiais somam a receita do dia (sem dinheiro inventado)', () => {
    const s = bigStore();
    const day = simulateDay(s).day;
    const plan = planCustomers(s, OPEN, 1);
    const inStore = plan.times.filter((t) => t > 0).length * plan.value;
    const online = plan.batches.reduce((a, b) => a + b.amount, 0);
    expect(plan.batches.length).toBeGreaterThan(0);
    for (const b of plan.batches) expect(b.amount).toBeCloseTo(b.orders * plan.value, 6);
    // diferença máxima: menos de um pedido (sobra que não fecha um pedido inteiro)
    expect(Math.abs(inStore + online - day.revenue)).toBeLessThan(plan.value + 0.01);
  });

  it('os lotes chegam uma vez só, ao longo do expediente', () => {
    const s = bigStore();
    const plan = planCustomers(s, OPEN, 1);
    const all = plan.batches.length;
    const first = dueSales(plan.batches[0].minute);
    expect(first.length).toBe(1);
    expect(dueSales(plan.batches[0].minute)).toHaveLength(0);
    const rest = dueSales(plan.batches[all - 1].minute);
    expect(first.length + rest.length).toBe(all);
  });
});
