// Planeja os clientes que aparecem no cenário ao longo do expediente, a partir
// da simulação da economia.
//
// Cada cliente que entra na loja paga um valor REAL de compra (o tíquete: preço
// do produto x itens por compra), como na vida real. As vendas que não cabem na
// loja (pedidos online, entregas e filiais) chegam em lotes ao longo do dia,
// com a quantidade de pedidos e o valor certos. O valor oficial do dia é
// calculado no fechamento; aqui é só a parte visual.

import { money } from '../game/format';
import { simulateDay } from '../game/simulation';
import type { GameState } from '../game/types';
import { CLOSE, OPEN } from './clock';

/** Vendas fora da loja que chegam juntas num horário. */
export interface SalesBatch {
  minute: number;
  orders: number;
  amount: number;
}

export interface CustomerPlan {
  /** Minutos do dia em que cada cliente chega (negativo = vai embora sem comprar). */
  times: number[];
  /** Valor de cada compra na loja (o tíquete real). */
  value: number;
  /** Pedidos online, entregas e filiais, em lotes por hora. */
  batches: SalesBatch[];
}

/** Máximo de clientes desenhados por dia (o resto vira pedidos fora da loja). */
const MAX_VISIBLE = 12;

let pendingBatches: SalesBatch[] = [];

export function planCustomers(state: GameState, minuteNow: number, fraction: number): CustomerPlan {
  pendingBatches = [];
  if (state.phase !== 'playing' || fraction <= 0) return { times: [], value: 0, batches: [] };
  const preview = simulateDay(state).day;
  const buyers = preview.unitsSold;
  const ticket = buyers > 0 ? preview.revenue / buyers : 0;
  const k = buyers < 0.3 ? 0 : Math.min(MAX_VISIBLE, Math.max(1, Math.round(buyers <= 6 ? buyers : 6 + Math.sqrt(buyers - 6))));
  const remaining = Math.round(k * fraction);
  const angry = preview.unmetOrders > 0.5 ? Math.min(3, Math.round(1 + Math.sqrt(preview.unmetOrders) / 3)) : 0;
  const angryLeft = Math.round(angry * fraction);
  const start = Math.max(minuteNow, OPEN + 10);
  const end = CLOSE - 50;
  const times: number[] = [];
  const batches: SalesBatch[] = [];
  if (end <= start) return { times, value: ticket, batches };
  for (let i = 0; i < remaining + angryLeft; i++) {
    const t = start + Math.random() * (end - start);
    times.push(i < remaining ? t : -t);
  }
  times.sort((a, b) => Math.abs(a) - Math.abs(b));
  // O resto das vendas do dia: pedidos que não aparecem andando na loja.
  const others = Math.max(0, buyers * fraction - remaining);
  const hours = Math.max(1, Math.floor((end - start) / 60));
  let carry = 0;
  for (let h = 1; h <= hours; h++) {
    carry += others / hours;
    const orders = Math.floor(carry + 1e-9);
    if (orders < 1) continue;
    carry -= orders;
    batches.push({ minute: start + h * ((end - start) / hours), orders, amount: orders * ticket });
  }
  pendingBatches = batches.slice();
  return { times, value: ticket, batches };
}

/** Lotes de vendas fora da loja que já chegaram (cada um é entregue uma vez só). */
export function dueSales(minute: number): SalesBatch[] {
  if (minute >= CLOSE || minute < OPEN) {
    pendingBatches = [];
    return [];
  }
  const due = pendingBatches.filter((b) => b.minute <= minute);
  if (due.length) pendingBatches = pendingBatches.filter((b) => b.minute > minute);
  return due;
}

/** Texto do aviso: quantos pedidos e quanto entrou. */
export function salesBatchLabel(state: GameState, b: SalesBatch): string {
  const where = state.branches.length > 0 ? 'nas filiais e online' : 'online e por entrega';
  return `📦 ${b.orders} ${b.orders === 1 ? 'pedido' : 'pedidos'} ${where}: +${money(b.amount)}`;
}
