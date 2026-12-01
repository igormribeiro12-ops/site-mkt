// Prefeitura e eleições municipais (simulação educativa).
//
// Candidatos e partidos são FICTÍCIOS. Nenhuma proposta é "boa" ou "ruim" por
// si só: o efeito na economia depende da política escolhida, do orçamento da
// prefeitura (receita x despesa) e da arrecadação de cada ano. Tudo é calculado
// por regras fixas e pela semente da partida (o mesmo jogo dá o mesmo resultado).
//
// Para caber numa partida de 48 meses, o mandato no jogo dura 12 meses (o real
// dura 4 anos).

import { getCity } from './geo';
import { rngFor } from './rng';
import type { GameState, ModifierKind, SegmentId } from './types';

export const ELECTION_EVERY = 12;
/** A campanha começa alguns meses antes da eleição. */
export const CAMPAIGN_MONTHS = 3;

export interface PolicyDef {
  id: string;
  title: string;
  /** O que a prefeitura faz, em linguagem simples. */
  description: string;
  /** Efeito sobre a economia da cidade (fração: 0,05 = +5%). */
  effects: Partial<Record<ModifierKind, number>>;
  /** Mudança no ISS (imposto municipal sobre serviços), relativa: -0,2 = ISS 20% menor. */
  iss?: number;
  /** Despesa da prefeitura (fração da arrecadação). */
  cost: number;
  /** Mudança na arrecadação (fração). */
  revenue: number;
  /** Meses até a política render tudo (obras demoram). */
  delay: number;
  /** Só esses segmentos sentem o efeito (vazio = todos). */
  segments?: SegmentId[];
}

export const POLICIES: PolicyDef[] = [
  { id: 'reduz_iss', title: 'Reduzir o ISS em 20%', description: 'Corta o imposto municipal sobre serviços. Só empresas de serviços pagam ISS; comércio paga ICMS ao estado, que a prefeitura não controla.', effects: {}, iss: -0.2, cost: 0, revenue: -0.08, delay: 0 },
  { id: 'aumenta_iss', title: 'Aumentar o ISS em 15%', description: 'Mais arrecadação para a prefeitura, mais imposto para quem presta serviços.', effects: {}, iss: 0.15, cost: 0, revenue: 0.06, delay: 0 },
  { id: 'reduz_iptu', title: 'Desconto de IPTU para empresas', description: 'O imposto sobre os imóveis comerciais cai e o aluguel fica mais barato.', effects: { fixedCost: -0.04 }, cost: 0, revenue: -0.05, delay: 0 },
  { id: 'aumenta_iptu', title: 'Atualizar o IPTU', description: 'Reajusta o imposto sobre imóveis: o aluguel das empresas sobe.', effects: { fixedCost: 0.04 }, cost: 0, revenue: 0.05, delay: 0 },
  { id: 'infraestrutura', title: 'Asfalto e drenagem nos bairros', description: 'Ruas melhores barateiam as entregas e facilitam a chegada de clientes.', effects: { unitCost: -0.04, demand: 0.02 }, cost: 0.06, revenue: 0, delay: 4 },
  { id: 'educacao', title: 'Escolas técnicas e cursos', description: 'Mão de obra mais qualificada: a equipe produz mais, mas o efeito demora.', effects: { capacity: 0.06 }, cost: 0.05, revenue: 0, delay: 6 },
  { id: 'obras', title: 'Obras públicas e conjuntos habitacionais', description: 'Mais empregos e renda circulando na cidade.', effects: { demand: 0.06 }, cost: 0.07, revenue: 0, delay: 2 },
  { id: 'incentivo', title: 'Sala do Empreendedor e crédito municipal', description: 'Menos burocracia e apoio a quem abre e mantém empresas.', effects: { conversion: 0.03, fixedCost: -0.02 }, cost: 0.03, revenue: 0, delay: 1 },
  { id: 'transporte', title: 'Novas linhas de ônibus', description: 'Mais gente circula pelo comércio dos bairros.', effects: { demand: 0.03 }, cost: 0.04, revenue: 0, delay: 3 },
  {
    id: 'cultura',
    title: 'Festivais e eventos na praça',
    description: 'Movimenta quem vende comida, moda e diversão.',
    effects: { demand: 0.06 },
    cost: 0.02,
    revenue: 0,
    delay: 1,
    segments: ['alimentacao', 'lanchonete', 'entretenimento', 'moda', 'beleza'],
  },
  { id: 'austeridade', title: 'Corte de gastos da prefeitura', description: 'Equilibra as contas públicas, mas menos dinheiro circula na cidade.', effects: { demand: -0.03 }, cost: -0.05, revenue: 0, delay: 0 },
  { id: 'seguranca', title: 'Iluminação e segurança no centro', description: 'Clientes se sentem seguros para sair e comprar.', effects: { demand: 0.02, conversion: 0.02 }, cost: 0.03, revenue: 0, delay: 2 },
];

export function getPolicy(id: string): PolicyDef | undefined {
  return POLICIES.find((p) => p.id === id);
}

/** Linhas de governo: cada candidato sorteia 3 propostas da sua linha. */
const PLATFORMS: { theme: string; pool: string[] }[] = [
  { theme: 'Obras e crescimento', pool: ['obras', 'infraestrutura', 'transporte', 'aumenta_iss', 'reduz_iptu'] },
  { theme: 'Contas em dia e menos impostos', pool: ['reduz_iss', 'reduz_iptu', 'austeridade', 'incentivo', 'infraestrutura'] },
  { theme: 'Educação e mobilidade', pool: ['educacao', 'transporte', 'aumenta_iptu', 'cultura', 'seguranca'] },
  { theme: 'Comércio e bairros vivos', pool: ['incentivo', 'seguranca', 'cultura', 'reduz_iss', 'obras'] },
];

/** Partidos fictícios (não representam partidos reais). */
const PARTIES = [
  { name: 'Partido do Ipê Amarelo', short: 'PIA', color: '#eab308' },
  { name: 'Movimento Cidade Viva', short: 'MCV', color: '#22c55e' },
  { name: 'Aliança Ponte Nova', short: 'APN', color: '#3b82f6' },
  { name: 'Frente Rio Verde', short: 'FRV', color: '#14b8a6' },
  { name: 'Partido Horizonte Comum', short: 'PHC', color: '#a855f7' },
  { name: 'Coletivo Praça Aberta', short: 'CPA', color: '#f97316' },
];

const FIRST = ['Marta', 'Joaquim', 'Lúcia', 'Rogério', 'Sônia', 'Valter', 'Irene', 'Edson', 'Neusa', 'Caio', 'Telma', 'Osmar'];
const LAST = ['Andrade Lima', 'Bezerra', 'Campos Neto', 'Duarte', 'Esteves', 'Fontes', 'Garcia Melo', 'Holanda', 'Mendes', 'Prates'];

export interface Candidate {
  id: string;
  name: string;
  party: string;
  partyShort: string;
  color: string;
  theme: string;
  policies: string[];
  /** Carisma de campanha (fictício). */
  appeal: number;
}

export interface Mandate {
  number: number;
  mayor: Candidate;
  startMonth: number;
  endMonth: number;
  /** Aprovação do governo (0 a 100). */
  approval: number;
  /** Arrecadação do ano em relação ao normal (condições econômicas). */
  economy: number;
}

export interface Election {
  number: number;
  /** Mês em cujo fechamento sai o resultado. */
  month: number;
  candidates: Candidate[];
  /** Pesquisas: uma lista de intenções de voto (0 a 1) por mês de campanha. */
  polls: { month: number; shares: number[] }[];
  /** Candidato em quem o jogador votou. */
  playerVote: string | null;
  debateSeen: boolean;
}

export interface ElectionResult {
  number: number;
  month: number;
  winner: string;
  winnerParty: string;
  shares: { name: string; party: string; share: number }[];
}

export interface PoliticsState {
  mandate: Mandate;
  election: Election | null;
  results: ElectionResult[];
  approvalHistory: { month: number; approval: number }[];
  notices: string[];
}

function makeCandidate(seed: number, number: number, index: number, usedParties: Set<number>, usedPlatforms: Set<number>): Candidate {
  const rand = rngFor(seed, 900 + number * 10 + index, 11);
  let p = Math.floor(rand() * PLATFORMS.length);
  while (usedPlatforms.has(p)) p = (p + 1) % PLATFORMS.length;
  usedPlatforms.add(p);
  let party = Math.floor(rand() * PARTIES.length);
  while (usedParties.has(party)) party = (party + 1) % PARTIES.length;
  usedParties.add(party);
  const pool = [...PLATFORMS[p].pool];
  const policies: string[] = [];
  while (policies.length < 3) policies.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
  const name = `${FIRST[Math.floor(rand() * FIRST.length)]} ${LAST[Math.floor(rand() * LAST.length)]}`;
  return {
    id: `c${number}-${index}`,
    name,
    party: PARTIES[party].name,
    partyShort: PARTIES[party].short,
    color: PARTIES[party].color,
    theme: PLATFORMS[p].theme,
    policies,
    appeal: 0.85 + rand() * 0.3,
  };
}

function economyFor(seed: number, number: number): number {
  return 0.92 + rngFor(seed, 950 + number, 12)() * 0.14;
}

export function initialPolitics(state: GameState): PoliticsState {
  const mayor = makeCandidate(state.seed, 0, 0, new Set(), new Set());
  return {
    mandate: { number: 1, mayor, startMonth: 1, endMonth: ELECTION_EVERY, approval: 50, economy: economyFor(state.seed, 0) },
    election: null,
    results: [],
    approvalHistory: [],
    notices: [],
  };
}

export function politicsOf(state: GameState): PoliticsState {
  return state.politics ?? initialPolitics(state);
}

/** Nome da cidade da sede (a prefeitura é a desse município). */
export function cityName(state: GameState): string {
  return getCity(state.homeCity)?.name ?? 'sua cidade';
}

export interface Budget {
  /** Valores em R$ milhões por mês (fictícios, proporcionais ao porte da cidade). */
  revenue: number;
  spending: number;
  /** Parte das promessas que o orçamento consegue pagar (0,5 a 1). */
  execution: number;
}

/** Orçamento da prefeitura com um conjunto de políticas. */
export function budgetFor(state: GameState, policies: string[], economy: number): Budget {
  const pop = getCity(state.homeCity)?.pop ?? 0.3;
  const base = Math.round((8 + 30 * Math.sqrt(pop)) * 10) / 10;
  let revenue = 1;
  let spending = 0.88;
  for (const id of policies) {
    const p = getPolicy(id);
    if (!p) continue;
    revenue += p.revenue;
    spending += p.cost;
  }
  revenue *= economy;
  const execution = Math.max(0.5, Math.min(1, revenue / spending));
  return { revenue: revenue * base, spending: spending * base, execution };
}

export function currentBudget(state: GameState): Budget {
  const m = politicsOf(state).mandate;
  return budgetFor(state, m.mayor.policies, m.economy);
}

/** Quanto uma política já rende (obras levam meses). */
export function policyRamp(policy: PolicyDef, monthsInOffice: number): number {
  return Math.max(0, Math.min(1, (monthsInOffice + 1) / (policy.delay + 1)));
}

function applies(policy: PolicyDef, segment: SegmentId): boolean {
  return !policy.segments || policy.segments.includes(segment);
}

/** Efeito das políticas do governo atual sobre um parâmetro da economia. */
export function policyModifier(state: GameState, kind: ModifierKind): number {
  const p = politicsOf(state);
  const m = p.mandate;
  const exec = budgetFor(state, m.mayor.policies, m.economy).execution;
  let total = 0;
  for (const id of m.mayor.policies) {
    const pol = getPolicy(id);
    const v = pol?.effects[kind];
    if (!pol || !v || !applies(pol, state.company.segment)) continue;
    // Cortes e aumentos de custo não dependem do orçamento; investimentos sim.
    const scale = pol.cost > 0 ? exec : 1;
    total += v * scale * policyRamp(pol, state.month - m.startMonth);
  }
  return total;
}

/** Mudança relativa do ISS decidida pela prefeitura. */
export function issChange(state: GameState): number {
  const p = politicsOf(state);
  return p.mandate.mayor.policies.reduce((s, id) => s + (getPolicy(id)?.iss ?? 0), 0);
}

function normalize(values: number[]): number[] {
  const sum = values.reduce((a, b) => a + b, 0) || 1;
  return values.map((v) => v / sum);
}

/** Pesquisa de intenção de voto do mês. */
function poll(state: GameState, p: PoliticsState, e: Election, month: number): number[] {
  const rand = rngFor(state.seed, 1000 + month, 13);
  const prev = e.polls[e.polls.length - 1]?.shares;
  return normalize(
    e.candidates.map((c, i) => {
      const incumbent = c.id === p.mandate.mayor.id ? (p.mandate.approval - 50) / 60 : 0;
      const base = prev ? prev[i] * 3 : c.appeal;
      const vote = e.playerVote === c.id ? 0.005 : 0;
      return Math.max(0.05, base * (1 + incumbent * 0.6) * (0.94 + rand() * 0.12) + vote);
    }),
  );
}

/**
 * Fechamento político do mês `month`: aprovação do governo, início da campanha,
 * pesquisas e, no mês da eleição, a apuração e a posse do novo governo.
 */
export function closePoliticsMonth(state: GameState, month: number): GameState {
  const p = politicsOf(state);
  const notices: string[] = [];
  const city = cityName(state);
  const budget = budgetFor(state, p.mandate.mayor.policies, p.mandate.economy);
  const rand = rngFor(state.seed, 1100 + month, 14);
  const approval = Math.max(15, Math.min(85, p.mandate.approval + (budget.execution - 0.85) * 14 + (rand() - 0.5) * 4));
  let mandate: Mandate = { ...p.mandate, approval };
  let election = p.election;
  let results = p.results;

  const nextElection = mandate.endMonth;
  if (!election && month === nextElection - CAMPAIGN_MONTHS) {
    const n = mandate.number;
    const usedParties = new Set<number>();
    const usedPlatforms = new Set<number>();
    const candidates: Candidate[] = [];
    // Governo bem avaliado tenta a reeleição.
    if (approval >= 40) {
      candidates.push(mandate.mayor);
      usedParties.add(PARTIES.findIndex((x) => x.short === mandate.mayor.partyShort));
      usedPlatforms.add(PLATFORMS.findIndex((x) => x.theme === mandate.mayor.theme));
    }
    for (let i = 1; candidates.length < 3; i++) candidates.push(makeCandidate(state.seed, n, i, usedParties, usedPlatforms));
    election = { number: n, month: nextElection, candidates, polls: [], playerVote: null, debateSeen: false };
    notices.push(`Começou a campanha para prefeito de ${city}! Veja as propostas dos candidatos na Prefeitura (app do computador).`);
  }

  if (election) {
    const shares = poll(state, { ...p, mandate }, election, month);
    election = { ...election, polls: [...election.polls, { month, shares }] };
    if (month >= election.month) {
      const noise = rngFor(state.seed, 1200 + month, 15);
      const final = normalize(shares.map((s) => Math.max(0.01, s + (noise() - 0.5) * 0.06)));
      const win = final.indexOf(Math.max(...final));
      const winner = election.candidates[win];
      results = [
        ...results,
        {
          number: election.number,
          month,
          winner: winner.name,
          winnerParty: winner.partyShort,
          shares: election.candidates.map((c, i) => ({ name: c.name, party: c.partyShort, share: final[i] })),
        },
      ];
      const reelected = winner.id === mandate.mayor.id;
      mandate = {
        number: mandate.number + 1,
        mayor: winner,
        startMonth: month + 1,
        endMonth: month + ELECTION_EVERY,
        approval: reelected ? Math.max(50, approval) : 55,
        economy: economyFor(state.seed, mandate.number),
      };
      notices.push(
        `${reelected ? 'Reeleição' : 'Novo governo'} em ${city}: ${winner.name} (${winner.partyShort}) venceu com ${Math.round(final[win] * 100)}% dos votos. As novas políticas começam no mês ${month + 1}.`,
      );
      election = null;
    }
  }

  return {
    ...state,
    politics: {
      ...p,
      mandate,
      election,
      results,
      approvalHistory: [...p.approvalHistory, { month, approval }].slice(-24),
      notices: [...p.notices, ...notices],
    },
  };
}

export type PoliticsResult = { ok: true; state: GameState; message: string } | { ok: false; error: string };

/** O empresário também é eleitor: um voto, sem doações (empresas não podem doar a campanhas no Brasil). */
export function castVote(state: GameState, candidateId: string): PoliticsResult {
  const p = politicsOf(state);
  const e = p.election;
  if (!e) return { ok: false, error: 'Não há eleição em andamento.' };
  if (e.playerVote) return { ok: false, error: 'Você já votou nesta eleição.' };
  const c = e.candidates.find((x) => x.id === candidateId);
  if (!c) return { ok: false, error: 'Candidato inválido.' };
  return {
    ok: true,
    state: { ...state, politics: { ...p, election: { ...e, playerVote: c.id } } },
    message: `Voto registrado em ${c.name} (${c.partyShort}). Um voto é um voto: o resultado depende de toda a cidade.`,
  };
}

export function markDebateSeen(state: GameState): GameState {
  const p = politicsOf(state);
  if (!p.election || p.election.debateSeen) return state;
  return { ...state, politics: { ...p, election: { ...p.election, debateSeen: true } } };
}

/** Falas do debate, geradas a partir das propostas. */
export function debateLines(state: GameState): { speaker: Candidate; text: string }[] {
  const e = politicsOf(state).election;
  if (!e) return [];
  return e.candidates.map((c, i) => {
    const mine = c.policies.map((id) => getPolicy(id)!.title.toLowerCase());
    const rival = e.candidates[(i + 1) % e.candidates.length];
    const b = budgetFor(state, rival.policies, 1);
    const critique =
      b.execution < 0.97
        ? `${rival.name} promete demais: pelas contas, o orçamento só paga ${Math.round(b.execution * 100)}% disso.`
        : rival.policies.some((id) => (getPolicy(id)?.revenue ?? 0) > 0)
          ? `${rival.name} quer aumentar imposto, e quem paga é o comerciante.`
          : `${rival.name} corta receita ou gasto, e alguém vai ficar sem serviço público.`;
    return { speaker: c, text: `Minha prioridade: ${mine.join(', ')}. ${critique}` };
  });
}

/** Retira os avisos da prefeitura para mostrar ao jogador. */
export function takePoliticsNotices(state: GameState): { state: GameState; notices: string[] } {
  const p = state.politics;
  if (!p || !p.notices.length) return { state, notices: [] };
  return { state: { ...state, politics: { ...p, notices: [] } }, notices: p.notices };
}

/** Descrição curta dos efeitos de uma política para o segmento do jogador. */
export function describeEffects(policy: PolicyDef, segment: SegmentId, servicesSegment: boolean): string[] {
  if (policy.segments && !policy.segments.includes(segment)) return ['Não afeta o seu tipo de negócio diretamente'];
  const label: Partial<Record<ModifierKind, string>> = { demand: 'procura', fixedCost: 'aluguel e custos fixos', unitCost: 'custo de produção e frete', capacity: 'produtividade', conversion: 'conversão de clientes' };
  const out = Object.entries(policy.effects).map(([k, v]) => `${(v as number) > 0 ? '+' : '−'}${Math.round(Math.abs(v as number) * 100)}% ${label[k as ModifierKind] ?? k}`);
  if (policy.iss) out.push(servicesSegment ? `ISS ${policy.iss > 0 ? '+' : '−'}${Math.round(Math.abs(policy.iss) * 100)}%` : 'ISS não afeta você (comércio paga ICMS)');
  if (policy.delay > 1) out.push(`efeito completo em ${policy.delay} meses`);
  return out;
}
