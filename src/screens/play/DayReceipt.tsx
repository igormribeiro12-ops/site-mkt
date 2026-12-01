// Cupom do fechamento do caixa: às 18h mostra, linha por linha, quanto entrou
// e para onde foi o dinheiro do dia.

import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { DayOutcome } from '../../game/engine';
import { money, num } from '../../game/format';
import { DAYS_PER_MONTH } from '../../game/simulation';
import type { CostBreakdown } from '../../game/types';
import { cn } from '../../lib/cn';
import { runwayDays } from '../../state/ledger';
import { patchUi } from '../../state/store';
import { EV, bus } from '../../world/bus';

const VISIBLE_MS = 11000;

export function costLines(c: CostBreakdown): [string, number][] {
  return (
    [
      ['Mercadoria e produção', c.variable],
      ['Salários da equipe', c.salaries],
      ['Aluguel e estrutura', c.rent + c.tools],
      ['Marketing', c.marketing],
      ['Impostos (pagos na declaração)', c.taxes],
      ['Juros e parcelas', c.interest + c.loan],
      ['Fidelidade e seguro', c.services ?? 0],
    ] as [string, number][]
  ).filter(([, v]) => v > 0.5);
}

interface Receipt {
  key: number;
  outcome: DayOutcome;
}

export function DayReceipt() {
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [hover, setHover] = useState(false);
  const counter = useRef(0);

  useEffect(
    () =>
      bus.on(EV.dayClosed, (p) => {
        const outcome = p as DayOutcome;
        // No fim do mês quem conta a história é o relatório mensal.
        if (outcome.report || outcome.state.phase !== 'playing') return;
        setReceipt({ key: ++counter.current, outcome });
      }),
    [],
  );

  useEffect(() => {
    if (!receipt || hover) return;
    const t = window.setTimeout(() => setReceipt(null), VISIBLE_MS);
    return () => window.clearTimeout(t);
  }, [receipt, hover]);

  if (!receipt) return null;
  const { day, state } = receipt.outcome;
  const closedDay = state.world.day - 1;
  const net = day.revenue - day.totalCosts;
  const ticket = day.unitsSold > 0 ? day.revenue / day.unitsSold : 0;
  const lost = day.unmetOrders > 0.5 ? day.unmetOrders * ticket : 0;
  const outOfStock = (day.stockLost ?? 0) > 0.5;
  const lines = costLines(day.costs);
  const acc = state.world.monthAcc;
  const monthNet = acc ? acc.revenue - acc.totalCosts : net;
  const runway = runwayDays(state);
  const daysLeft = DAYS_PER_MONTH - closedDay;

  let advice: string;
  if (state.cash < 0) advice = 'O caixa está no cheque especial e pagando juros. Corte gastos ou venda mais, rápido!';
  else if (net < 0 && runway !== null && runway < 8) advice = `Dia no vermelho. Nesse ritmo, o caixa cobre só ~${num(runway)} dias de despesas.`;
  else if (net < 0) advice = 'Dia no vermelho: as despesas foram maiores que as vendas.';
  else if (lost > 0 && outOfStock) advice = `Faltou mercadoria: ${num(day.stockLost ?? 0)} clientes foram embora sem comprar. Reponha o estoque!`;
  else if (lost > 0) advice = `Bom dia, mas ${num(day.unmetOrders)} clientes foram embora sem comprar. Falta capacidade!`;
  else advice = monthNet >= 0 ? `Dia no azul! O mês está ${money(monthNet)} positivo até agora.` : 'Dia no azul! Continue assim para recuperar o mês.';

  let row = 0;
  const delay = () => ({ animationDelay: `${120 + row++ * 110}ms` });

  return (
    <div className="pointer-events-none absolute bottom-24 right-2 z-30 sm:right-3" aria-live="polite">
      <div
        key={receipt.key}
        role="status"
        aria-label={`Fechamento do caixa do dia ${closedDay}`}
        data-testid="day-receipt"
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        className="receipt-paper pointer-events-auto relative w-64 animate-receipt rounded-t-md bg-[#fbf8ef] px-4 pb-5 pt-3 font-mono text-[11px] leading-snug text-stone-800 shadow-2xl shadow-black/50 sm:w-72"
      >
        <button
          type="button"
          onClick={() => setReceipt(null)}
          className="absolute right-1.5 top-1.5 rounded p-0.5 text-stone-400 hover:bg-stone-200 hover:text-stone-700"
          aria-label="Fechar cupom"
        >
          <X className="size-3.5" />
        </button>
        <p className="truncate text-center text-xs font-bold uppercase tracking-wide">{state.company.name}</p>
        <p className="text-center text-[10px] text-stone-500">
          FECHAMENTO DO CAIXA · DIA {closedDay}/{DAYS_PER_MONTH} · MÊS {state.month}
        </p>
        <Dash />
        <Line style={delay()} label={`Vendas (${num(day.unitsSold)})`} value={day.revenue} positive />
        {lines.map(([label, v]) => (
          <Line key={label} style={delay()} label={label} value={-v} />
        ))}
        <Dash />
        <div className="receipt-line flex items-baseline justify-between text-[13px] font-bold" style={delay()}>
          <span>RESULTADO</span>
          <span className={net >= 0 ? 'text-emerald-700' : 'text-rose-700'}>
            {net >= 0 ? '+' : '−'}
            {money(Math.abs(net))}
          </span>
        </div>
        {lost > 0 && (
          <div className="receipt-line flex justify-between text-[10px] text-amber-700" style={delay()}>
            <span>Vendas perdidas ({outOfStock ? 'sem estoque' : 'sem capacidade'})</span>
            <span>{money(lost)}</span>
          </div>
        )}
        <div className="receipt-line flex justify-between text-stone-600" style={delay()}>
          <span>Saldo em caixa</span>
          <span className={cn('font-bold', state.cash < 0 ? 'text-rose-700' : 'text-stone-800')}>{money(state.cash)}</span>
        </div>
        <div className="receipt-line flex justify-between text-stone-600" style={delay()}>
          <span>Resultado do mês</span>
          <span className={monthNet >= 0 ? 'text-emerald-700' : 'text-rose-700'}>{money(monthNet)}</span>
        </div>
        <Dash />
        <p className="receipt-line text-center text-[10px] italic text-stone-600" style={delay()}>
          {advice}
        </p>
        <p className="receipt-line mt-1 text-center text-[10px] text-stone-400" style={delay()}>
          {daysLeft > 0 ? `Faltam ${daysLeft} dias para fechar o mês` : 'Último dia do mês'} ·{' '}
          <button type="button" className="pointer-events-auto underline hover:text-stone-700" onClick={() => patchUi({ cashOpen: true })}>
            ver extrato
          </button>
        </p>
      </div>
    </div>
  );
}

function Dash() {
  return <div className="my-1.5 border-t border-dashed border-stone-400" />;
}

function Line({ label, value, positive, style }: { label: string; value: number; positive?: boolean; style: React.CSSProperties }) {
  return (
    <div className="receipt-line flex justify-between gap-2" style={style}>
      <span className="truncate">{label}</span>
      <span className={cn('shrink-0 tabular-nums', positive ? 'text-emerald-700' : 'text-stone-700')}>
        {value >= 0 ? '+' : '−'}
        {money(Math.abs(value))}
      </span>
    </div>
  );
}
