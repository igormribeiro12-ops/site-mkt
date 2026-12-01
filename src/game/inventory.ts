// Estoque, compras e fornecedores.
//
// O preço de compra das mercadorias e insumos oscila mês a mês (safra,
// combustível, câmbio, procura), e cada fornecedor tem preço, frete e prazo de
// entrega diferentes conforme a distância (mesma cidade, mesmo estado ou outra
// região do país). Tudo é calculado por regras fixas e pela semente da partida.
//
// Dois modos:
// - Reposição automática (padrão): o gerente compra do fornecedor local a cada
//   venda, pagando o preço do dia. Simples, sem falta de produto.
// - Compras planejadas: o empresário faz os pedidos, escolhe o fornecedor,
//   paga na hora e espera a entrega. Pode comprar barato quando o preço cai,
//   mas, se o estoque acabar, perde vendas.

import { money } from './format';
import { CITIES, type CityDef, getCity, getState } from './geo';
import { rngFor } from './rng';
import { DAYS_PER_MONTH } from './simulation';
import type { GameState, SegmentId } from './types';

export type SourceTier = 'local' | 'estadual' | 'nacional';

export interface SupplySource {
  id: SourceTier;
  city: CityDef;
  label: string;
  /** Preço da mercadoria em relação ao fornecedor local. */
  priceFactor: number;
  /** Frete por unidade (fração do preço). */
  freightRate: number;
  /** Frete mínimo por pedido. */
  freightFixed: number;
  /** Dias úteis até a entrega. */
  leadDays: number;
}

export interface PurchaseOrder {
  id: string;
  source: SourceTier;
  city: string;
  units: number;
  /** Custo por unidade já com o frete. */
  unitCost: number;
  /** Dia absoluto (contado desde o início da partida) em que a carga chega. */
  arrival: number;
}

export interface InventoryState {
  /** true = reposição automática do fornecedor local. */
  auto: boolean;
  units: number;
  /** Custo médio do estoque, por unidade. */
  avgCost: number;
  orders: PurchaseOrder[];
  /** Avisos (entregas, falta de produto) ainda não mostrados. */
  notices: string[];
  /** Vendas perdidas por falta de estoque no mês. */
  lostThisMonth: number;
}

export const INVENTORY_RULES = {
  /** Perda diária de produtos perecíveis parados no estoque. */
  spoilage: 0.01,
  perishable: ['alimentacao', 'lanchonete'] as SegmentId[],
  /** O depósito comporta até X meses de capacidade de produção. */
  storageMonths: 2.5,
  sources: {
    local: { priceFactor: 1, freightRate: 0, freightFixed: 0, leadDays: 1 },
    estadual: { priceFactor: 0.93, freightRate: 0.03, freightFixed: 180, leadDays: 3 },
    nacional: { priceFactor: 0.85, freightRate: 0.07, freightFixed: 650, leadDays: 6 },
  } satisfies Record<SourceTier, Omit<SupplySource, 'id' | 'city' | 'label'>>,
};

export function emptyInventory(): InventoryState {
  return { auto: true, units: 0, avgCost: 0, orders: [], notices: [], lostThisMonth: 0 };
}

export function inventoryOf(state: GameState): InventoryState {
  return state.inventory ?? emptyInventory();
}

export function absoluteDay(state: GameState): number {
  return (state.month - 1) * DAYS_PER_MONTH + (state.world?.day ?? 1);
}

/**
 * Índice de preço de compra do segmento no mês (1 = normal). Oscila em ciclos
 * de safra e de mercado; inflação e eventos (crise de custos) entram à parte.
 */
export function supplyIndex(state: GameState, month = state.month): number {
  const phase = rngFor(state.seed, 77, 21)() * Math.PI * 2;
  const phase2 = rngFor(state.seed, 78, 21)() * Math.PI * 2;
  return 1 + 0.045 * Math.sin(month * 0.8 + phase) + 0.015 * Math.sin(month * 2.3 + phase2);
}

/** Fornecedores disponíveis: na cidade da sede, na capital (ou maior cidade) do estado e num polo nacional. */
export function supplySources(state: GameState): SupplySource[] {
  const home = getCity(state.homeCity) ?? CITIES[0];
  const sameState = CITIES.filter((c) => c.uf === home.uf && c.id !== home.id).sort((a, b) => Number(!!b.capital) - Number(!!a.capital) || b.pop - a.pop);
  const homeRegion = getState(home.uf)?.region;
  const hubId = homeRegion === 'sudeste' ? 'manaus' : 'sao-paulo';
  const hub = getCity(hubId)!;
  const out: SupplySource[] = [{ id: 'local', city: home, label: `Distribuidor em ${home.name}`, ...INVENTORY_RULES.sources.local }];
  if (sameState[0]) out.push({ id: 'estadual', city: sameState[0], label: `Atacado em ${sameState[0].name} (${sameState[0].uf})`, ...INVENTORY_RULES.sources.estadual });
  out.push({ id: 'nacional', city: hub, label: `Indústria em ${hub.name} (${hub.uf})`, ...INVENTORY_RULES.sources.nacional });
  return out;
}

/** Custo por unidade comprando de um fornecedor (preço + frete), sem o frete mínimo. */
export function sourceUnitCost(baseUnitCost: number, src: SupplySource): number {
  return baseUnitCost * src.priceFactor * (1 + src.freightRate);
}

export function orderTotal(baseUnitCost: number, src: SupplySource, units: number): number {
  return units * sourceUnitCost(baseUnitCost, src) + src.freightFixed;
}

export function storageLimit(monthlyCapacity: number): number {
  return Math.round(monthlyCapacity * INVENTORY_RULES.storageMonths);
}

export function stockInTransit(inv: InventoryState): number {
  return inv.orders.reduce((s, o) => s + o.units, 0);
}

export type InventoryResult = { ok: true; state: GameState; message: string } | { ok: false; error: string };

export function setAutoPurchasing(state: GameState, auto: boolean): InventoryResult {
  const inv = inventoryOf(state);
  if (inv.auto === auto) return { ok: false, error: 'Esse modo já está ativo.' };
  return {
    ok: true,
    state: {
      ...state,
      inventory: { ...inv, auto },
      decisions: [...state.decisions, { month: state.month, kind: 'product', text: auto ? 'Voltou para a reposição automática de estoque.' : 'Passou a planejar as compras de estoque.' }],
    },
    message: auto
      ? 'Reposição automática ligada: o fornecedor local entrega conforme as vendas. O estoque que sobrou continua sendo usado primeiro.'
      : 'Compras planejadas: agora é você quem faz os pedidos. Fique de olho no estoque para não faltar produto!',
  };
}

/**
 * Faz um pedido de compra. `baseUnitCost` é o custo do fornecedor local hoje
 * (vem do motor de simulação) e `monthlyCapacity` limita o tamanho do depósito.
 */
export function placeOrder(state: GameState, tier: SourceTier, units: number, baseUnitCost: number, monthlyCapacity: number, id: string): InventoryResult {
  const inv = inventoryOf(state);
  const src = supplySources(state).find((s) => s.id === tier);
  if (!src) return { ok: false, error: 'Fornecedor indisponível.' };
  const qty = Math.round(units);
  if (qty <= 0) return { ok: false, error: 'Informe uma quantidade.' };
  const room = storageLimit(monthlyCapacity) - inv.units - stockInTransit(inv);
  if (qty > room) return { ok: false, error: `O depósito não comporta: cabem mais ${Math.max(0, Math.floor(room))} unidades.` };
  const total = orderTotal(baseUnitCost, src, qty);
  if (state.cash < total) return { ok: false, error: `Saldo insuficiente: o pedido custa ${money(total)} e você tem ${money(state.cash)}.` };
  const order: PurchaseOrder = { id, source: tier, city: src.city.id, units: qty, unitCost: total / qty, arrival: absoluteDay(state) + src.leadDays };
  return {
    ok: true,
    state: {
      ...state,
      cash: state.cash - total,
      inventory: { ...inv, orders: [...inv.orders, order] },
      decisions: [...state.decisions, { month: state.month, kind: 'product', text: `Comprou ${qty} unidades de estoque de ${src.label} (${money(total)}).` }],
    },
    message: `Pedido feito: ${qty} unidades por ${money(total)} (${money(total / qty, true)} cada, com frete). Entrega em ${src.leadDays} ${src.leadDays === 1 ? 'dia útil' : 'dias úteis'}.`,
  };
}

/** Entregas que chegaram até o dia atual entram no estoque (com custo médio). */
export function receiveOrders(state: GameState): GameState {
  const inv = inventoryOf(state);
  const today = absoluteDay(state);
  const arrived = inv.orders.filter((o) => o.arrival <= today);
  if (!arrived.length) return state;
  let units = inv.units;
  let value = inv.units * inv.avgCost;
  for (const o of arrived) {
    units += o.units;
    value += o.units * o.unitCost;
  }
  const notices = arrived.map((o) => `Chegou a entrega de ${o.units} unidades de ${getCity(o.city)?.name ?? o.city}.`);
  return { ...state, inventory: { ...inv, units, avgCost: units > 0 ? value / units : 0, orders: inv.orders.filter((o) => !arrived.includes(o)), notices: [...inv.notices, ...notices] } };
}

export function takeInventoryNotices(state: GameState): { state: GameState; notices: string[] } {
  const inv = state.inventory;
  if (!inv || !inv.notices.length) return { state, notices: [] };
  return { state: { ...state, inventory: { ...inv, notices: [] } }, notices: inv.notices };
}

export function isPerishable(segment: SegmentId): boolean {
  return INVENTORY_RULES.perishable.includes(segment);
}
