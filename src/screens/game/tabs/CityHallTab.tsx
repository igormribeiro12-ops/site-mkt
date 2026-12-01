import { useMemo, useState } from 'react';
import { CalendarDays, Landmark, Megaphone, MessagesSquare, ScrollText, ThumbsUp, Vote, Wallet } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { Badge, Meter, Panel, PanelHeader, Stat, TipCard } from '../../../components/ui/Panel';
import { money, pct } from '../../../game/format';
import {
  CAMPAIGN_MONTHS,
  type Candidate,
  budgetFor,
  castVote,
  cityName,
  currentBudget,
  debateLines,
  describeEffects,
  getPolicy,
  markDebateSeen,
  policyRamp,
  politicsOf,
} from '../../../game/politics';
import { projectMonth } from '../../../game/simulation';
import { taxKind } from '../../../game/taxes';
import type { GameState } from '../../../game/types';
import { cn } from '../../../lib/cn';
import { useActiveGame } from '../../../state/GameContext';

/** Lucro mensal projetado da empresa se este candidato governar com as políticas já implantadas. */
function profitWith(state: GameState, c: Candidate): number {
  const p = politicsOf(state);
  const hypothetical: GameState = { ...state, pendingEvent: null, politics: { ...p, election: null, mandate: { ...p.mandate, mayor: c, startMonth: state.month - 12 } } };
  return projectMonth(hypothetical).profit;
}

export function CityHallTab() {
  const { game, act, update } = useActiveGame();
  const p = politicsOf(game);
  const m = p.mandate;
  const e = p.election;
  const city = cityName(game);
  const budget = currentBudget(game);
  const services = taxKind(game.company.segment) === 'servicos';
  const [debate, setDebate] = useState(false);

  const impacts = useMemo(() => {
    if (!e) return null;
    const now = projectMonth({ ...game, pendingEvent: null }).profit;
    return Object.fromEntries(e.candidates.map((c) => [c.id, profitWith(game, c) - now]));
  }, [game, e]);

  const lastPoll = e?.polls[e.polls.length - 1]?.shares;
  const nextElection = m.endMonth;

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.25em] text-violet-300">Prefeitura</p>
        <h1 className="font-display text-2xl font-bold text-white sm:text-3xl">Prefeitura de {city}</h1>
        <p className="mt-1 text-xs text-slate-500">
          Governo, candidatos e partidos são fictícios. No jogo o mandato dura 12 meses (o real dura 4 anos). Os efeitos são calculados por regras fixas: dependem das políticas, do orçamento e da
          arrecadação, não de quem governa.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat icon={Landmark} label="Prefeito(a)" value={m.mayor.name} hint={`${m.mayor.partyShort} · mandato ${m.number} (mês ${m.startMonth}–${m.endMonth})`} />
        <Stat icon={ThumbsUp} label="Aprovação" value={`${Math.round(m.approval)}%`} tone={m.approval >= 55 ? 'good' : m.approval < 40 ? 'bad' : 'default'} />
        <Stat icon={Wallet} label="Orçamento mensal" value={`R$ ${budget.revenue.toFixed(1).replace('.', ',')} mi`} hint={`Despesas: R$ ${budget.spending.toFixed(1).replace('.', ',')} mi (valores fictícios)`} />
        <Stat icon={ScrollText} label="Promessas executadas" value={pct(budget.execution, 0)} tone={budget.execution < 0.9 ? 'warn' : 'good'} hint={budget.execution < 1 ? 'Falta dinheiro: as obras andam devagar' : 'O orçamento paga tudo'} />
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <Panel>
          <PanelHeader icon={ScrollText} title={`Políticas do governo ${m.mayor.partyShort}`} subtitle={`Linha de governo: ${m.mayor.theme}. Veja o que muda para a ${game.company.name}.`} accent="emerald" />
          <ul className="space-y-2.5">
            {m.mayor.policies.map((id) => {
              const pol = getPolicy(id)!;
              const ramp = policyRamp(pol, game.month - m.startMonth);
              return (
                <li key={id} className="rounded-xl bg-white/[0.03] p-3 ring-1 ring-white/10">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-semibold text-white">{pol.title}</p>
                    <span className="shrink-0 text-xs text-slate-400">{ramp >= 1 ? 'em vigor' : `implantando ${Math.round(ramp * 100)}%`}</span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-400">{pol.description}</p>
                  <p className="mt-1 text-xs font-semibold text-emerald-300">{describeEffects(pol, game.company.segment, services).join(' · ')}</p>
                </li>
              );
            })}
          </ul>
        </Panel>

        <Panel>
          <PanelHeader icon={CalendarDays} title="Calendário eleitoral" subtitle="Eleição para prefeito a cada 12 meses de jogo." accent="blue" />
          <ul className="space-y-1.5 text-sm text-slate-300">
            <li className="flex justify-between">
              <span>Campanha</span>
              <b className="text-white">{e ? 'em andamento' : `a partir do mês ${nextElection - CAMPAIGN_MONTHS + 1}`}</b>
            </li>
            <li className="flex justify-between">
              <span>Votação e apuração</span>
              <b className="text-white">fim do mês {nextElection}</b>
            </li>
            <li className="flex justify-between">
              <span>Posse do novo governo</span>
              <b className="text-white">mês {nextElection + 1}</b>
            </li>
          </ul>
          <p className="mb-1 mt-4 text-xs font-semibold text-slate-400">Aprovação do governo</p>
          <div className="flex h-16 items-end gap-1" aria-label="Histórico de aprovação">
            {p.approvalHistory.slice(-12).map((a) => (
              <div key={a.month} className="flex-1 rounded-t bg-violet-400/60" style={{ height: `${a.approval}%` }} title={`Mês ${a.month}: ${Math.round(a.approval)}%`} />
            ))}
            {p.approvalHistory.length === 0 && <p className="text-xs text-slate-500">Aparece depois do primeiro mês.</p>}
          </div>
        </Panel>
      </div>

      {e && (
        <Panel className="ring-1 ring-amber-300/40">
          <PanelHeader
            icon={Vote}
            title={`Eleição ${e.number}: apuração no fim do mês ${e.month}`}
            subtitle="Compare as propostas pelo efeito no seu negócio e pelo orçamento que elas exigem. Empresas não podem doar para campanhas: você participa como eleitor."
            accent="amber"
            action={e.playerVote ? <Badge tone="good">Você já votou</Badge> : undefined}
          />
          <div className="grid gap-3 md:grid-cols-3">
            {e.candidates.map((c, i) => {
              const b = budgetFor(game, c.policies, 1);
              const impact = impacts?.[c.id] ?? 0;
              const share = lastPoll?.[i] ?? 0;
              return (
                <div key={c.id} className={cn('flex flex-col rounded-xl bg-white/[0.03] p-3 ring-1', e.playerVote === c.id ? 'ring-emerald-400/60' : 'ring-white/10')} data-testid="candidate">
                  <div className="flex items-center gap-2">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-full font-display text-xs font-bold text-white" style={{ background: c.color }}>
                      {c.partyShort}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-white">{c.name}</p>
                      <p className="truncate text-[11px] text-slate-400">
                        {c.party}
                        {c.id === m.mayor.id && ' · tenta a reeleição'}
                      </p>
                    </div>
                  </div>
                  <p className="mt-2 text-xs font-semibold text-amber-200">{c.theme}</p>
                  <ul className="mt-1 space-y-1 text-xs text-slate-300">
                    {c.policies.map((id) => {
                      const pol = getPolicy(id)!;
                      return (
                        <li key={id}>
                          • {pol.title}
                          <span className="block pl-2.5 text-[10px] text-slate-500">{describeEffects(pol, game.company.segment, services).join(' · ')}</span>
                        </li>
                      );
                    })}
                  </ul>
                  <div className="mt-auto space-y-1 pt-2 text-[11px]">
                    <p className={cn(b.execution < 0.97 ? 'text-amber-300' : 'text-slate-400')}>Orçamento paga {pct(b.execution, 0)} das promessas</p>
                    <p className={cn('font-semibold', impact >= 0 ? 'text-emerald-300' : 'text-rose-300')}>
                      Seu lucro mensal: {impact >= 0 ? '+' : '−'}
                      {money(Math.abs(impact))} (estimativa)
                    </p>
                    <div className="flex items-center gap-2">
                      <Meter value={share * 100} size="xs" className="flex-1" color={c.color} label={`Intenção de voto em ${c.name}`} />
                      <span className="w-9 text-right font-bold tabular-nums text-white">{Math.round(share * 100)}%</span>
                    </div>
                    <Button size="sm" variant={e.playerVote === c.id ? 'success' : 'outline'} className="w-full" disabled={!!e.playerVote} onClick={() => act((s) => castVote(s, c.id))}>
                      {e.playerVote === c.id ? 'Seu voto' : 'Votar'}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
          <p className="mt-2 text-[11px] text-slate-500">
            Pesquisa de intenção de voto do mês {e.polls[e.polls.length - 1]?.month ?? game.month} (simulada, margem de erro de 3 pontos). A estimativa de lucro supõe as propostas já
            implantadas e o orçamento deste ano.
          </p>
          <div className="mt-3">
            <Button
              size="sm"
              variant="secondary"
              icon={<MessagesSquare className="size-4" aria-hidden />}
              onClick={() => {
                setDebate((d) => !d);
                update(markDebateSeen);
              }}
            >
              {debate ? 'Fechar o debate' : 'Assistir ao debate'}
            </Button>
            {debate && (
              <ul className="mt-3 space-y-2" data-testid="debate">
                {debateLines(game).map((l) => (
                  <li key={l.speaker.id} className="flex gap-2 text-sm">
                    <span className="mt-0.5 size-2.5 shrink-0 rounded-full" style={{ background: l.speaker.color }} />
                    <span>
                      <b className="text-white">{l.speaker.name}:</b> <span className="text-slate-300">“{l.text}”</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Panel>
      )}

      {p.results.length > 0 && (
        <Panel>
          <PanelHeader icon={Megaphone} title="Resultados das eleições" subtitle="Apuração de cada eleição da partida." accent="violet" />
          <ul className="space-y-3">
            {[...p.results].reverse().map((r) => (
              <li key={r.number} className="text-sm">
                <p className="font-semibold text-white">
                  Eleição {r.number} (mês {r.month}): {r.winner} ({r.winnerParty})
                </p>
                <div className="mt-1 flex h-3 overflow-hidden rounded-full">
                  {r.shares.map((s, i) => (
                    <span key={s.name} className={cn(i === 0 ? 'bg-sky-400' : i === 1 ? 'bg-amber-400' : 'bg-violet-400')} style={{ width: `${s.share * 100}%` }} title={`${s.name}: ${Math.round(s.share * 100)}%`} />
                  ))}
                </div>
                <p className="mt-0.5 text-[11px] text-slate-500">{r.shares.map((s) => `${s.name} ${Math.round(s.share * 100)}%`).join(' · ')}</p>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <TipCard title="Quem cobra o quê?">
        A prefeitura cuida do ISS (serviços) e do IPTU (imóveis). O ICMS das mercadorias é do estado, e o Imposto de Renda e o INSS são federais. Promessa de obra sem orçamento não sai do papel: o
        que conta é a conta fechar.
      </TipCard>
    </div>
  );
}
