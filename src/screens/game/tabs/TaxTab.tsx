import { useState } from 'react';
import { BadgeCheck, FileText, Gavel, History, Landmark, Percent, Receipt, ShieldAlert } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { inputClass } from '../../../components/ui/Field';
import { Badge, Panel, PanelHeader, Stat, TipCard } from '../../../components/ui/Panel';
import { money, pct } from '../../../game/format';
import { TAX_RULES, fileDeclaration, fiscalDebt, fiscalOf, isFiscalRegular, payTaxDebt, revenue12, taxComposition, taxKind, taxRate } from '../../../game/taxes';
import { cn } from '../../../lib/cn';
import { useActiveGame } from '../../../state/GameContext';

const SPHERE_LABEL = { federal: 'Federal (União)', estadual: 'Estadual', municipal: 'Municipal' } as const;
const SPHERE_COLOR = { federal: 'text-sky-300', estadual: 'text-amber-300', municipal: 'text-emerald-300' } as const;

export function TaxTab() {
  const { game, act } = useActiveGame();
  const f = fiscalOf(game);
  const open = f.open;
  const [value, setValue] = useState('');
  const debt = fiscalDebt(game);
  const regular = isFiscalRegular(game);
  const rate = taxRate(game);
  const parts = taxComposition(game.company.segment);
  const declared = Number(value.replace(/\./g, '').replace(',', '.'));
  const validValue = value.trim() !== '' && Number.isFinite(declared) && declared >= 0;
  const previewTax = open && validValue ? declared * open.rate : 0;
  const gap = open && validValue && open.revenue > 0 ? (open.revenue - declared) / open.revenue : 0;

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.25em] text-violet-300">Impostos</p>
        <h1 className="font-display text-2xl font-bold text-white sm:text-3xl">Contabilidade e declaração</h1>
        <p className="mt-1 text-xs text-slate-500">
          Simulação educativa baseada num modelo simplificado do {TAX_RULES.regime.split(' (')[0]}. Não serve para calcular nem declarar impostos reais.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat icon={regular ? BadgeCheck : ShieldAlert} label="Situação fiscal" value={regular ? 'Regular' : 'Com pendência'} tone={regular ? 'good' : 'bad'} hint={regular ? 'Certidão negativa em dia' : 'Sem empréstimos nem subir de fase'} />
        <Stat icon={Percent} label="Alíquota atual" value={pct(rate)} hint={`Receita de 12 meses: ${money(revenue12(game))}`} />
        <Stat icon={Receipt} label="Imposto do mês até agora" value={money(f.accruedTax)} hint={`Sobre ${money(f.accruedRevenue)} em vendas`} tone="warn" />
        <Stat icon={Landmark} label="Total já pago" value={money(f.totalPaid)} />
      </div>

      {/* Declaração aberta */}
      <Panel className={cn(open && 'ring-1 ring-amber-300/40')}>
        <PanelHeader
          icon={FileText}
          title={open ? `Declaração do mês ${open.month}` : 'Nenhuma declaração aberta'}
          subtitle={open ? `Prazo: até o fim do mês ${open.dueMonth}. Confira os valores e envie.` : 'Quando o mês fecha, abre o período de declaração das vendas daquele mês.'}
          accent="amber"
          action={open ? <Badge tone={game.month >= open.dueMonth ? 'bad' : 'warn'}>{game.month >= open.dueMonth ? 'Vence neste mês' : 'Aberta'}</Badge> : undefined}
        />
        {open ? (
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-1.5 text-sm">
              <p className="flex justify-between text-slate-400">
                <span>Vendas registradas no sistema (notas emitidas)</span>
                <b className="tabular-nums text-white">{money(open.revenue)}</b>
              </p>
              <p className="flex justify-between text-slate-400">
                <span>Alíquota da competência</span>
                <b className="tabular-nums text-white">{pct(open.rate)}</b>
              </p>
              <p className="flex justify-between border-t border-white/10 pt-1.5 text-slate-400">
                <span>Imposto apurado (guia única)</span>
                <b className="tabular-nums text-amber-300">{money(open.tax)}</b>
              </p>
              <p className="pt-2 text-xs text-slate-500">
                Esse dinheiro já está no seu caixa, mas pertence ao fisco. Se gastar, vai faltar para pagar a guia. Se não entregar no prazo, vira pendência com multa de {Math.round(TAX_RULES.lateFine * 100)}% e juros de {pct(TAX_RULES.lateInterestMonthly)} ao mês.
              </p>
            </div>
            <form
              className="space-y-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (validValue && act((s) => fileDeclaration(s, declared))) setValue('');
              }}
            >
              <label htmlFor="declared" className="block text-sm font-semibold text-slate-200">
                Faturamento declarado do mês {open.month}
              </label>
              <div className="flex gap-2">
                <input id="declared" inputMode="decimal" placeholder="0,00" value={value} onChange={(e) => setValue(e.target.value)} className={inputClass(false, 'flex-1 tabular-nums')} />
                <Button type="button" size="sm" variant="secondary" onClick={() => setValue(open.revenue.toFixed(2).replace('.', ','))}>
                  Usar o registrado
                </Button>
              </div>
              {validValue && (
                <p className="text-xs text-slate-400">
                  Guia a pagar: <b className="text-white">{money(previewTax, true)}</b>
                  {gap > TAX_RULES.tolerance && <span className="text-rose-300"> · {pct(gap)} abaixo das vendas registradas: risco de fiscalização e multa de {Math.round(TAX_RULES.auditFine * 100)}%.</span>}
                  {gap < -TAX_RULES.tolerance && <span className="text-amber-300"> · acima das vendas: você vai pagar imposto a mais.</span>}
                </p>
              )}
              <Button type="submit" disabled={!validValue} icon={<FileText className="size-4" aria-hidden />}>
                Enviar declaração e pagar a guia
              </Button>
            </form>
          </div>
        ) : (
          <p className="text-sm text-slate-500">Tudo em dia. O imposto das vendas deste mês está sendo apurado e a declaração abre no fechamento do mês.</p>
        )}
      </Panel>

      {/* Pendências */}
      {f.debts.length > 0 && (
        <Panel className="ring-1 ring-rose-400/40">
          <PanelHeader icon={Gavel} title="Pendências fiscais" subtitle={`Total: ${money(debt)}. Contam como dívida e crescem ${pct(TAX_RULES.lateInterestMonthly)} ao mês.`} accent="amber" />
          <ul className="space-y-2">
            {f.debts.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-3 rounded-xl bg-rose-500/[0.06] p-3 text-sm ring-1 ring-rose-400/20">
                <span className="flex-1 text-slate-300">{d.label}</span>
                <b className="tabular-nums text-rose-300">{money(d.amount)}</b>
                <Button size="sm" variant="secondary" onClick={() => act((s) => payTaxDebt(s, d.id))}>
                  Regularizar
                </Button>
              </li>
            ))}
          </ul>
          {f.debts.length > 1 && (
            <Button className="mt-3" size="sm" onClick={() => act((s) => payTaxDebt(s))}>
              Pagar todas ({money(debt)})
            </Button>
          )}
        </Panel>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <Panel>
          <PanelHeader icon={Landmark} title="Para onde vai o imposto" subtitle={`Guia única: uma parte para cada esfera de governo (${taxKind(game.company.segment) === 'comercio' ? 'venda de mercadorias paga ICMS ao estado' : 'serviços pagam ISS ao município'}).`} accent="blue" />
          <table className="w-full text-sm">
            <tbody>
              {parts.map((p) => (
                <tr key={p.id} className="border-b border-white/[0.05]">
                  <td className="py-1.5">
                    <b className="text-white">{p.id}</b> <span className="text-slate-400">{p.name}</span>
                  </td>
                  <td className={cn('py-1.5 text-xs', SPHERE_COLOR[p.sphere])}>{SPHERE_LABEL[p.sphere]}</td>
                  <td className="py-1.5 text-right tabular-nums text-slate-300">{pct(p.share * rate, 2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-slate-500">Percentuais sobre a receita, com a repartição aproximada da 1ª faixa da LC 123/2006.</p>
        </Panel>

        <Panel>
          <PanelHeader icon={History} title="Histórico de declarações" subtitle="Cada mês declarado, o valor pago e se houve atraso." accent="violet" />
          {f.history.length ? (
            <ul className="space-y-1.5 text-sm">
              {[...f.history].reverse().slice(0, 12).map((d) => (
                <li key={`${d.month}-${d.filedMonth ?? 'x'}`} className="flex items-center justify-between gap-2 rounded-lg bg-white/[0.03] px-3 py-1.5">
                  <span className="text-slate-300">Mês {d.month}</span>
                  <span className="text-xs text-slate-500">
                    {d.late ? 'não entregue' : `declarado ${money(d.declaredRevenue ?? 0)} de ${money(d.revenue)}`}
                  </span>
                  <span className={cn('tabular-nums', d.late ? 'text-rose-300' : 'text-slate-200')}>{d.late ? 'pendência' : money(d.paid ?? 0)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-500">Nenhuma declaração entregue ainda.</p>
          )}
          {f.audits.length > 0 && <p className="mt-2 text-xs text-amber-300">A Receita está analisando {f.audits.length === 1 ? 'uma declaração' : `${f.audits.length} declarações`}.</p>}
        </Panel>
      </div>

      <TipCard title="Por que declarar certo?">
        A Receita cruza a declaração com as notas emitidas. Declarar menos pode até parecer economia, mas a fiscalização cobra o imposto que faltou com multa de {Math.round(TAX_RULES.auditFine * 100)}%, a empresa perde reputação e, com pendência, não consegue empréstimo nem cresce de fase.
      </TipCard>
    </div>
  );
}
