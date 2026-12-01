// Sistema tributário do jogo: apuração, declaração mensal, atraso, malha fina e
// regularização de pendências.
//
// SIMULAÇÃO EDUCATIVA. É um modelo simplificado inspirado no Simples Nacional
// (Lei Complementar 123/2006): uma guia única (DAS) por mês, com alíquota que
// sobe conforme a receita dos últimos 12 meses. Não serve para calcular nem
// declarar impostos de verdade. Todas as regras ficam em TAX_RULES e podem ser
// ajustadas sem mexer no resto do jogo.

import { money } from './format';
import { createId } from './id';
import { issChange } from './politics';
import { rngFor } from './rng';
import type { GameState, SegmentId } from './types';

export type TaxSphere = 'federal' | 'estadual' | 'municipal';

export interface TaxComponent {
  /** Sigla do tributo. */
  id: string;
  name: string;
  sphere: TaxSphere;
  /** Parte da guia que vai para este tributo (as partes somam 1). */
  share: number;
}

export const TAX_RULES = {
  regime: 'Simples Nacional (modelo simplificado do jogo)',
  /** Alíquota efetiva pela receita bruta dos últimos 12 meses (RBT12). */
  brackets: [
    { upTo: 360_000, rate: 0.08 },
    { upTo: 1_800_000, rate: 0.095 },
    { upTo: Infinity, rate: 0.115 },
  ],
  /**
   * Repartição da guia entre os tributos. Proporções aproximadas da 1ª faixa
   * dos anexos I (comércio) e III (serviços) da LC 123/2006, usadas só para
   * mostrar quem recebe cada parte (União, estado ou município).
   */
  composition: {
    comercio: [
      { id: 'IRPJ', name: 'Imposto de Renda da empresa', sphere: 'federal', share: 0.055 },
      { id: 'CSLL', name: 'Contribuição sobre o lucro', sphere: 'federal', share: 0.035 },
      { id: 'COFINS', name: 'Contribuição para a seguridade', sphere: 'federal', share: 0.1274 },
      { id: 'PIS', name: 'PIS/Pasep', sphere: 'federal', share: 0.0276 },
      { id: 'CPP', name: 'Previdência patronal (INSS)', sphere: 'federal', share: 0.415 },
      { id: 'ICMS', name: 'Imposto sobre mercadorias', sphere: 'estadual', share: 0.34 },
    ],
    servicos: [
      { id: 'IRPJ', name: 'Imposto de Renda da empresa', sphere: 'federal', share: 0.04 },
      { id: 'CSLL', name: 'Contribuição sobre o lucro', sphere: 'federal', share: 0.035 },
      { id: 'COFINS', name: 'Contribuição para a seguridade', sphere: 'federal', share: 0.1282 },
      { id: 'PIS', name: 'PIS/Pasep', sphere: 'federal', share: 0.0278 },
      { id: 'CPP', name: 'Previdência patronal (INSS)', sphere: 'federal', share: 0.434 },
      { id: 'ISS', name: 'Imposto sobre serviços', sphere: 'municipal', share: 0.335 },
    ],
  } satisfies Record<string, TaxComponent[]>,
  /** Segmentos que vendem mercadorias (ICMS); os demais prestam serviços (ISS). */
  goodsSegments: ['comercio', 'moda', 'alimentacao', 'lanchonete', 'petshop'] as SegmentId[],
  /** A declaração do mês M vence no fim do mês M + dueMonths. */
  dueMonths: 1,
  /** Multa por atraso sobre o imposto (simplificada). */
  lateFine: 0.2,
  /** Juros por mês de atraso sobre a pendência. */
  lateInterestMonthly: 0.01,
  /** Multa da fiscalização sobre o imposto que deixou de ser declarado. */
  auditFine: 0.75,
  /** Diferença tolerada entre o declarado e o registrado (arredondamentos). */
  tolerance: 0.01,
  /** Chance de cair na malha: base + peso × diferença percentual. */
  auditBase: 0.35,
  auditWeight: 3,
  /** Reputação perdida quando a fiscalização encontra sonegação. */
  auditReputation: 5,
  /** Meses até a pendência ir para a dívida ativa e ser bloqueada na conta (penhora). */
  seizureMonths: 2,
};

export interface Declaration {
  /** Mês de competência (o mês em que as vendas aconteceram). */
  month: number;
  /** Receita registrada pelo sistema de vendas. */
  revenue: number;
  /** Imposto apurado sobre a receita registrada. */
  tax: number;
  rate: number;
  /** Último mês para entregar sem multa. */
  dueMonth: number;
  /** Preenchido na entrega. */
  declaredRevenue?: number;
  paid?: number;
  filedMonth?: number;
  late?: boolean;
}

export interface TaxDebt {
  id: string;
  label: string;
  amount: number;
  month: number;
}

export interface Audit {
  /** Competência fiscalizada. */
  month: number;
  /** Mês em que o resultado da fiscalização chega. */
  resolveMonth: number;
  /** Imposto que deixou de ser pago (0 se não houver problema). */
  missingTax: number;
  caught: boolean;
}

export interface FiscalState {
  /** Receita e imposto do mês corrente (ainda não declarados). */
  accruedRevenue: number;
  accruedTax: number;
  /** Declaração aberta, esperando a entrega. */
  open: Declaration | null;
  history: Declaration[];
  debts: TaxDebt[];
  audits: Audit[];
  /** Avisos da Receita ainda não mostrados ao jogador. */
  notices: string[];
  totalPaid: number;
}

export function emptyFiscal(): FiscalState {
  return { accruedRevenue: 0, accruedTax: 0, open: null, history: [], debts: [], audits: [], notices: [], totalPaid: 0 };
}

export function fiscalOf(state: GameState): FiscalState {
  return state.fiscal ?? emptyFiscal();
}

export function taxKind(segment: SegmentId): 'comercio' | 'servicos' {
  return TAX_RULES.goodsSegments.includes(segment) ? 'comercio' : 'servicos';
}

export function taxComposition(segment: SegmentId): TaxComponent[] {
  return TAX_RULES.composition[taxKind(segment)];
}

/** Receita bruta dos últimos 12 meses; empresa nova tem a média anualizada. */
export function revenue12(state: GameState): number {
  const last = state.history.slice(-12);
  if (!last.length) return 0;
  const sum = last.reduce((s, r) => s + r.revenue, 0);
  return (sum / last.length) * 12;
}

/** Alíquota do Simples sem a decisão da prefeitura sobre o ISS. */
export function baseTaxRate(state: GameState): number {
  const rbt = revenue12(state);
  return (TAX_RULES.brackets.find((b) => rbt <= b.upTo) ?? TAX_RULES.brackets[TAX_RULES.brackets.length - 1]).rate;
}

/** Parte da guia que é ISS (só para quem presta serviços). */
export function issShare(segment: SegmentId): number {
  return taxComposition(segment).find((c) => c.id === 'ISS')?.share ?? 0;
}

/** Alíquota efetiva: a prefeitura pode mexer só na parte municipal (ISS). */
export function taxRate(state: GameState): number {
  return baseTaxRate(state) * (1 + issChange(state) * issShare(state.company.segment));
}

export function fiscalDebt(state: GameState): number {
  return fiscalOf(state).debts.reduce((s, d) => s + d.amount, 0);
}

/** Sem pendências e sem declaração atrasada: a empresa tem a "certidão negativa". */
export function isFiscalRegular(state: GameState): boolean {
  return fiscalDebt(state) < 0.5;
}

/** Soma o imposto do dia ao mês corrente (o dinheiro fica no caixa até a declaração). */
export function accrueTax(state: GameState, revenue: number, tax: number): GameState {
  const f = fiscalOf(state);
  return { ...state, fiscal: { ...f, accruedRevenue: f.accruedRevenue + revenue, accruedTax: f.accruedTax + tax } };
}

/**
 * Fechamento fiscal do mês (chamado quando o mês `month` termina):
 * declaração não entregue vira pendência com multa, pendências pagam juros,
 * fiscalizações chegam e a declaração do mês que acabou é aberta.
 */
export function closeFiscalMonth(state: GameState, month: number): GameState {
  const f = fiscalOf(state);
  const notices: string[] = [];
  let debts = f.debts.map((d) => ({ ...d, amount: d.amount * (1 + TAX_RULES.lateInterestMonthly) }));
  let history = f.history;
  let reputation = state.reputation;

  if (f.open && month >= f.open.dueMonth) {
    const amount = f.open.tax * (1 + TAX_RULES.lateFine);
    debts = [...debts, { id: createId('debito'), label: `Declaração do mês ${f.open.month} não entregue (imposto + multa de ${Math.round(TAX_RULES.lateFine * 100)}%)`, amount, month }];
    history = [...history, { ...f.open, late: true }];
    notices.push(`A declaração do mês ${f.open.month} não foi entregue no prazo. Virou pendência de ${money(amount)} com multa.`);
  }

  const audits: Audit[] = [];
  for (const a of f.audits) {
    if (a.resolveMonth > month) {
      audits.push(a);
      continue;
    }
    if (a.caught) {
      const amount = a.missingTax * (1 + TAX_RULES.auditFine);
      debts = [...debts, { id: createId('autuacao'), label: `Fiscalização: receita omitida no mês ${a.month} (imposto + multa de ${Math.round(TAX_RULES.auditFine * 100)}%)`, amount, month }];
      reputation = Math.max(0, reputation - TAX_RULES.auditReputation);
      notices.push(`Fiscalização! A Receita comparou a declaração do mês ${a.month} com as vendas registradas e encontrou diferença. Auto de infração: ${money(amount)}.`);
    }
  }

  // Dívida ativa: pendência antiga é cobrada na Justiça e bloqueada na conta da empresa.
  let cash = state.cash;
  const seized = debts.filter((d) => month - d.month >= TAX_RULES.seizureMonths);
  if (seized.length) {
    const amount = seized.reduce((s, d) => s + d.amount, 0);
    cash -= amount;
    debts = debts.filter((d) => !seized.includes(d));
    reputation = Math.max(0, reputation - 2);
    notices.push(`Dívida ativa: a Justiça bloqueou ${money(amount)} na conta da empresa para pagar pendências fiscais antigas.`);
  }

  const keepOpen = f.open && month < f.open.dueMonth ? f.open : null;
  const open: Declaration | null =
    f.accruedRevenue > 0.5 || f.accruedTax > 0.5
      ? { month, revenue: f.accruedRevenue, tax: f.accruedTax, rate: f.accruedRevenue > 0 ? f.accruedTax / f.accruedRevenue : taxRate(state), dueMonth: month + TAX_RULES.dueMonths }
      : null;
  if (open) notices.push(`Período de declaração fiscal aberto: declare o faturamento do mês ${month} até o fim do mês ${open.dueMonth}.`);

  return {
    ...state,
    cash,
    reputation,
    fiscal: { ...f, accruedRevenue: 0, accruedTax: 0, open: open ?? keepOpen, history, debts, audits, notices: [...f.notices, ...notices] },
  };
}

export type FiscalResult = { ok: true; state: GameState; message: string } | { ok: false; error: string };

/** Entrega a declaração aberta com a receita informada pelo jogador e paga a guia. */
export function fileDeclaration(state: GameState, declaredRevenue: number): FiscalResult {
  const f = fiscalOf(state);
  const d = f.open;
  if (!d) return { ok: false, error: 'Não há declaração aberta.' };
  if (!Number.isFinite(declaredRevenue) || declaredRevenue < 0) return { ok: false, error: 'Informe um faturamento válido.' };
  const declared = Math.round(declaredRevenue * 100) / 100;
  const paid = declared * d.rate;
  if (state.cash < paid) return { ok: false, error: `Saldo insuficiente para pagar a guia de ${money(paid)}. Você tem ${money(state.cash)}.` };

  const gap = d.revenue > 0 ? (d.revenue - declared) / d.revenue : 0;
  const audits = [...f.audits];
  if (gap > TAX_RULES.tolerance) {
    const chance = Math.min(0.95, TAX_RULES.auditBase + TAX_RULES.auditWeight * gap);
    const caught = rngFor(state.seed, d.month, 7)() < chance;
    audits.push({ month: d.month, resolveMonth: state.month + 1 + Math.floor(rngFor(state.seed, d.month, 8)() * 2), missingTax: (d.revenue - declared) * d.rate, caught });
  }
  const record: Declaration = { ...d, declaredRevenue: declared, paid, filedMonth: state.month };
  const overpaid = gap < -TAX_RULES.tolerance;
  const message = overpaid
    ? `Declaração enviada e guia de ${money(paid)} paga. Atenção: você declarou mais do que vendeu e pagou imposto a mais.`
    : gap > TAX_RULES.tolerance
      ? `Declaração enviada e guia de ${money(paid)} paga. O valor ficou abaixo das vendas registradas.`
      : `Declaração do mês ${d.month} enviada e guia de ${money(paid)} paga. Empresa em dia com o fisco.`;
  const next: GameState = {
    ...state,
    cash: state.cash - paid,
    fiscal: { ...f, open: null, history: [...f.history, record], audits, totalPaid: f.totalPaid + paid },
    decisions: [...state.decisions, { month: state.month, kind: 'finance', text: `Pagou a guia de impostos do mês ${d.month} (${money(paid)}).` }],
  };
  return { ok: true, state: next, message };
}

/** Paga uma pendência fiscal (ou todas, sem id). */
export function payTaxDebt(state: GameState, id?: string): FiscalResult {
  const f = fiscalOf(state);
  const targets = f.debts.filter((d) => !id || d.id === id);
  if (!targets.length) return { ok: false, error: 'Não há pendência fiscal.' };
  const amount = targets.reduce((s, d) => s + d.amount, 0);
  if (state.cash < amount) return { ok: false, error: `Saldo insuficiente: a pendência é de ${money(amount)} e você tem ${money(state.cash)}.` };
  const next: GameState = {
    ...state,
    cash: state.cash - amount,
    fiscal: { ...f, debts: f.debts.filter((d) => !targets.includes(d)), totalPaid: f.totalPaid + amount },
    decisions: [...state.decisions, { month: state.month, kind: 'finance', text: `Regularizou pendência fiscal (${money(amount)}).` }],
  };
  return { ok: true, state: next, message: `Pendência regularizada: ${money(amount)} pagos. A empresa voltou a ter certidão negativa.` };
}

/** Entrega a declaração com o valor certo, se houver saldo (usado nas projeções e nos testes). */
export function fileHonestly(state: GameState): GameState {
  const d = fiscalOf(state).open;
  if (!d) return state;
  const r = fileDeclaration(state, d.revenue);
  return r.ok ? r.state : state;
}

/** Retira os avisos da Receita para mostrar ao jogador. */
export function takeNotices(state: GameState): { state: GameState; notices: string[] } {
  const f = fiscalOf(state);
  if (!f.notices.length) return { state, notices: [] };
  return { state: { ...state, fiscal: { ...f, notices: [] } }, notices: f.notices };
}
