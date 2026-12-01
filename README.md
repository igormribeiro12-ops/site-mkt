# Construa seu Império

> *Sua ideia. Seu negócio. Seu império.*

Jogo 2D de simulação de negócios para aulas de Marketing Digital. O aluno cria um personagem, abre uma pequena empresa com **R$ 10.000** de capital fictício e a vê crescer dentro de um cenário animado: anda pelo escritório, atende clientes, compra móveis, contrata funcionários, faz marketing, enfrenta eventos e expande pela cidade e depois pelo Brasil, com filiais em 55 cidades dos 27 estados. O cenário sugerido é **Canaã dos Carajás (PA)**.

Tudo roda no navegador: **sem cadastro, sem servidor e sem APIs pagas**. A partida é salva automaticamente no `localStorage` do dispositivo. Toda a arte (personagens, móveis, prédios, efeitos) é desenhada pelo próprio código — não há imagens de terceiros.

## Como rodar

Requer [Node.js](https://nodejs.org) 20 ou superior.

```bash
npm install
npm run dev        # abre em http://localhost:5173
```

| Comando | O que faz |
|---|---|
| `npm run build` | Verifica os tipos e gera a versão final em `dist/` |
| `npm run preview` | Serve a pasta `dist/` localmente |
| `npm test` | Roda os testes (simulação, equilíbrio do jogo e telas) |

A pasta `dist/` é um site estático: pode ser publicada no GitHub Pages, Netlify, Vercel ou no servidor da escola.

## Como se joga

### Controles

| Ação | Teclado / mouse |
|---|---|
| Andar | Setas ou **W A S D** — ou clique/toque no chão |
| Interagir | Chegue perto e aperte **E** (ou Espaço), ou clique no objeto |
| Janelas | **1** Construir · **2** Contratar · **3** Comprar · **4** Marketing · **5** Empresa · **6** Missões · **7** Brasil |
| Tempo | **P** pausa · botões 1x / 2x / 4x no topo |
| Menu | **Esc** |
| Mundo 3D | **Shift** corre · arraste para girar a câmera · roda do mouse aproxima |

### O começo

1. **Personagem e dificuldade:** fácil, normal, difícil ou lendário (mais crises, menos crédito e inflação mais alta a cada nível; no difícil e no lendário não há o consultor da empresa). Nome, sexo (masculino ou feminino, com opção de barba ou saia), tom de pele, cabelo, cor do cabelo, estilo, roupa e **personalidade empreendedora** (criativo, negociador, organizado ou visionário — cada uma dá um bônus). Os moradores, clientes e funcionários também são homens e mulheres.
2. **Empresa:** 13 tipos de negócio — tecnologia, alimentação, lanchonete, moda, beleza, barbearia, pet shop, academia, educação, comércio, assistência técnica, serviços e entretenimento — com nome, produto, slogan, descrição e diferencial. O **assistente de ideias** sugere cada campo (ou preenche todos de uma vez) sem usar internet.
3. **Escritório inicial:** mesa com computador, cadeira, porta, janelas, decoração e os primeiros móveis do seu tipo de negócio (fogão e mesa para restaurante, chapa para lanchonete, cadeira de barbeiro, banho e tosa, esteiras de academia, bancada de reparos…).
4. **Cidade-sede:** qualquer uma das 55 cidades do mapa — a sugerida é Canaã dos Carajás (PA), com Parauapebas e Marabá ao lado (populações do Censo 2022). Ela define o seu estado e a sua região (onde as filiais liberam primeiro).
5. A **mentora** do bairro explica o básico e as **missões** guiam os primeiros passos.

### O dia a dia

- **Relógio:** a loja abre às 8h e fecha às 18h. Há amanhecer, entardecer e noite (com postes e luminárias acesos). Abrir qualquer janela pausa o tempo.
- **Clientes** entram pela porta, olham os produtos, sentam, fazem fila no caixa, pagam (moedas e valor sobem na tela) e vão embora. Quando falta capacidade, alguns vão embora irritados. Curiosos do bairro também passam para dar uma olhada.
- **Você trabalha:** no computador (melhora o produto), no balcão (melhora o atendimento) ou na produção.
- **Computador da empresa:** o sistema de gestão com painel, consultor, mercado, campanhas, vendas, produto e preço, equipe, mapa do Brasil, finanças e conquistas.
- **Desafio do mês:** a partir do 2º mês, uma meta nova (clientes, faturamento, lucro, satisfação ou seguidores) calibrada pelo mês anterior, com prêmio em dinheiro e reputação.
- **Consultor da empresa (fácil e normal):** no painel do computador, analisa os números e simula dezenas de decisões nos próximos 3 meses (campanhas em cada canal, contratações, preço, móveis, ampliação, pausar campanhas ruins, quitar dívidas). Mostra o que é urgente, as melhores oportunidades com o ganho estimado e dicas do dia, cada uma com um botão para agir. Tudo calculado no navegador, sem serviço externo.
- **Fechamento:** às 18h sai o **cupom do caixa**, linha por linha: vendas, mercadoria, salários, aluguel, marketing, impostos e juros, o resultado do dia, as vendas perdidas por falta de capacidade e o resultado do mês até ali. A cada 10 dias o mês fecha com um **relatório educativo**.
- **Dinheiro na mão:** cada venda faz som de moedas, cada gasto aparece como "−R$" subindo do saldo, e o caixa pisca em vermelho quando só cobre poucos dias de despesas. Clicar no saldo abre o **extrato da empresa**: caixa, aplicação, dívidas, fôlego do caixa (quantos dias ele aguenta sem vendas), entradas e saídas do mês e todas as últimas movimentações com o motivo. Os sons podem ser desligados no próprio extrato.

### Crescer

- **Construir:** móveis por categoria (produção, atendimento, equipamentos, decoração) posicionados no piso com prévia verde/vermelha; modo **Organizar** para mover ou vender; **ampliar o espaço** (o cenário cresce) e **decorar** paredes e piso.
- **Contratar:** atendente, vendedor, marketing, desenvolvedor, analista financeiro (juros menores e aplicação rendendo mais), gerente e coordenador de logística (frete mais barato entre estados). Cada funcionário aparece, chega às 8h, vai até um posto livre e trabalha.
- **Marketing:** ações rápidas que acontecem no cenário (publicar conteúdo, gravar vídeo, panfletos na rua, influenciador, feira de negócios) e campanhas mensais em Instagram, TikTok, Google Ads, Facebook, WhatsApp, influenciadores e SEO. Campanhas que dão certo trazem clientes que você vê entrando.
- **Comprar:** ampliar o escritório, conquistar a cidade toda (libera o centro da cidade), abrir unidades em outros bairros, investir em qualidade, lançar produtos, escolher o fornecedor (econômico, padrão ou premium) e ajustar o preço.
- **Mapa do Brasil (tecla 7):** os 27 estados em um mapa por regiões. Filiais no seu estado e na sua região liberam no nível 4; no resto do país, no nível 5. Cada filial traz o mercado da cidade (que cresce com a população), cobra aluguel e equipe local e leva 3 meses para render tudo. Estado novo paga inscrição estadual; região nova, um centro de distribuição; cada estado a mais encarece a logística. Filiais podem ser fechadas, com parte do investimento de volta.
- **Finanças:** aplicação financeira (rende todo mês e cobre o caixa negativo sozinha), seguro empresarial (devolve 60% do prejuízo de eventos ruins), programa de fidelidade (cartão ou clube VIP) e empréstimos com limite que cresce com o nível.
- **Impostos (app Impostos do computador):** o imposto das vendas fica guardado no caixa durante o mês — é dinheiro do fisco. No fechamento abre o **período de declaração**: o jogador confere as vendas registradas, informa o faturamento e paga a guia até o fim do mês seguinte. Não entregar vira **pendência** com multa e juros (conta como dívida, o banco nega empréstimo e a empresa não sobe de fase). Declarar menos do que vendeu pode cair na **fiscalização**, que cobra a diferença com multa de 75% e tira reputação. A alíquota sobe com a receita dos últimos 12 meses (8% → 9,5% → 11,5%) e a tela mostra quanto da guia vai para a União, o estado (ICMS) ou o município (ISS). É um modelo **simplificado e educativo** inspirado no Simples Nacional, não serve para impostos reais; todas as regras ficam em `src/game/taxes.ts` (`TAX_RULES`).
- **Estoque e compras (app Estoque e compras):** o preço de compra das mercadorias oscila mês a mês (safra, combustível, procura) além da inflação. Na **reposição automática** (padrão) o distribuidor local entrega conforme as vendas. Nas **compras planejadas** o jogador escolhe o fornecedor — na própria cidade, na capital do estado ou num polo nacional (mais barato, mas com frete e entrega mais demorada) —, paga no pedido e espera a carga. Sem estoque não há venda; o depósito tem limite e produtos de alimentação estragam parados. As cidades são reais; preços e fornecedores são simulados (`src/game/inventory.ts`).
- **Prefeitura e eleições (app Prefeitura e prédio na cidade):** a cidade da sede tem um governo com 3 políticas que mudam a economia de verdade — procura, aluguel, custo de produção e frete, produtividade, conversão e o ISS (imposto municipal, que só afeta quem presta serviços; comércio paga ICMS ao estado). Obras demoram meses para render e promessas sem orçamento só saem em parte. A cada 12 meses há eleição: 3 meses de campanha com candidatos e partidos **fictícios**, propostas, debate, pesquisas, estimativa do efeito de cada proposta no lucro da empresa, voto do jogador (empresas não doam para campanhas) e apuração. O vencedor toma posse e as políticas dele passam a valer. Nenhum candidato é bom ou ruim por si: os efeitos vêm das regras em `src/game/politics.ts`.
- **Folha e encargos (Equipe):** o custo de cada funcionário aparece dividido em salário, FGTS, provisão de férias + 1/3 e provisão do 13º. O 13º fica guardado no caixa mês a mês e sai de uma vez nos meses 12, 24, 36… — e, por ser dinheiro da equipe, conta como caixa comprometido no limite de falência. No Simples Nacional o INSS patronal já está na guia de impostos (`src/game/labor.ts`).
- **Eventos da cidade:** os eventos econômicos dependem da situação (estoque protege da falta de produto; quem compra de longe sente mais o combustível) e das políticas da prefeitura (governo de obras traz mais obras na rua e bairros novos; incentivo a empresas atrai investimentos).
- **Dívida ativa:** pendência fiscal que fica 2 meses sem pagar é bloqueada pela Justiça direto no caixa da empresa.
- **Mais difícil:** a inflação sobe custos e preços do mercado todo mês, os impostos começam em 8%, os clientes ficam mais exigentes e os concorrentes reagem quando a empresa cresce.
- **Cidade:** saia pela porta para o bairro: banco (empréstimos), gráfica (panfletos), agência criativa, loja de móveis, imobiliária e, mais tarde, centro de eventos, centro empresarial, filiais, outdoor e a torre da empresa. A sede cresce em andares com a empresa.
- **Escritório em 3D:** a loja é em 3D, em terceira pessoa, com as mesmas regras do 2D: fachada de vidro com porta, toldo e letreiro, os móveis do catálogo em 3D, clientes que olham, sentam, fazem fila e pagam, funcionários nos postos, visitantes de eventos, modo construir (fantasma verde ou vermelho na grade) e organizar, trabalho na mesa e no balcão, dia e noite, e a rua com carros e pedestres. As paredes do lado da câmera abaixam, como numa maquete. O espaço cresce a cada ampliação.
- **Elevador:** depois de ampliar para a **Sede própria** (prédio com andares), o catálogo libera o elevador (acessibilidade: +satisfação e +conversão). Clientes sobem aos andares de cima e o jogador pode andar de elevador.
- **Dinheiro realista:** cada cliente que entra na loja paga o valor real de uma compra (preço do produto × itens). As vendas que não cabem na loja chegam em lotes ao longo do dia como **pedidos online, por entrega e nas filiais**, com a quantidade de pedidos e o valor certos. A soma bate com o fechamento do dia.
- **Cidade em 3D:** a rua é em 3D, com câmera em terceira pessoa: avenida com lojas de fachada, calçadas, faixas de pedestres, carros, pedestres, bairros, galpões, serra ao fundo, ciclo de dia e noite (janelas e postes acendem) e chuva. É uma representação **aproximada e fictícia** de uma cidade média do sudeste do Pará. Sem aceleração de vídeo o jogo volta para o 2D; `?modo=2d` ou `?modo=3d` no endereço força um dos dois.

### Eventos

São 30 eventos (concorrente novo, alta dos combustíveis, falta de produto no mercado, grande investimento chegando à região, bairro novo, obra fechando a rua, reajuste de taxa municipal, feira de negócios regional, post viral, crise de custos, fornecedor, investidor-anjo, fiscalização, imprensa, pedido grande, greve dos caminhoneiros, rede rival na sua filial, incentivo fiscal estadual e outros). Um personagem vem até você e conversa; cada escolha tem consequências explicadas.

### Fases da empresa

Pequeno empreendedor → Pequena empresa → Empresa em crescimento → Empresa consolidada → Grande companhia → Império empresarial.

### Vitória e derrota

- **Vitória:** R$ 1 milhão de receita acumulada **e** a fase *Império empresarial* (que pede presença em 5 cidades) **e** presença em 3 estados **e** 4 meses seguidos de lucro. Depois de vencer, dá para continuar no modo livre.
- **Derrota:** caixa abaixo do limite do cheque especial ou dívidas acima do limite (falência).
- **Prazo:** 48 meses.

### Conquistas

66 conquistas em 8 categorias: clientes e vendas, dinheiro e finanças, marketing e marca, equipe, produto e estrutura, expansão pelo Brasil, desafios do mês e lendas.

O **relatório final** mostra o desempenho financeiro, a estratégia de marketing, as principais decisões, a pontuação e a classificação do empreendedor.

## Regras da simulação

As fórmulas estão em [`src/game/simulation.ts`](src/game/simulation.ts) e são **determinísticas**: as vendas dependem de preço, qualidade, reputação, concorrência, demanda, marketing, capacidade, atendimento, móveis e do trabalho do jogador. A economia é calculada por dia útil (10 por mês); a única variação aleatória é uma oscilação de mercado de ±5%, sorteada com a semente da partida.

Os clientes que aparecem no cenário são uma representação visual dessa simulação: no início do expediente o jogo calcula o dia e distribui os compradores pelo horário. Quando você muda algo no meio do dia (campanha, preço, móveis), os próximos clientes são recalculados.

O equilíbrio é verificado por "jogadores automáticos" nos testes ([`src/test/bots.ts`](src/test/bots.ts)): uma estratégia equilibrada vence nos 13 mercados e nas 4 dificuldades (entre 13 e 47 meses), enquanto não fazer nada ou gastar sem planejamento leva à falência, e uma estratégia de iniciante não passa do nível 3.

```bash
BALANCE=/tmp/equilibrio.tsv npx vitest run src/test/balance.report.test.ts
```

## Material da aula

O material de apoio sobre Marketing Digital continua em [`public/aula.html`](public/aula.html) e abre pelo link **Material da aula** na tela inicial.

## Estrutura do código

```
src/
  game/         regras: dados, simulação diária, móveis, missões, eventos, conquistas, pontuação e ações
  world/        motor 2D (Phaser): cenas do escritório e da cidade, personagens, relógio, arte gerada em canvas
  world3d/      mundo 3D (Three.js): escritório e cidade, móveis, pessoas, modelos e texturas gerados no código
  state/        estado compartilhado entre o jogo 2D e a interface, salvamento automático e avisos
  screens/      tela inicial, criação de personagem e empresa, HUD, barra de ferramentas, janelas e relatório final
  components/   componentes visuais (logotipo, gráficos, painéis, modais)
  test/         testes das telas e jogadores automáticos
```

Em desenvolvimento (`npm run dev`), `art-preview.html` mostra toda a arte do jogo e o console expõe `__tycoon.quickStart('alimentacao')` para começar uma partida de teste.

Tecnologias: Phaser 3, Three.js, React, TypeScript, Tailwind CSS, Lucide Icons, Recharts e Vite. Se o navegador não tiver aceleração de vídeo, o jogo desenha com Canvas 2D automaticamente.
