import { Boxes, PackageCheck, PackageX, Truck, TrendingDown, TrendingUp, Warehouse } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { Badge, Meter, Panel, PanelHeader, Stat, TipCard } from '../../../components/ui/Panel';
import { buyStock } from '../../../game/engine';
import { money, num, pct } from '../../../game/format';
import { getCity } from '../../../game/geo';
import { INVENTORY_RULES, absoluteDay, inventoryOf, isPerishable, orderTotal, setAutoPurchasing, sourceUnitCost, stockInTransit, storageLimit, supplyIndex, supplySources } from '../../../game/inventory';
import { DAYS_PER_MONTH, capacity, ticketMultiplier, unitCost } from '../../../game/simulation';
import { cn } from '../../../lib/cn';
import { useActiveGame } from '../../../state/GameContext';

function dayLabel(abs: number): string {
  const month = Math.floor((abs - 1) / DAYS_PER_MONTH) + 1;
  const day = ((abs - 1) % DAYS_PER_MONTH) + 1;
  return `dia ${day} do mês ${month}`;
}

export function StockTab() {
  const { game, act } = useActiveGame();
  const inv = inventoryOf(game);
  const base = unitCost(game);
  const cap = capacity(game);
  const tMult = ticketMultiplier(game);
  const last = game.history[game.history.length - 1];
  // Unidades de estoque que a empresa usa por mês (vendas + procura não atendida, limitada à capacidade).
  const monthlyUse = Math.max(10, Math.min(cap, last ? last.unitsSold + last.unmetOrders : cap * 0.4) * tMult);
  const coverDays = inv.units / (monthlyUse / DAYS_PER_MONTH);
  const limit = storageLimit(cap);
  const transit = stockInTransit(inv);
  const room = Math.max(0, limit - inv.units - transit);
  const sources = supplySources(game);
  const months = Array.from({ length: 12 }, (_, i) => game.month - 11 + i).filter((m) => m >= 1);
  const idx = supplyIndex(game);
  const avgIdx = months.reduce((s, m) => s + supplyIndex(game, m), 0) / months.length;
  const cheap = idx < avgIdx - 0.01;
  const expensive = idx > avgIdx + 0.01;
  const today = absoluteDay(game);
  const perishable = isPerishable(game.company.segment);
  const sizes = [
    { label: '15 dias', units: monthlyUse / 2 },
    { label: '1 mês', units: monthlyUse },
    { label: '2 meses', units: monthlyUse * 2 },
  ];

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.25em] text-violet-300">Estoque e compras</p>
        <h1 className="font-display text-2xl font-bold text-white sm:text-3xl">Mercadorias, fornecedores e entregas</h1>
        <p className="mt-1 text-xs text-slate-500">Preços e fornecedores são simulados. As cidades e as distâncias (mesma cidade, mesmo estado, outra região) são reais; os valores não são preços de mercado.</p>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat icon={Warehouse} label="Em estoque" value={`${num(inv.units)} un.`} hint={inv.auto ? 'Reposição automática ligada' : `Dura cerca de ${num(coverDays)} dias`} tone={!inv.auto && coverDays < 3 ? 'bad' : 'default'} />
        <Stat icon={Truck} label="A caminho" value={`${num(transit)} un.`} hint={inv.orders.length ? `${inv.orders.length} entrega(s)` : 'Nenhum pedido'} />
        <Stat icon={cheap ? TrendingDown : TrendingUp} label="Preço de compra hoje" value={money(base, true)} hint={`${cheap ? 'Abaixo' : expensive ? 'Acima' : 'Perto'} da média de 12 meses`} tone={cheap ? 'good' : expensive ? 'warn' : 'default'} />
        <Stat icon={PackageX} label="Vendas perdidas no mês" value={`${num(inv.lostThisMonth)}`} hint="Por falta de estoque" tone={inv.lostThisMonth > 0.5 ? 'bad' : 'default'} />
      </div>

      <Panel>
        <PanelHeader
          icon={Boxes}
          title="Como a empresa compra"
          subtitle="Na reposição automática, o distribuidor local entrega conforme as vendas, pelo preço do dia. Nas compras planejadas, você escolhe quando, quanto e de quem comprar."
          accent="violet"
        />
        <div className="flex flex-wrap gap-2">
          <Button variant={inv.auto ? 'primary' : 'outline'} onClick={() => !inv.auto && act((s) => setAutoPurchasing(s, true))} aria-pressed={inv.auto}>
            Reposição automática
          </Button>
          <Button variant={!inv.auto ? 'primary' : 'outline'} onClick={() => inv.auto && act((s) => setAutoPurchasing(s, false))} aria-pressed={!inv.auto}>
            Compras planejadas
          </Button>
        </div>
        <div className="mt-3">
          <div className="flex justify-between text-xs text-slate-400">
            <span>Depósito</span>
            <span>
              {num(inv.units + transit)} / {num(limit)} un.
            </span>
          </div>
          <Meter value={((inv.units + transit) / Math.max(1, limit)) * 100} size="sm" className="mt-1" color="#a78bfa" label="Ocupação do depósito" />
          <p className="mt-1.5 text-xs text-slate-500">
            Custo médio do que está no depósito: {inv.units >= 0.5 ? money(inv.avgCost, true) : '—'} por unidade.
            {perishable && ` Produtos perecíveis: ${pct(INVENTORY_RULES.spoilage, 0)} do estoque parado se perde por dia.`}
          </p>
        </div>
      </Panel>

      <Panel>
        <PanelHeader icon={Truck} title="Fornecedores" subtitle="Longe costuma ser mais barato, mas tem frete e a entrega demora. Compare o custo final por unidade." accent="blue" />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="text-left text-xs text-slate-500">
                <th className="py-1.5 font-semibold">Fornecedor</th>
                <th className="font-semibold">Distância</th>
                <th className="text-right font-semibold">Custo/un. c/ frete</th>
                <th className="text-right font-semibold">Frete mínimo</th>
                <th className="text-right font-semibold">Entrega</th>
                <th className="text-right font-semibold">Comprar</th>
              </tr>
            </thead>
            <tbody>
              {sources.map((src) => (
                <tr key={src.id} className="border-t border-white/[0.06]" data-testid={`source-${src.id}`}>
                  <td className="py-2 font-semibold text-white">{src.label}</td>
                  <td className="text-xs text-slate-400">{src.id === 'local' ? 'mesma cidade' : src.id === 'estadual' ? 'mesmo estado' : 'outra região'}</td>
                  <td className="text-right tabular-nums text-slate-200">{money(sourceUnitCost(base, src), true)}</td>
                  <td className="text-right tabular-nums text-slate-400">{money(src.freightFixed)}</td>
                  <td className="text-right text-slate-400">
                    {src.leadDays} {src.leadDays === 1 ? 'dia' : 'dias'}
                  </td>
                  <td className="py-2">
                    <div className="flex justify-end gap-1">
                      {sizes.map((size) => {
                        const units = Math.min(room, Math.round(size.units));
                        const total = orderTotal(base, src, units);
                        return (
                          <Button
                            key={size.label}
                            size="sm"
                            variant="outline"
                            disabled={units < 1 || total > game.cash}
                            title={`${num(units)} un. por ${money(total)}`}
                            onClick={() => act((s) => buyStock(s, src.id, units))}
                            className="h-auto flex-col py-1"
                          >
                            <span>{size.label}</span>
                            <span className="text-[10px] font-normal text-slate-400">{money(total)}</span>
                          </Button>
                        );
                      })}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {inv.auto && <p className="mt-2 text-xs text-amber-300">Com a reposição automática ligada, o estoque comprado é usado primeiro e depois o distribuidor local completa.</p>}
      </Panel>

      <div className="grid gap-5 lg:grid-cols-2">
        <Panel>
          <PanelHeader icon={PackageCheck} title="Pedidos a caminho" subtitle="O pagamento é feito no pedido; a mercadoria entra no estoque na entrega." accent="emerald" />
          {inv.orders.length ? (
            <ul className="space-y-1.5 text-sm">
              {inv.orders.map((o) => (
                <li key={o.id} className="flex items-center justify-between gap-2 rounded-lg bg-white/[0.03] px-3 py-1.5">
                  <span className="text-slate-200">
                    {num(o.units)} un. de {getCity(o.city)?.name ?? o.city}
                  </span>
                  <Badge tone={o.arrival - today <= 1 ? 'good' : 'info'}>chega no {dayLabel(o.arrival)}</Badge>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-500">Nenhuma entrega a caminho.</p>
          )}
        </Panel>

        <Panel>
          <PanelHeader icon={TrendingUp} title="Preço de compra nos últimos meses" subtitle="Safra, combustível e procura mexem no preço. A inflação também sobe tudo aos poucos." accent="amber" />
          <div className="flex h-24 items-end gap-1" aria-label="Índice de preço de compra por mês">
            {months.map((m) => {
              const v = supplyIndex(game, m);
              return (
                <div key={m} className="flex flex-1 flex-col items-center gap-0.5">
                  <div className={cn('w-full rounded-t', m === game.month ? 'bg-amber-300' : 'bg-amber-300/40')} style={{ height: `${Math.max(8, (v - 0.9) * 400)}%` }} title={`Mês ${m}: ${pct(v - 1)}`} />
                  <span className="text-[9px] text-slate-500">{m}</span>
                </div>
              );
            })}
          </div>
          <p className="mt-2 text-xs text-slate-500">
            Hoje: {idx >= 1 ? '+' : ''}
            {pct(idx - 1)} em relação ao preço normal (sem contar a inflação).
          </p>
        </Panel>
      </div>

      <TipCard title="Estoque é dinheiro parado">
        Comprar muito de uma vez sai mais barato no frete e protege contra a alta de preços, mas o dinheiro fica preso no depósito{perishable ? ' e parte se estraga' : ''}. Comprar pouco libera caixa,
        mas, se faltar produto, o cliente vai embora e a satisfação cai.
      </TipCard>
    </div>
  );
}
