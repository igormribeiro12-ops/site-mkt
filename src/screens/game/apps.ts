import type { LucideIcon } from 'lucide-react';
import { BrainCircuit, Factory, Globe2, LayoutDashboard, MapPinned, Megaphone, ShoppingCart, Trophy, Users, Wallet, Receipt, Landmark, Boxes } from 'lucide-react';

/** Aplicativos do computador da empresa (sistema de gestão). */
export type TabId = 'painel' | 'consultor' | 'mercado' | 'marketing' | 'vendas' | 'produto' | 'estoque' | 'equipe' | 'expansao' | 'financas' | 'impostos' | 'prefeitura' | 'conquistas';

export const TABS: { id: TabId; label: string; icon: LucideIcon }[] = [
  { id: 'painel', label: 'Painel', icon: LayoutDashboard },
  { id: 'consultor', label: 'Consultor', icon: BrainCircuit },
  { id: 'mercado', label: 'Mercado', icon: Globe2 },
  { id: 'marketing', label: 'Campanhas', icon: Megaphone },
  { id: 'vendas', label: 'Vendas', icon: ShoppingCart },
  { id: 'produto', label: 'Produto e preço', icon: Factory },
  { id: 'estoque', label: 'Estoque e compras', icon: Boxes },
  { id: 'equipe', label: 'Equipe', icon: Users },
  { id: 'expansao', label: 'Mapa do Brasil', icon: MapPinned },
  { id: 'financas', label: 'Finanças', icon: Wallet },
  { id: 'impostos', label: 'Impostos', icon: Receipt },
  { id: 'prefeitura', label: 'Prefeitura', icon: Landmark },
  { id: 'conquistas', label: 'Conquistas', icon: Trophy },
];

/** Aplicativos disponíveis na partida (o consultor some no difícil e no lendário). */
export function tabsFor(advisor: boolean) {
  return advisor ? TABS : TABS.filter((t) => t.id !== 'consultor');
}

export interface TabProps {
  goTo: (tab: TabId) => void;
}
