// Extrato da empresa: abre ao clicar no saldo do topo. Mostra onde está o
// dinheiro, quanto tempo o caixa aguenta e as últimas entradas e saídas.

import { useEffect, useRef, useSyncExternalStore } from 'react';
import { ArrowDownLeft, ArrowUpRight, Landmark, PiggyBank, Volume2, VolumeX, Wallet, X } from 'lucide-react';
import { Meter } from '../../components/ui/Panel';
import { money, num } from '../../game/format';
import { overdraftLimit, totalDebt } from '../../game/simulation';
import type { GameState } from '../../game/types';
import { cn } from '../../lib/cn';
import { type LedgerEntry, dailyBurn, ledgerStore, runwayDays } from '../../state/ledger';
import { patchUi } from '../../state/store';
import { isMuted, onMuteChange, setMuted } from '../../world/sound';
import { costLines } from './DayReceipt';

export function useMuted() {
  return useSyncExternalStore(onMuteChange, isMuted);
}

export function CashPanel({ game, pending }: { game: GameState; pending: number }) {
  const entries = useSyncExternalStore(ledgerStore.subscribe, () => ledgerStore.get().entries);
  const muted = useMuted();
  const ref = useRef<HTMLDivElement>(null);
  const close = () => patchUi({ cashOpen: false });

  // Fecha ao clicar fora ou apertar Esc.
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement;
      if (ref.current && !ref.current.contains(target) && !target.closest('[data-testid="hud-money"]')) close();
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  const debt = totalDebt(game);
  const overdraft = overdraftLimit(game);
  const runway = runwayDays(game);
  const burn = dailyBurn(game);
  const acc = game.world.monthAcc;
  const monthRevenue = acc?.revenue ?? 0;
  const monthCosts = acc?.totalCosts ?? 0;
  const runwayColor = runway === null ? '#94a3b8' : runway < 5 ? '#f43f5e' : runway < 15 ? '#fbbf24' : '#34d399';

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label="Extrato da empresa"
      data-testid="cash-panel"
      className="pointer-events-auto absolute left-0 top-full mt-2 w-[min(22rem,calc(100vw-1rem))] animate-scale-in rounded-2xl border border-white/10 bg-ink-900/95 p-3 text-slate-200 shadow-2xl shadow-black/50 backdrop-blur-md"
    >
      <div className="mb-2 flex items-center justify-between">
        <p className="flex items-center gap-1.5 font-display text-sm font-bold text-white">
          <Landmark className="size-4 text-yellow-300" aria-hidden /> Extrato da empresa
        </p>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setMuted(!muted)}
            className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
            aria-label={muted ? 'Ligar os sons do dinheiro' : 'Desligar os sons do dinheiro'}
            title={muted ? 'Ligar sons' : 'Desligar sons'}
          >
            {muted ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
          </button>
          <button type="button" onClick={close} className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white" aria-label="Fechar extrato">
            <X className="size-4" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-1.5 text-center">
        <Box icon={<Wallet className="size-3.5" />} label="Caixa" value={money(game.cash)} tone={game.cash < 0 ? 'bad' : 'neutral'} />
        <Box icon={<PiggyBank className="size-3.5" />} label="Aplicação" value={money(game.savings)} tone="neutral" />
        <Box icon={<Landmark className="size-3.5" />} label="Dívidas" value={money(debt)} tone={debt > 0 ? 'warn' : 'neutral'} />
      </div>

      <div className="mt-2.5 rounded-xl bg-white/[0.04] p-2.5">
        <div className="flex items-baseline justify-between text-xs">
          <span className="font-semibold text-slate-300">Fôlego do caixa</span>
          <span className="font-bold tabular-nums" style={{ color: runwayColor }}>
            {runway === null ? '—' : runway >= 99 ? '99+ dias' : `${num(runway)} ${Math.round(runway) === 1 ? 'dia' : 'dias'}`}
          </span>
        </div>
        <Meter value={runway === null ? 0 : Math.min(100, (runway / 30) * 100)} size="xs" className="mt-1" color={runwayColor} label="Fôlego do caixa" />
        <p className="mt-1 text-[10px] leading-snug text-slate-400">
          {burn.costs > 0
            ? `A empresa gasta cerca de ${money(burn.costs)} por dia. Sem nenhuma venda, caixa e aplicação pagariam esse tempo.`
            : 'Feche o primeiro dia para calcular os gastos diários.'}
          {game.cash < 0 && ` Cheque especial: ${money(Math.max(0, overdraft + game.cash))} ainda disponível.`}
        </p>
      </div>

      <div className="mt-2.5 grid grid-cols-3 gap-1.5 text-center text-[10px]">
        <Mini label="Vendas hoje" value={pending > 0 ? `+${money(pending)}` : money(0)} className="text-emerald-300" />
        <Mini label="Entrou no mês" value={money(monthRevenue)} className="text-emerald-300" />
        <Mini label="Saiu no mês" value={money(monthCosts)} className="text-rose-300" />
      </div>

      <p className="mb-1 mt-3 text-[10px] font-bold uppercase tracking-wider text-slate-500">Últimas movimentações</p>
      <ul className="scrollbar-thin max-h-56 space-y-1 overflow-y-auto pr-1" data-testid="cash-ledger">
        {entries.length === 0 && <li className="py-3 text-center text-xs text-slate-500">Nenhuma movimentação ainda. Abra a loja e venda!</li>}
        {entries.slice(0, 30).map((e) => (
          <EntryRow key={e.id} entry={e} />
        ))}
      </ul>

      <button
        type="button"
        onClick={() => patchUi({ cashOpen: false, panel: 'computer', computerApp: 'financas' })}
        className="mt-2.5 w-full rounded-xl bg-violet-500/20 py-1.5 text-xs font-bold text-violet-200 transition hover:bg-violet-500/30"
      >
        Abrir finanças (empréstimos e aplicação)
      </button>
    </div>
  );
}

function Box({ icon, label, value, tone }: { icon: React.ReactNode; label: string; value: string; tone: 'bad' | 'warn' | 'neutral' }) {
  return (
    <div className="rounded-xl bg-white/[0.04] px-1.5 py-2">
      <p className="flex items-center justify-center gap-1 text-[10px] text-slate-400">
        {icon}
        {label}
      </p>
      <p className={cn('truncate text-xs font-bold tabular-nums', tone === 'bad' ? 'text-rose-300' : tone === 'warn' ? 'text-amber-300' : 'text-white')}>{value}</p>
    </div>
  );
}

function Mini({ label, value, className }: { label: string; value: string; className: string }) {
  return (
    <div className="rounded-lg bg-white/[0.03] px-1 py-1.5">
      <p className="text-slate-500">{label}</p>
      <p className={cn('truncate font-bold tabular-nums', className)}>{value}</p>
    </div>
  );
}

function EntryRow({ entry: e }: { entry: LedgerEntry }) {
  const income = e.amount >= 0;
  const Icon = income ? ArrowDownLeft : ArrowUpRight;
  const detail = e.costs && e.revenue !== undefined ? `Vendas ${money(e.revenue)} · ${costLines(e.costs).map(([l, v]) => `${l.split(' ')[0]} ${money(v)}`).join(' · ')}` : null;
  return (
    <li className="flex items-start gap-2 rounded-lg px-1.5 py-1 hover:bg-white/[0.04]" title={detail ?? undefined}>
      <span className={cn('mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md', income ? 'bg-emerald-400/15 text-emerald-300' : 'bg-rose-400/15 text-rose-300')}>
        <Icon className="size-3" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-xs text-slate-200">{e.label}</span>
        <span className="block truncate text-[10px] text-slate-500">
          Mês {e.month} · Dia {e.day}
          {e.revenue !== undefined && e.costs && ` · vendas ${money(e.revenue)}`}
        </span>
      </span>
      <span className={cn('shrink-0 text-xs font-bold tabular-nums', income ? 'text-emerald-300' : 'text-rose-300')}>
        {income ? '+' : '−'}
        {money(Math.abs(e.amount))}
      </span>
    </li>
  );
}
