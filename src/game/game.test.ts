import { describe, expect, it } from 'vitest';
import { balanced, draft, passive, play, reckless } from '../test/bots';
import { PAINTED_TYPES } from '../world/art/furnitureArt';
import { ACHIEVEMENTS } from './achievements';
import { analyze } from './advisor';
import { getEvent } from './events';
import { catalogFor } from './furniture';
import { suggestAll, suggestDifferentials, suggestNames, suggestProducts } from './ideas';
import { canPlace } from './layout';
import { rngFor } from './rng';
import { BRANCH_RAMP_MONTHS, LEVELS, MONTH_LIMIT, REGION_FEE, SEGMENTS, STARTING_CAPITAL, STATE_FEE, VICTORY_STATES, getRole, getSegment } from './data';
import {
  advanceMonth,
  buyFurniture,
  buyStock,
  closeBranch,
  computeLevel,
  meetsLevel,
  createGame,
  defeatReason,
  depositSavings,
  emptyTeam,
  hire,
  investRD,
  isVictory,
  openBranch,
  resolveEvent,
  saveCampaign,
  setLoyalty,
  setSupplier,
  setupCosts,
  takeLoan,
  toggleInsurance,
  upgradeInfra,
  withdrawSavings,
} from './engine';
import { branchOpenCost, branchRamp, checkCity, marketReach, presentCities, presentStates } from './expansion';
import { CITIES, STATES, getCity } from './geo';
import { createGoal, settleGoal } from './goals';
import { migrateGame } from './migrate';
import { ACHIEVEMENT_CATEGORIES } from './achievements';
import { EVENTS, isChoiceAvailable, rollEvent } from './events';
import { computeScore } from './scoring';
import { costIndex, effectiveQuality, estimateCampaign, marketPrice, plannedCosts, simulateMonth, unitCost } from './simulation';
import { TAX_RULES, fileDeclaration, fileHonestly, fiscalDebt, fiscalOf, isFiscalRegular, payTaxDebt, taxComposition, taxRate } from './taxes';
import { marketSize, monthlySalaries, simulateDay, totalDebt } from './simulation';
import { laborOf, payrollBreakdown } from './labor';
import { emptyInventory, inventoryOf, orderTotal, setAutoPurchasing, sourceUnitCost, supplyIndex, supplySources } from './inventory';
import { CAMPAIGN_MONTHS, ELECTION_EVERY, budgetFor, castVote, getPolicy, policyModifier, politicsOf } from './politics';
import type { GameState } from './types';

function newGame(): GameState {
  return createGame(draft('alimentacao'), 42);
}

describe('criação da partida', () => {
  it('começa com R$ 10.000 e desconta os investimentos iniciais', () => {
    const d = draft('alimentacao');
    const costs = setupCosts(d);
    expect(costs.total).toBe(1500 + 600 + 0 + 1500);
    const s = createGame(d, 1);
    // + R$ 500 da missão "Crie sua primeira empresa"
    expect(s.cash).toBe(STARTING_CAPITAL - costs.total + 500);
    expect(s.world.missionsDone).toEqual(['empresa']);
    expect(s.world.furniture.some((f) => f.type === 'mesa_fundador')).toBe(true);
    expect(s.month).toBe(1);
    expect(s.level).toBe(1);
    expect(s.phase).toBe('playing');
  });
});

describe('simulação', () => {
  it('é determinística: mesmas decisões, mesmo resultado', () => {
    const a = play('moda', balanced, 'normal', 99);
    const b = play('moda', balanced, 'normal', 99);
    expect(a.state.history.map((h) => h.revenue)).toEqual(b.state.history.map((h) => h.revenue));
  });

  it('marketing gera vendas; sem marketing quase não há clientes', () => {
    const base = newGame();
    const without = simulateMonth(base).report;
    const withAds = simulateMonth((saveCampaign(base, { channel: 'instagram', objective: 'sales', budget: 500 }) as { state: GameState }).state).report;
    expect(without.newCustomers).toBeLessThan(2);
    expect(withAds.newCustomers).toBeGreaterThan(20);
    expect(withAds.costs.marketing).toBe(500);
  });

  it('o objetivo da campanha muda o resultado', () => {
    const s = newGame();
    const sales = estimateCampaign(s, 'instagram', 'sales', 500);
    const followers = estimateCampaign(s, 'instagram', 'followers', 500);
    const awareness = estimateCampaign(s, 'instagram', 'awareness', 500);
    expect(sales.customers).toBeGreaterThan(followers.customers);
    expect(followers.followers).toBeGreaterThan(sales.followers);
    expect(awareness.reach).toBeGreaterThan(sales.reach);
  });

  it('preço alto reduz conversões e qualidade maior aumenta', () => {
    const s = newGame();
    const normal = estimateCampaign(s, 'instagram', 'sales', 500).customers;
    const expensive = estimateCampaign({ ...s, price: s.price * 1.6 }, 'instagram', 'sales', 500).customers;
    const better = estimateCampaign({ ...s, quality: 85 }, 'instagram', 'sales', 500).customers;
    expect(expensive).toBeLessThan(normal);
    expect(better).toBeGreaterThan(normal);
  });

  it('a capacidade limita as vendas e gera pedidos não atendidos', () => {
    let s = newGame();
    s = { ...s, activeCustomers: 3000, satisfaction: 80 };
    const r = simulateMonth(s).report;
    expect(r.unitsSold).toBeLessThanOrEqual(r.capacity);
    expect(r.unmetOrders).toBeGreaterThan(0);
  });

  it('cobra salários, aluguel e marketing previstos', () => {
    let s = newGame();
    s = (hire(s, 'atendente') as { state: GameState }).state;
    s = (saveCampaign(s, { channel: 'facebook', objective: 'leads', budget: 300 }) as { state: GameState }).state;
    const planned = plannedCosts(s);
    expect(planned.salaries).toBe(getRole('atendente').salary);
    expect(planned.marketing).toBe(300);
    const r = simulateMonth(s).report;
    expect(r.costs.salaries).toBe(getRole('atendente').salary);
    expect(r.profit).toBeCloseTo(r.revenue - r.totalCosts, 5);
  });
});

describe('ações', () => {
  it('bloqueia compras sem saldo e recursos de nível maior', () => {
    const s = { ...newGame(), cash: 100 };
    expect(investRD(s).ok).toBe(false);
    expect(upgradeInfra(s).ok).toBe(false);
    expect(hire(newGame(), 'gerente').ok).toBe(false);
    expect(saveCampaign(newGame(), { channel: 'tiktok', objective: 'sales', budget: 300 }).ok).toBe(false);
  });

  it('empréstimo entra no caixa e gera parcelas', () => {
    const s = newGame();
    const r = takeLoan(s, 3000);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state.cash).toBe(s.cash + 3000);
    expect(r.state.loans[0].monthlyPayment).toBeGreaterThan(250);
    expect(takeLoan(s, 999999).ok).toBe(false);
  });

  it('nível sobe quando os requisitos são atingidos', () => {
    const req = LEVELS[1].requirements;
    expect(computeLevel({ ...newGame(), totalRevenue: req.revenue - 1, customersTotal: req.customers })).toBe(1);
    expect(computeLevel({ ...newGame(), totalRevenue: req.revenue, customersTotal: req.customers })).toBe(2);
  });

  it('falência quando o caixa passa do limite', () => {
    expect(defeatReason({ ...newGame(), cash: -6000 })).toMatch(/Falência/);
    expect(defeatReason(newGame())).toBeNull();
  });
});

describe('eventos', () => {
  it('há pelo menos 15 eventos e todas as escolhas funcionam', () => {
    expect(EVENTS.length).toBeGreaterThanOrEqual(15);
    const rich: GameState = {
      ...newGame(),
      month: 8,
      cash: 50000,
      followers: 2000,
      level: 3,
      reputation: 70,
      totalRevenue: 30000,
      employees: { ...emptyTeam(), atendente: 1, vendedor: 1, desenvolvedor: 1 },
      homeCity: 'sao-paulo',
      branches: [
        { id: 'f1', city: 'campinas', month: 3 },
        { id: 'f2', city: 'rio-de-janeiro', month: 5 },
      ],
    };
    for (const ev of EVENTS) {
      expect(ev.choices.length).toBeGreaterThanOrEqual(2);
      for (const choice of ev.choices) {
        const s = { ...rich, pendingEvent: { eventId: ev.id, month: 8 } };
        if (!isChoiceAvailable(s, choice)) continue;
        const r = resolveEvent(s, choice.id);
        expect(r.ok).toBe(true);
        if (r.ok) {
          expect(r.state.pendingEvent).toBeNull();
          expect(r.message.length).toBeGreaterThan(10);
          expect(Number.isFinite(r.state.cash)).toBe(true);
        }
      }
    }
  });

  it('o sorteio de eventos é estável para a mesma partida e mês', () => {
    const s = { ...newGame(), month: 5, followers: 500 };
    expect(rollEvent(s)).toBe(rollEvent(s));
  });

  it('não deixa avançar com evento pendente', () => {
    const s = { ...newGame(), pendingEvent: { eventId: 'viral', month: 1 } };
    expect(() => advanceMonth(s)).toThrow();
  });
});

describe('equilíbrio do jogo', () => {
  const winMonths: number[] = [];

  it.each(SEGMENTS.map((s) => s.id))('%s: estratégia equilibrada vence; passiva e imprudente não', (segment) => {
    const good = play(segment, balanced);
    expect(good.phase).toBe('won');
    expect(good.month).toBeLessThanOrEqual(MONTH_LIMIT);
    winMonths.push(good.month);
    expect(play(segment, passive).phase).not.toBe('won');
    const bad = play(segment, reckless);
    expect(bad.phase).toBe('lost');
    expect(bad.month).toBeLessThanOrEqual(6);
  });

  it('construir o império leva tempo: em média, uma boa estratégia vence entre 16 e 30 meses', () => {
    expect(winMonths).toHaveLength(SEGMENTS.length);
    const avg = winMonths.reduce((a, b) => a + b, 0) / winMonths.length;
    expect(avg).toBeGreaterThanOrEqual(16);
    expect(avg).toBeLessThanOrEqual(30);
  });

  it('a vitória exige presença em vários estados', () => {
    const r = play('beleza', balanced);
    expect(r.phase).toBe('won');
    expect(presentStates(r.state).size).toBeGreaterThanOrEqual(VICTORY_STATES);
    expect(r.state.level).toBe(LEVELS.length);
  });

  it('a partida termina no prazo máximo', () => {
    const r = play('tecnologia', passive, 'facil');
    expect(r.month).toBeLessThanOrEqual(MONTH_LIMIT);
  });
});

describe('pontuação e conquistas', () => {
  it('gera pontuação de 0 a 1000 com 5 pilares', () => {
    const r = play('beleza', balanced);
    const score = computeScore(r.state);
    expect(score.pillars).toHaveLength(5);
    expect(score.total).toBeGreaterThan(0);
    expect(score.total).toBeLessThanOrEqual(1000);
    expect(score.rank.title.length).toBeGreaterThan(3);
  });

  it('desbloqueia as conquistas pedidas', () => {
    const ids = ACHIEVEMENTS.map((a) => a.id);
    for (const id of ['primeira_venda', 'primeiro_cliente', 'receita_5k', 'campanha_lucrativa', 'clientes_100', 'primeiro_funcionario', 'expansao']) {
      expect(ids).toContain(id);
    }
    const r = play('moda', balanced);
    expect(Object.keys(r.state.achievements)).toEqual(expect.arrayContaining(['primeira_venda', 'primeiro_cliente', 'receita_5k', 'clientes_100']));
  });
});

describe('tipos de negócio, móveis e ideias', () => {
  it.each(SEGMENTS.map((s) => s.id))('%s: escritório inicial válido, móveis com arte e compra possível', (segment) => {
    const g = createGame(draft(segment), 3);
    // cada móvel inicial respeita as regras de espaço (nada bloqueado)
    for (const item of g.world.furniture) expect(canPlace(g.world.furniture, g.infraLevel, item.type, item.x, item.y, item.id).ok).toBe(true);
    // todo item do catálogo do segmento tem desenho
    for (const def of catalogFor(segment)) expect(PAINTED_TYPES).toContain(def.type);
    // o segmento tem móveis próprios (além dos comuns a todos)
    expect(catalogFor(segment).filter((d) => d.segments !== 'all').length).toBeGreaterThanOrEqual(2);
    const bought = buyFurniture({ ...g, cash: 50_000 }, 'planta', 2, 2);
    expect(bought.ok).toBe(true);
  });

  it('o elevador só pode ser instalado quando a empresa amplia para um prédio de andares', () => {
    const g = { ...createGame(draft('beleza'), 3), cash: 50_000 };
    const before = buyFurniture(g, 'elevador', 0, 3);
    expect(before.ok).toBe(false);
    if (!before.ok) expect(before.error).toMatch(/Amplie o espaço/);
    const after = buyFurniture({ ...g, infraLevel: 2 }, 'elevador', 0, 3);
    expect(after.ok).toBe(true);
    if (after.ok) expect(after.state.world.furniture.some((f) => f.type === 'elevador')).toBe(true);
  });

  it.each(SEGMENTS.map((s) => s.id))('%s: o assistente sugere nome, produto, slogan, descrição e diferencial', (segment) => {
    const rnd = rngFor(7, 1, 1);
    expect(suggestNames(segment, 'Ana', 'feminino', 4, rnd).length).toBeGreaterThanOrEqual(3);
    expect(suggestProducts(segment, 4, rnd)).toHaveLength(4);
    expect(suggestDifferentials(segment, 4, rnd)).toHaveLength(4);
    const all = suggestAll(segment, { name: '', product: '', slogan: '', description: '', differential: '' }, 'Ana', 'feminino', rnd);
    for (const v of Object.values(all)) expect(v.trim().length).toBeGreaterThan(2);
    expect(all.description.length).toBeLessThanOrEqual(200);
    expect(all.name.length).toBeLessThanOrEqual(32);
    // o que já foi escrito é mantido
    expect(suggestAll(segment, { ...all, name: 'Minha Marca' }, 'Ana').name).toBe('Minha Marca');
  });

  it('nome com o dono usa o artigo certo', () => {
    const names = Array.from({ length: 30 }, (_, i) => suggestNames('lanchonete', 'Pedro', 'masculino', 6, rngFor(i, 1, 1))).flat();
    expect(names.some((n) => n.endsWith('do Pedro'))).toBe(true);
    expect(names.some((n) => n.endsWith('da Pedro'))).toBe(false);
  });
});

describe('consultor da empresa', () => {
  it('empresa nova: aponta a falta de divulgação primeiro e sugere uma campanha que dá lucro', () => {
    const g = createGame(draft('lanchonete'), 5);
    const a = analyze(g);
    expect(a.recommendations[0].tone).toBe('urgente');
    expect(a.recommendations.map((r) => r.id)).toContain('sem-divulgacao');
    const camp = a.recommendations.find((r) => r.id.startsWith('camp-'));
    expect(camp?.gain).toBeGreaterThan(0);
    // aplicar a sugestão funciona de verdade
    expect(camp?.action?.kind).toBe('apply');
    if (camp?.action?.kind === 'apply') {
      const r = camp.action.run(g);
      expect(r.ok).toBe(true);
      if (r.ok) expect(r.state.campaigns).toHaveLength(1);
    }
  });

  it('caixa a caminho do vermelho vira alerta urgente', () => {
    const g = createGame(draft('tecnologia'), 5);
    const broke = { ...g, cash: 300, employees: { ...g.employees, atendente: 3 } };
    const a = analyze(broke);
    expect(a.health).toBe('critica');
    expect(a.recommendations[0].id).toBe('risco-caixa');
  });

  it('as recomendações de oportunidade realmente melhoram o caixa projetado', () => {
    let g = createGame(draft('moda'), 9);
    for (let i = 0; i < 3; i++) {
      g = advanceMonth(balanced(g)).state;
      if (g.pendingEvent) {
        const ev = getEvent(g.pendingEvent.eventId)!;
        for (const c of ev.choices) {
          const r = resolveEvent(g, c.id);
          if (r.ok) {
            g = r.state;
            break;
          }
        }
      }
    }
    const a = analyze(g);
    for (const r of a.recommendations.filter((x) => x.tone === 'oportunidade')) expect(r.gain ?? 0).toBeGreaterThan(0);
  });
});

describe('expansão pelo Brasil', () => {
  /** Empresa no nível pedido, já atuando na cidade toda e com caixa de sobra. */
  function grown(level: number, extra: Partial<GameState> = {}): GameState {
    return { ...newGame(), level, scopeLevel: 1, cash: 200_000, month: 10, ...extra };
  }

  it('o mapa tem os 27 estados, as 5 regiões e cidades em todos os estados', () => {
    expect(STATES).toHaveLength(27);
    expect(new Set(STATES.map((s) => s.region)).size).toBe(5);
    for (const st of STATES) expect(CITIES.some((c) => c.uf === st.uf)).toBe(true);
    // não há dois estados no mesmo quadrado do mapa
    expect(new Set(STATES.map((s) => `${s.col},${s.row}`)).size).toBe(27);
  });

  it('filiais liberam por nível: estado e região no nível 4, resto do Brasil no 5', () => {
    expect(openBranch(grown(3), 'campinas').ok).toBe(false);
    expect(checkCity(grown(4), 'campinas').reason).toBeNull();
    expect(checkCity(grown(4), 'rio-de-janeiro').reason).toBeNull(); // Sudeste, mesma região
    expect(checkCity(grown(4), 'recife').reason).toMatch(/nível 5/);
    expect(checkCity(grown(5), 'recife').reason).toBeNull();
    // antes, é preciso conquistar a cidade toda
    expect(checkCity(grown(4, { scopeLevel: 0 }), 'campinas').reason).toMatch(/cidade/i);
  });

  it('estado novo cobra inscrição estadual e região nova cobra centro de distribuição', () => {
    const s = grown(5);
    expect(branchOpenCost(s, 'campinas').stateFee).toBe(0);
    expect(branchOpenCost(s, 'rio-de-janeiro').stateFee).toBe(STATE_FEE);
    expect(branchOpenCost(s, 'rio-de-janeiro').regionFee).toBe(0);
    const recife = branchOpenCost(s, 'recife');
    expect(recife.stateFee).toBe(STATE_FEE);
    expect(recife.regionFee).toBe(REGION_FEE);
    const r = openBranch(s, 'recife');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state.cash).toBe(s.cash - recife.total);
    expect(presentStates(r.state).has('PE')).toBe(true);
    // a segunda filial no mesmo estado não paga a taxa de novo
    expect(branchOpenCost(r.state, 'caruaru').stateFee).toBe(0);
    expect(openBranch(r.state, 'recife').ok).toBe(false);
  });

  it('a filial cresce aos poucos e aumenta o mercado, os custos e a capacidade', () => {
    const s = grown(5);
    const r = openBranch(s, 'belo-horizonte');
    if (!r.ok) throw new Error(r.error);
    const b = r.state.branches[0];
    expect(branchRamp(r.state, b)).toBeCloseTo(1 / BRANCH_RAMP_MONTHS);
    const later = { ...r.state, month: r.state.month + BRANCH_RAMP_MONTHS };
    expect(branchRamp(later, b)).toBe(1);
    expect(marketReach(later)).toBeGreaterThan(marketReach(r.state));
    expect(marketReach(r.state)).toBeGreaterThan(marketReach(s));
    expect(plannedCosts(r.state).rent).toBeGreaterThan(plannedCosts(s).rent);
  });

  it('fechar a filial devolve parte do investimento e corta o custo mensal', () => {
    const opened = openBranch(grown(5), 'curitiba');
    if (!opened.ok) throw new Error(opened.error);
    const r = closeBranch(opened.state, opened.state.branches[0].id);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state.branches).toHaveLength(0);
    expect(r.state.cash).toBeGreaterThan(opened.state.cash);
    expect(plannedCosts(r.state).rent).toBeLessThan(plannedCosts(opened.state).rent);
  });

  it('vencer exige nível 6 e 3 estados ao mesmo tempo', () => {
    const top = LEVELS[LEVELS.length - 1].requirements;
    const base = grown(6, { totalRevenue: top.revenue, customersTotal: top.customers, reputation: 90, profitStreak: 6 });
    expect(isVictory(base)).toBe(false);
    const branches = [
      { id: 'a', city: 'rio-de-janeiro', month: 1 },
      { id: 'b', city: 'belo-horizonte', month: 1 },
    ];
    expect(isVictory({ ...base, branches })).toBe(true);
    expect(presentCities({ ...base, branches }).size).toBe(3);
  });
});

describe('desafio do mês', () => {
  it('é criado a partir do 2º mês e paga a recompensa quando é cumprido', () => {
    let s = advanceMonth(newGame()).state;
    if (s.pendingEvent) s = { ...s, pendingEvent: null };
    const goal = createGoal(s);
    expect(goal).not.toBeNull();
    if (!goal) return;
    expect(goal.month).toBe(s.month);
    expect(goal.reward).toBeGreaterThanOrEqual(500);
    const last = s.history[s.history.length - 1];
    const report = { ...last, month: s.month, newCustomers: 1e6, revenue: 1e9, profit: 1e9, satisfaction: 100, followersGained: 1e6, goal: null };
    const done = settleGoal({ ...s, goal }, report);
    expect(done.result?.achieved).toBe(true);
    expect(done.state.cash).toBe(s.cash + goal.reward);
    expect(done.state.goalsDone).toBe(s.goalsDone + 1);
    const failed = settleGoal({ ...s, goal }, { ...report, newCustomers: 0, revenue: 0, profit: -1, satisfaction: 0, followersGained: 0 });
    expect(failed.result?.achieved).toBe(false);
    expect(failed.state.cash).toBe(s.cash);
  });

  it('o fechamento do mês confere o desafio e já cria o próximo', () => {
    let s = newGame();
    s = advanceMonth(s).state;
    expect(s.goal?.month).toBe(s.month);
    s = { ...s, pendingEvent: null };
    const r = advanceMonth(s);
    expect(r.report.goal?.month).toBe(s.month);
    expect(r.state.goal?.month).toBe(r.state.month);
  });
});

describe('finanças, fornecedores e fidelidade', () => {
  it('a aplicação rende todo mês e cobre o caixa negativo sozinha', () => {
    const s = { ...newGame(), cash: 20_000 };
    const dep = depositSavings(s, 10_000);
    if (!dep.ok) throw new Error(dep.error);
    expect(dep.state.savings).toBe(10_000);
    const month = simulateMonth(dep.state).report;
    expect(month.savingsIncome).toBeGreaterThan(0);
    // caixa negativo usa a aplicação antes do cheque especial
    const broke = simulateMonth({ ...dep.state, cash: -2000 }).state;
    expect(broke.savings).toBeLessThan(10_000);
    expect(broke.cash).toBeGreaterThanOrEqual(-1);
    const back = withdrawSavings(dep.state, 4000);
    expect(back.ok && back.state.cash).toBe(dep.state.cash + 4000);
  });

  it('o seguro só libera no nível 2 e devolve parte do prejuízo de eventos ruins', () => {
    expect(toggleInsurance(newGame()).ok).toBe(false);
    const ins = toggleInsurance({ ...newGame(), level: 2 });
    if (!ins.ok) throw new Error(ins.error);
    expect(plannedCosts(ins.state).services).toBeGreaterThan(0);
    const s = { ...ins.state, cash: 10_000, month: 5, pendingEvent: { eventId: 'fiscalizacao', month: 5 } };
    const without = resolveEvent({ ...s, insurance: false }, 'arriscar');
    const covered = resolveEvent(s, 'arriscar');
    if (!without.ok || !covered.ok) throw new Error('evento');
    expect(covered.state.cash).toBeGreaterThan(without.state.cash);
    expect(covered.message).toMatch(/seguro/i);
  });

  it('fornecedor premium melhora a qualidade e encarece a produção', () => {
    const s = { ...newGame(), cash: 5000 };
    const r = setSupplier(s, 'premium');
    if (!r.ok) throw new Error(r.error);
    expect(effectiveQuality(r.state)).toBeGreaterThan(effectiveQuality(s));
    expect(unitCost(r.state)).toBeGreaterThan(unitCost(s));
    expect(setSupplier(r.state, 'premium').ok).toBe(false);
  });

  it('o programa de fidelidade aumenta a recompra', () => {
    const s = { ...newGame(), level: 4, activeCustomers: 400, satisfaction: 75 };
    expect(setLoyalty(newGame(), 1).ok).toBe(false);
    const vip = setLoyalty(s, 2);
    if (!vip.ok) throw new Error(vip.error);
    expect(simulateMonth(vip.state, { noNoise: true }).report.returningOrders).toBeGreaterThan(simulateMonth(s, { noNoise: true }).report.returningOrders);
  });

  it('a inflação sobe os custos e também o preço médio do mercado', () => {
    const s = newGame();
    const later = { ...s, month: 25 };
    expect(costIndex(later)).toBeGreaterThan(1.05);
    expect(unitCost(later)).toBeGreaterThan(unitCost(s));
    expect(marketPrice(later)).toBeCloseTo(getSegment(s.company.segment).refPrice * costIndex(later));
  });
});

describe('saves antigos e conquistas', () => {
  it('partidas antigas continuam abrindo: unidades viram filiais na cidade da sede', () => {
    const current = newGame();
    const { homeCity: _h, branches: _b, supplier: _s, loyalty: _l, insurance: _i, savings: _v, goal: _g, goalsDone: _d, ...old } = current;
    const legacy = { ...old, units: 3, scopeLevel: 3, employees: { atendente: 2, vendedor: 1, marketing: 0, desenvolvedor: 0, gerente: 0 } } as unknown as GameState;
    const m = migrateGame(legacy);
    expect(m.homeCity).toBe('sao-paulo');
    expect(m.branches).toHaveLength(2);
    expect(m.branches.every((b) => b.city === 'sao-paulo')).toBe(true);
    expect(m.scopeLevel).toBe(1);
    expect(m.employees.financeiro).toBe(0);
    expect(m.supplier).toBe('padrao');
    expect('units' in m).toBe(false);
    // e o jogo segue normalmente
    expect(() => advanceMonth(m)).not.toThrow();
    expect(getCity(m.homeCity)).toBeDefined();
  });

  it('há mais de 50 conquistas, todas com categoria e id único', () => {
    expect(ACHIEVEMENTS.length).toBeGreaterThanOrEqual(50);
    expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(ACHIEVEMENTS.length);
    const cats = new Set(ACHIEVEMENT_CATEGORIES.map((c) => c.id));
    for (const a of ACHIEVEMENTS) expect(cats.has(a.category)).toBe(true);
  });
});

describe('impostos e declaração fiscal', () => {
  /** Partida com vendas: campanha ativa e um mês fechado. */
  function withSales(seed = 42): GameState {
    const r = saveCampaign({ ...createGame(draft('alimentacao'), seed), cash: 30_000 }, { channel: 'instagram', objective: 'sales', budget: 1500 });
    if (!r.ok) throw new Error(r.error);
    return advanceMonth(r.state).state;
  }

  it('o imposto fica no caixa durante o mês e a declaração abre no fechamento', () => {
    const s = withSales();
    const open = fiscalOf(s).open!;
    expect(open.month).toBe(1);
    expect(open.dueMonth).toBe(2);
    expect(open.revenue).toBeCloseTo(s.history[0].revenue, 0);
    expect(open.tax).toBeCloseTo(s.history[0].costs.taxes, 0);
    expect(fiscalOf(s).notices.some((n) => n.startsWith('Período de declaração fiscal aberto'))).toBe(true);
  });

  it('declarar certo paga a guia e deixa a empresa regular, sem fiscalização', () => {
    const s = withSales();
    const open = fiscalOf(s).open!;
    const r = fileDeclaration(s, open.revenue);
    if (!r.ok) throw new Error(r.error);
    expect(r.state.cash).toBeCloseTo(s.cash - open.tax, 2);
    expect(fiscalOf(r.state).open).toBeNull();
    expect(fiscalOf(r.state).audits).toHaveLength(0);
    expect(isFiscalRegular(r.state)).toBe(true);
  });

  it('não entregar no prazo vira pendência com multa, conta como dívida e bloqueia empréstimo e fase', () => {
    let s = withSales();
    const tax = fiscalOf(s).open!.tax;
    s = advanceMonth(handleAnyEvent(s)).state;
    const debt = fiscalDebt(s);
    expect(debt).toBeCloseTo(tax * (1 + TAX_RULES.lateFine), 0);
    expect(isFiscalRegular(s)).toBe(false);
    expect(takeLoan(s, 3000).ok).toBe(false);
    expect(totalDebt(s)).toBeGreaterThanOrEqual(debt);
    expect(meetsLevel({ ...s, totalRevenue: 1e9, customersTotal: 1e9 }, 2)).toBe(false);
    const paid = payTaxDebt({ ...s, cash: s.cash + 50_000 });
    expect(paid.ok && isFiscalRegular(paid.state)).toBe(true);
  });

  it('sonegar é arriscado: a fiscalização cobra o que faltou com multa de 75%', () => {
    let caught = 0;
    for (let seed = 1; seed <= 20; seed++) {
      let s = withSales(seed);
      const open = fiscalOf(s).open!;
      const r = fileDeclaration(s, open.revenue * 0.5);
      if (!r.ok) throw new Error(r.error);
      s = r.state;
      for (let i = 0; i < 3; i++) s = fileHonestly(advanceMonth(handleAnyEvent(s)).state);
      const fine = fiscalOf(s).debts.find((d) => d.label.startsWith('Fiscalização'));
      if (fine) {
        caught++;
        expect(fine.amount).toBeGreaterThanOrEqual(open.tax * 0.5 * (1 + TAX_RULES.auditFine) - 1);
      }
    }
    expect(caught).toBeGreaterThan(10);
  });

  it('a alíquota sobe com a receita dos últimos 12 meses e a guia é repartida entre as esferas', () => {
    const s = newGame();
    expect(taxRate(s)).toBe(TAX_RULES.brackets[0].rate);
    const big = { ...s, history: [{ ...withSales().history[0], revenue: 200_000 }] };
    expect(taxRate(big)).toBeGreaterThan(taxRate(s));
    const sum = (seg: GameState['company']['segment']) => taxComposition(seg).reduce((a, p) => a + p.share, 0);
    expect(sum('comercio')).toBeCloseTo(1, 3);
    expect(sum('servicos')).toBeCloseTo(1, 3);
    expect(taxComposition('comercio').some((p) => p.id === 'ICMS' && p.sphere === 'estadual')).toBe(true);
    expect(taxComposition('servicos').some((p) => p.id === 'ISS' && p.sphere === 'municipal')).toBe(true);
  });

  it('partidas antigas ganham o sistema fiscal vazio', () => {
    const { fiscal: _f, ...old } = newGame();
    expect(fiscalOf(migrateGame(old as GameState)).debts).toEqual([]);
  });
});

function handleAnyEvent(s: GameState): GameState {
  if (!s.pendingEvent) return s;
  const ev = getEvent(s.pendingEvent.eventId)!;
  const choice = ev.choices.find((c) => isChoiceAvailable(s, c)) ?? ev.choices[0];
  const r = resolveEvent(s, choice.id);
  return r.ok ? r.state : { ...s, pendingEvent: null };
}

describe('prefeitura e eleições', () => {
  function runMonths(s: GameState, n: number): GameState {
    for (let i = 0; i < n; i++) s = fileHonestly(advanceMonth(handleAnyEvent(s)).state);
    return s;
  }

  it('toda partida começa com um governo fictício com 3 políticas', () => {
    const p = politicsOf(newGame());
    expect(p.mandate.mayor.policies).toHaveLength(3);
    expect(p.mandate.endMonth).toBe(ELECTION_EVERY);
    for (const id of p.mandate.mayor.policies) expect(getPolicy(id)).toBeDefined();
  });

  it('a campanha começa 3 meses antes, tem pesquisas e a eleição troca o governo no mês 13', () => {
    let s = runMonths({ ...newGame(), cash: 50_000 }, ELECTION_EVERY - CAMPAIGN_MONTHS);
    const e = politicsOf(s).election!;
    expect(e.candidates).toHaveLength(3);
    expect(new Set(e.candidates.map((c) => c.partyShort)).size).toBe(3);
    expect(e.polls).toHaveLength(1);
    const voted = castVote(s, e.candidates[0].id);
    if (!voted.ok) throw new Error(voted.error);
    expect(castVote(voted.state, e.candidates[1].id).ok).toBe(false);
    s = runMonths(voted.state, CAMPAIGN_MONTHS);
    const p = politicsOf(s);
    expect(p.election).toBeNull();
    expect(p.results).toHaveLength(1);
    expect(p.mandate.number).toBe(2);
    expect(p.mandate.startMonth).toBe(ELECTION_EVERY + 1);
    expect(p.results[0].shares.reduce((a, x) => a + x.share, 0)).toBeCloseTo(1, 5);
  });

  it('a eleição é a mesma para a mesma partida (determinística)', () => {
    const a = politicsOf(runMonths({ ...newGame(), cash: 50_000 }, ELECTION_EVERY));
    const b = politicsOf(runMonths({ ...newGame(), cash: 50_000 }, ELECTION_EVERY));
    expect(a.results).toEqual(b.results);
  });

  it('as políticas mudam a economia de verdade: obras aumentam a procura', () => {
    const s = newGame();
    const p = politicsOf(s);
    const withPolicies = (policies: string[]): GameState => ({ ...s, month: 10, politics: { ...p, mandate: { ...p.mandate, mayor: { ...p.mandate.mayor, policies }, startMonth: 1, economy: 1 } } });
    expect(policyModifier(withPolicies(['obras']), 'demand')).toBeCloseTo(0.06, 3);
    expect(marketSize(withPolicies(['obras']))).toBeGreaterThan(marketSize(withPolicies(['austeridade'])));
    expect(policyModifier(withPolicies(['reduz_iptu']), 'fixedCost')).toBeCloseTo(-0.04, 3);
  });

  it('o ISS é municipal: reduzir o ISS barateia serviços, mas não muda o imposto do comércio', () => {
    const make = (segment: GameState['company']['segment'], policies: string[]): GameState => {
      const s = createGame(draft(segment), 42);
      const p = politicsOf(s);
      return { ...s, politics: { ...p, mandate: { ...p.mandate, mayor: { ...p.mandate.mayor, policies } } } };
    };
    expect(taxRate(make('servicos', ['reduz_iss']))).toBeLessThan(taxRate(make('servicos', ['obras'])));
    expect(taxRate(make('comercio', ['reduz_iss']))).toBe(taxRate(make('comercio', ['obras'])));
  });

  it('promessa sem orçamento rende menos: obras com corte de impostos executam só uma parte', () => {
    const s = newGame();
    const funded = budgetFor(s, ['obras', 'infraestrutura', 'aumenta_iss'], 1);
    const unfunded = budgetFor(s, ['obras', 'infraestrutura', 'reduz_iss'], 0.95);
    expect(funded.execution).toBe(1);
    expect(unfunded.execution).toBeLessThan(1);
    const p = politicsOf(s);
    const at = (policies: string[], economy: number): GameState => ({ ...s, month: 10, politics: { ...p, mandate: { ...p.mandate, mayor: { ...p.mandate.mayor, policies }, startMonth: 1, economy } } });
    expect(policyModifier(at(['obras', 'infraestrutura', 'reduz_iss'], 0.95), 'demand')).toBeLessThan(policyModifier(at(['obras', 'infraestrutura', 'aumenta_iss'], 1), 'demand'));
  });

  it('atrasar impostos por muito tempo vira dívida ativa e a Justiça bloqueia o caixa', () => {
    let s = runMonths({ ...newGame(), cash: 30_000 }, 0);
    const r = saveCampaign(s, { channel: 'instagram', objective: 'sales', budget: 1500 });
    if (!r.ok) throw new Error(r.error);
    s = r.state;
    for (let i = 0; i < 4; i++) s = advanceMonth(handleAnyEvent(s)).state;
    expect(fiscalOf(s).debts.every((d) => s.month - 1 - d.month < TAX_RULES.seizureMonths)).toBe(true);
    expect(s.decisions.length).toBeGreaterThan(0);
  });
});

describe('estoque, fornecedores e Canaã dos Carajás', () => {
  const inCanaa = (segment: GameState['company']['segment'] = 'comercio') => ({ ...createGame(draft(segment, 'normal', { homeCity: 'canaa-dos-carajas' }), 42), cash: 30_000 });
  const withSales = (s: GameState) => {
    const r = saveCampaign(s, { channel: 'instagram', objective: 'sales', budget: 1500 });
    if (!r.ok) throw new Error(r.error);
    return r.state;
  };

  it('Canaã dos Carajás, Parauapebas e Marabá estão no mapa do Pará', () => {
    for (const id of ['canaa-dos-carajas', 'parauapebas', 'maraba']) expect(getCity(id)?.uf).toBe('PA');
    expect(getCity('canaa-dos-carajas')!.pop).toBeCloseTo(0.077, 3);
  });

  it('de Canaã, os fornecedores ficam na cidade, em Belém e em São Paulo; longe é mais barato, mas tem frete e demora', () => {
    const s = inCanaa();
    const [local, estadual, nacional] = supplySources(s);
    expect(local.city.id).toBe('canaa-dos-carajas');
    expect(estadual.city.id).toBe('belem');
    expect(nacional.city.id).toBe('sao-paulo');
    expect(sourceUnitCost(10, nacional)).toBeLessThan(sourceUnitCost(10, local));
    expect(nacional.leadDays).toBeGreaterThan(estadual.leadDays);
    expect(orderTotal(10, nacional, 5)).toBeGreaterThan(orderTotal(10, local, 5));
  });

  it('a reposição automática é o padrão e não deixa faltar produto', () => {
    const s = withSales(inCanaa());
    expect(inventoryOf(s).auto).toBe(true);
    const r = simulateMonth(s).state;
    expect(inventoryOf(r).lostThisMonth).toBe(0);
  });

  it('nas compras planejadas, sem estoque não há venda', () => {
    const s = withSales(inCanaa());
    const manual = setAutoPurchasing(s, false);
    if (!manual.ok) throw new Error(manual.error);
    const auto = simulateMonth(s, { noNoise: true }).report;
    const empty = simulateMonth(manual.state, { noNoise: true });
    expect(empty.report.unitsSold).toBe(0);
    expect(auto.unitsSold).toBeGreaterThan(0);
    expect(empty.report.unmetOrders).toBeGreaterThan(0);
  });

  it('o pedido é pago na hora, chega no prazo e o estoque usado não sai do caixa de novo', () => {
    const s = withSales(inCanaa());
    const manual = setAutoPurchasing(s, false);
    if (!manual.ok) throw new Error(manual.error);
    const bought = buyStock(manual.state, 'local', 200);
    if (!bought.ok) throw new Error(bought.error);
    expect(bought.state.cash).toBeLessThan(manual.state.cash);
    expect(inventoryOf(bought.state).orders).toHaveLength(1);
    // dia seguinte: a entrega chega
    const next = { ...bought.state, world: { ...bought.state.world, day: bought.state.world.day + 1 } };
    const day = simulateDay(next, { noNoise: true });
    const inv = inventoryOf(day.state);
    expect(inv.orders).toHaveLength(0);
    expect(inv.units).toBeLessThan(200);
    expect(day.day.unitsSold).toBeGreaterThan(0);
    // o caixa só perde despesas do dia (o custo da mercadoria já tinha sido pago)
    const cashDelta = day.state.cash - next.cash;
    expect(cashDelta).toBeCloseTo(day.day.revenue - (day.day.totalCosts - day.day.costs.variable) + day.day.costs.taxes, 0);
  });

  it('o depósito tem limite e o preço de compra oscila com o mercado', () => {
    const s = inCanaa();
    expect(buyStock(s, 'local', 1_000_000).ok).toBe(false);
    const idx = Array.from({ length: 12 }, (_, i) => supplyIndex(s, i + 1));
    expect(Math.max(...idx) - Math.min(...idx)).toBeGreaterThan(0.04);
    expect(Math.max(...idx)).toBeLessThan(1.07);
  });

  it('perecíveis estragam parados no estoque', () => {
    const s = { ...inCanaa('lanchonete'), inventory: { ...emptyInventory(), auto: false, units: 100, avgCost: 5 } };
    const r = simulateDay(s, { noNoise: true });
    expect(inventoryOf(r.state).units).toBeLessThan(100);
    expect(r.day.costs.variable).toBeGreaterThan(0);
  });
});

describe('eventos econômicos da cidade e encargos trabalhistas', () => {
  it('os eventos novos existem e as escolhas mudam números de verdade', () => {
    const base: GameState = { ...newGame(), month: 6, cash: 20_000, pendingEvent: null };
    for (const id of ['combustivel', 'desabastecimento', 'grande_investimento', 'novos_moradores', 'obra_rua', 'taxa_municipal', 'feira_regional']) {
      const ev = getEvent(id)!;
      expect(ev).toBeDefined();
      expect(ev.eligible(base)).toBe(true);
      for (const c of ev.choices) {
        const r = resolveEvent({ ...base, pendingEvent: { eventId: id, month: 6 } }, c.id);
        expect(r.ok).toBe(true);
        if (!r.ok) continue;
        const changed = r.state.cash !== base.cash || r.state.modifiers.length > base.modifiers.length || r.state.price !== base.price || r.state.reputation !== base.reputation;
        expect(changed).toBe(true);
      }
    }
  });

  it('estoque protege contra a falta de produto no mercado', () => {
    const base: GameState = { ...newGame(), month: 6, pendingEvent: { eventId: 'desabastecimento', month: 6 } };
    const noStock = resolveEvent(base, 'racionar');
    const stocked = resolveEvent({ ...base, inventory: { ...emptyInventory(), auto: false, units: 200, avgCost: 5 } }, 'racionar');
    if (!noStock.ok || !stocked.ok) throw new Error('falhou');
    expect(modifierTotalOf(stocked.state, 'capacity')).toBeGreaterThan(modifierTotalOf(noStock.state, 'capacity'));
  });

  it('a política da prefeitura deixa eventos ligados a ela mais prováveis', () => {
    const s = newGame();
    const p = politicsOf(s);
    const withPolicies = (policies: string[]): GameState => ({ ...s, politics: { ...p, mandate: { ...p.mandate, mayor: { ...p.mandate.mayor, policies } } } });
    expect(getEvent('obra_rua')!.weight(withPolicies(['obras']))).toBeGreaterThan(getEvent('obra_rua')!.weight(withPolicies(['reduz_iss'])));
  });

  it('o custo do funcionário se divide em salário, FGTS, férias e 13º', () => {
    const pay = payrollBreakdown(2000);
    expect(pay.base + pay.fgts + pay.thirteenth + pay.vacation).toBeCloseTo(2000, 6);
    expect(pay.fgts).toBeCloseTo(pay.base * 0.08, 6);
    expect(pay.base).toBeLessThan(2000 / 1.25);
  });

  it('o 13º fica guardado no caixa e sai de uma vez no mês 12', () => {
    let s: GameState = { ...newGame(), cash: 60_000, employees: { ...emptyTeam(), atendente: 2 } };
    for (let i = 0; i < 11; i++) s = fileHonestly(advanceMonth(handleAnyEvent(s)).state);
    const saved = laborOf(s).provision13;
    expect(saved).toBeGreaterThan(0);
    expect(saved).toBeCloseTo(payrollBreakdown(monthlySalaries(s)).thirteenth * 11, -1);
    const after = advanceMonth(handleAnyEvent(s)).state;
    expect(laborOf(after).provision13).toBe(0);
    expect(laborOf(after).paid13).toBeGreaterThan(saved);
    expect(laborOf(after).notices.some((n) => n.includes('13º'))).toBe(true);
  });
});

function modifierTotalOf(s: GameState, kind: 'capacity'): number {
  return s.modifiers.filter((m) => m.kind === kind).reduce((a, m) => a + m.value, 0);
}
