// Encargos trabalhistas (simulação educativa e simplificada).
//
// O custo mensal de cada cargo no jogo é o custo TOTAL do funcionário para a
// empresa. Aqui ele é separado em salário, FGTS e as provisões de 13º salário e
// de férias (com o adicional de 1/3), como na contabilidade real.
//
// No Simples Nacional, a contribuição patronal ao INSS (CPP) já está dentro da
// guia de impostos (ver taxes.ts), por isso não aparece aqui.
//
// O 13º é guardado mês a mês e sai do caixa de uma vez nos meses 12, 24, 36...
// (na vida real, em duas parcelas no fim do ano).

import { money } from './format';
import type { GameState } from './types';

export const LABOR_RULES = {
  fgts: 0.08,
  /** Um salário extra por ano. */
  thirteenth: 1 / 12,
  /** Férias: um salário por ano com mais 1/3. */
  vacation: (1 / 12) * (4 / 3),
  /** O 13º é pago a cada X meses de jogo. */
  thirteenthEvery: 12,
};

export interface LaborState {
  /** 13º salário (com FGTS) guardado e ainda não pago. */
  provision13: number;
  paid13: number;
  notices: string[];
}

export function emptyLabor(): LaborState {
  return { provision13: 0, paid13: 0, notices: [] };
}

export function laborOf(state: GameState): LaborState {
  return state.labor ?? emptyLabor();
}

/** Custo total ÷ salário base. */
export function payrollFactor(): number {
  const { fgts, thirteenth, vacation } = LABOR_RULES;
  return (1 + thirteenth + vacation) * (1 + fgts);
}

export interface PayrollBreakdown {
  base: number;
  fgts: number;
  thirteenth: number;
  vacation: number;
  total: number;
}

/** Divide um custo mensal total em salário, FGTS, 13º e férias (provisões já com FGTS). */
export function payrollBreakdown(total: number): PayrollBreakdown {
  const { fgts, thirteenth, vacation } = LABOR_RULES;
  const base = total / payrollFactor();
  return { base, fgts: base * fgts, thirteenth: base * thirteenth * (1 + fgts), vacation: base * vacation * (1 + fgts), total };
}

/** Parte do custo de salários do dia que fica guardada para o 13º. */
export function thirteenthShare(salariesCost: number): number {
  return payrollBreakdown(salariesCost).thirteenth;
}

export function accrue13(state: GameState, amount: number): GameState {
  if (amount <= 0) return state;
  const l = laborOf(state);
  return { ...state, labor: { ...l, provision13: l.provision13 + amount } };
}

/** No mês do 13º, o valor guardado sai do caixa. */
export function closeLaborMonth(state: GameState, month: number): GameState {
  const l = laborOf(state);
  if (month % LABOR_RULES.thirteenthEvery !== 0 || l.provision13 < 0.5) return state.labor ? state : { ...state, labor: l };
  const amount = l.provision13;
  return {
    ...state,
    cash: state.cash - amount,
    labor: {
      provision13: 0,
      paid13: l.paid13 + amount,
      notices: [...l.notices, `Pagamento do 13º salário da equipe: ${money(amount)} saíram do caixa (estavam guardados mês a mês).`],
    },
  };
}

export function takeLaborNotices(state: GameState): { state: GameState; notices: string[] } {
  const l = state.labor;
  if (!l || !l.notices.length) return { state, notices: [] };
  return { state: { ...state, labor: { ...l, notices: [] } }, notices: l.notices };
}

/** Meses até o próximo pagamento do 13º. */
export function monthsTo13(month: number): number {
  const r = month % LABOR_RULES.thirteenthEvery;
  return r === 0 ? 0 : LABOR_RULES.thirteenthEvery - r;
}
