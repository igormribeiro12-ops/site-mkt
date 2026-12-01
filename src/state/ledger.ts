// Extrato da empresa: registra cada entrada e saída do caixa com o motivo,
// observando as mudanças da partida. Fica salvo no navegador junto com o jogo.

import type { CostBreakdown, GameState } from '../game/types';
import { sfx } from '../world/sound';
import { createStore, gameStore } from './store';

export const LEDGER_KEY = 'startup-tycoon:ledger:v1';
const MAX_ENTRIES = 60;

export type LedgerKind = 'day' | 'month' | 'action' | 'event' | 'other';

export interface LedgerEntry {
  id: number;
  amount: number;
  label: string;
  kind: LedgerKind;
  month: number;
  day: number;
  /** Fechamento do dia: vendas e custos do dia. */
  revenue?: number;
  costs?: CostBreakdown;
}

interface LedgerState {
  /** Partida a que o extrato pertence. */
  gameId: string | null;
  entries: LedgerEntry[];
}

export const ledgerStore = createStore<LedgerState>({ gameId: null, entries: [] });

function load(gameId: string): LedgerEntry[] {
  try {
    const raw = window.localStorage.getItem(LEDGER_KEY);
    if (!raw) return [];
    const saved = JSON.parse(raw) as LedgerState;
    return saved.gameId === gameId && Array.isArray(saved.entries) ? saved.entries : [];
  } catch {
    return [];
  }
}

function save(state: LedgerState) {
  try {
    window.localStorage.setItem(LEDGER_KEY, JSON.stringify(state));
  } catch {
    /* sem armazenamento */
  }
}

/** "Comprou mesa de trabalho (R$ 450)." → "Comprou mesa de trabalho" */
export function cleanLabel(text: string): string {
  return text
    .replace(/\s*\([^()]*R\$[^()]*\)/g, '')
    .replace(/\s+por\s+-?R\$\s?[\d.,]+/g, '')
    .replace(/[.\s]+$/, '');
}

/** Descreve o que mudou o caixa entre dois estados da mesma partida. */
export function describeChange(prev: GameState, next: GameState): Omit<LedgerEntry, 'id' | 'amount'> {
  const base = { month: prev.month, day: prev.world.day };
  if (next.month !== prev.month) return { ...base, kind: 'month', label: `Fechamento do dia ${prev.world.day} e do mês ${prev.month}` };
  if (next.world.day !== prev.world.day) {
    return { ...base, kind: 'day', label: `Fechamento do dia ${prev.world.day}` };
  }
  if (prev.pendingEvent && !next.pendingEvent && next.lastEventOutcome) return { ...base, kind: 'event', label: `Evento: ${next.lastEventOutcome.title}` };
  if (next.decisions.length > prev.decisions.length) return { ...base, kind: 'action', label: cleanLabel(next.decisions[next.decisions.length - 1].text) };
  return { ...base, kind: 'other', label: 'Movimentação no caixa' };
}

let nextId = 1;
let dayDetail: { revenue: number; costs: CostBreakdown } | null = null;

/** Guarda as vendas e os custos do dia que está fechando (antes de atualizar a partida). */
export function noteDayClose(revenue: number, costs: CostBreakdown) {
  dayDetail = { revenue, costs };
}

/** Liga o extrato à partida (chamado uma vez pela aplicação). */
export function startLedger(): () => void {
  let prev = gameStore.get();
  if (prev) {
    const entries = load(prev.createdAt);
    nextId = entries.reduce((m, e) => Math.max(m, e.id + 1), 1);
    ledgerStore.set({ gameId: prev.createdAt, entries });
  }
  return gameStore.subscribe(() => {
    const next = gameStore.get();
    const before = prev;
    prev = next;
    if (!next) return;
    if (!before || before.createdAt !== next.createdAt) {
      const entries = load(next.createdAt);
      nextId = entries.reduce((m, e) => Math.max(m, e.id + 1), 1);
      ledgerStore.set({ gameId: next.createdAt, entries });
      return;
    }
    const amount = next.cash - before.cash;
    if (Math.abs(amount) < 0.5) return;
    const entry: LedgerEntry = { id: nextId++, amount, ...describeChange(before, next) };
    if ((entry.kind === 'day' || entry.kind === 'month') && dayDetail) Object.assign(entry, dayDetail);
    dayDetail = null;
    const state = { gameId: next.createdAt, entries: [entry, ...ledgerStore.get().entries].slice(0, MAX_ENTRIES) };
    ledgerStore.set(state);
    save(state);
    // O fechamento do dia tem o próprio som (caixa registradora).
    if (entry.kind === 'action' || entry.kind === 'event' || entry.kind === 'other') {
      if (amount < 0) sfx.spend();
      else sfx.income();
    }
  });
}

/** Despesas e receitas médias por dia, a partir do último dia fechado. */
export function dailyBurn(game: GameState): { costs: number; revenue: number } {
  const d = game.world.lastDay;
  if (d) return { costs: d.costs, revenue: d.revenue };
  const last = game.history[game.history.length - 1];
  if (last) return { costs: last.totalCosts / 10, revenue: last.revenue / 10 };
  return { costs: 0, revenue: 0 };
}

/** Quantos dias de despesas o caixa (mais a aplicação) cobre sem nenhuma venda. */
export function runwayDays(game: GameState): number | null {
  const { costs } = dailyBurn(game);
  if (costs <= 0) return null;
  return Math.max(0, (game.cash + game.savings) / costs);
}
