// Opções de cada prédio da cidade (o que o jogador pode fazer ao chegar à porta).
// Compartilhado pela cidade 2D e pela cidade 3D.

import { money } from '../game/format';
import { politicsOf } from '../game/politics';
import { competitionLevel, valuation } from '../game/simulation';
import type { GameState } from '../game/types';
import { patchUi } from '../state/store';
import { doQuickAction, say } from './actions';

export interface PlaceOption {
  label: string;
  run: () => void;
}

export function placeOptions(id: string, s: () => GameState, enterHQ: () => void): PlaceOption[] {
  switch (id) {
    case 'hq':
      return [{ label: 'Entrar na empresa', run: () => enterHQ() }];
    case 'banco':
      return [
        { label: 'Falar sobre empréstimos', run: () => patchUi({ panel: 'computer', computerApp: 'financas' }) },
        {
          label: 'Perguntar sobre o saldo',
          run: () => say('Gerente do banco', `Seu saldo atual é de ${money(s().cash)}. Empréstimos ajudam a crescer, mas os juros pesam no caixa: use com cuidado!`, 'Banco do Bairro'),
        },
      ];
    case 'grafica':
      return [{ label: 'Imprimir e distribuir panfletos (R$ 300)', run: () => doQuickAction('panfletos') }];
    case 'prefeitura':
      return [
        { label: 'Ver o governo e as eleições', run: () => patchUi({ panel: 'computer', computerApp: 'prefeitura' }) },
        {
          label: 'Falar com a recepção',
          run: () => {
            const p = politicsOf(s());
            say(
              'Recepcionista',
              p.election
                ? `Estamos em campanha! A apuração é no fim do mês ${p.election.month}. As propostas dos candidatos estão no painel da prefeitura.`
                : `O governo de ${p.mandate.mayor.name} (${p.mandate.mayor.partyShort}) vai até o mês ${p.mandate.endMonth}. A próxima campanha começa no mês ${p.mandate.endMonth - 2}.`,
              'Prefeitura',
            );
          },
        },
        { label: 'Ver impostos da empresa', run: () => patchUi({ panel: 'computer', computerApp: 'impostos' }) },
      ];
    case 'agencia':
      return [
        { label: 'Planejar campanhas de marketing', run: () => patchUi({ panel: 'marketing' }) },
        { label: 'Contratar um influenciador', run: () => doQuickAction('influencer') },
      ];
    case 'moveis':
      return [{ label: 'Ver o catálogo de móveis', run: () => patchUi({ panel: 'build' }) }];
    case 'imobiliaria':
      return [
        { label: 'Ampliar ou expandir a empresa', run: () => patchUi({ panel: 'shop' }) },
        { label: 'Abrir filiais pelo Brasil (mapa)', run: () => patchUi({ panel: 'map' }) },
      ];
    case 'rival':
      return [
        {
          label: 'Espiar o concorrente',
          run: () => {
            const comp = competitionLevel(s());
            say(
              'Vitrine do concorrente',
              `A concorrência no seu mercado está em ${Math.round(comp)}/100. Para não perder clientes, cuide da qualidade, do atendimento e de um preço justo — e não pare de divulgar.`,
              'Concorrente',
            );
          },
        },
      ];
    case 'eventos':
      return [{ label: 'Montar estande na feira (R$ 1.500)', run: () => doQuickAction('feira') }];
    case 'empresarial':
      return [
        {
          label: 'Reunião com investidores',
          run: () =>
            say(
              'Helena Prado',
              `Pelas minhas contas, sua empresa vale cerca de ${money(valuation(s()))}. Cresça a receita com lucro e a reputação, e o valor sobe junto!`,
              'Investidora-anjo',
            ),
        },
        { label: 'Ver finanças da empresa', run: () => patchUi({ panel: 'computer', computerApp: 'financas' }) },
      ];
    default:
      return [{ label: 'Visitar a unidade', run: () => say('Gerente da unidade', 'Tudo funcionando por aqui! Esta unidade aumenta a capacidade de atendimento da empresa.', 'Nova unidade') }];
  }
}
