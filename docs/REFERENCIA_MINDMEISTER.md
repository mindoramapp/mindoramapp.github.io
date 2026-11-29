# Referência: MindMeister (explorado em 22/11/2026)

Explorado numa conta gratuita, com um mapa de teste criado e depois movido para a lixeira.
Serve de **referência de uso e de clima visual**, não para copiar marca, ícones ou textos.

## Facilidade de uso: o que eles fazem

| Padrão                                 | Como é                                                                                                                                                                                                                   | No Mindora hoje                                      |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------- |
| **Dica ao lado do tópico selecionado** | Duas etiquetas discretas ao lado do tópico: `Tab` "para criar tópico filho" e `Enter` "para criar tópico irmão"                                                                                                          | Tour de 3 passos e dicas contextuais, uma por visita |
| **Barra de contexto acima do tópico**  | Uma fileira de ícones sobre o tópico selecionado: IA, estilo, texto, imagem, anexo, link, conexão, comentário e "⋯"                                                                                                      | Painel Propriedades à direita e clique direito       |
| **"+" só onde faz sentido**            | Um "+" azul à direita (filho) e outro embaixo (irmão), só no tópico selecionado                                                                                                                                          | "+" nos 4 lados ao passar o mouse                    |
| **Tela livre, barras nos cantos**      | Topo esquerdo: menu, nome, salvamento, aparência, busca. Topo direito: desfazer/refazer/versões, exportar, apresentar, compartilhar. Base direita: vista e zoom                                                          | Barra única centralizada no topo                     |
| **Vistas**                             | "Vista do mapa", "Esboço" (lista) e "Modo Foco" na base direita                                                                                                                                                          | Árvore / Grafo                                       |
| **Aparência**                          | Painel à esquerda: Layout (Mapa mental, Organograma, Lista) e 16 temas com miniatura                                                                                                                                     | Painel com temas, formato das linhas e do mapa       |
| **Estilo do tópico**                   | Pop-up com abas Forma / Borda / Linha, cores do tema, 5 formas (linha, retângulo, arredondado, pílula, nuvem) e "Mostrar como limite"                                                                                    | Aba Balão em Aparência                               |
| **Menu ⋯ do tópico**                   | Filho, irmão, desanexar, criar tarefa, nota, recortar/copiar/colar, colar estilo, alinhamento automático, exibir ramo como…, criar como novo mapa, copiar link do tópico, apagar — **com o atalho ao lado de cada item** | Menu de contexto sem atalhos na maioria dos itens    |
| **Recolher**                           | Bolinha vazada sobre a linha, na saída do ramo                                                                                                                                                                           | Seta dentro do tópico (feito em 19/11)               |
| **Padrão do mapa**                     | Ramos **dos dois lados** da ideia central                                                                                                                                                                                | Um lado (direita)                                    |
| **Início**                             | "O que você quer criar?" com campo de IA e sugestões em pílulas                                                                                                                                                          | "Novo mapa" com modelos                              |

## Tema claro: medidas reais (CSS computado)

| Elemento           | MindMeister                                                                        | Mindora (claro)                               |
| ------------------ | ---------------------------------------------------------------------------------- | --------------------------------------------- |
| Fundo do mapa      | `#FFFFFF`, sem pontos                                                              | `#f3f6fa` com pontos                          |
| Texto do mapa      | `#3D474D` (cinza-ardósia, nunca preto)                                             | `oklch(0.22 0.018 255)` (quase preto)         |
| Texto da interface | `#1F1E30`                                                                          | igual ao do mapa                              |
| Texto secundário   | `#8A8AAB` (cinza-lavanda)                                                          | `oklch(0.46 0.03 255)` (cinza-azulado escuro) |
| Superfície suave   | `#F9F9FF`; hover/ativo `#EFEFFA`                                                   | `oklch(0.96 0.008 250)`                       |
| Borda              | fio de 1 px `rgba(184,184,219,0.24)` (quase invisível)                             | `oklch(0.875 0.012 252)` (visível)            |
| Sombra das barras  | `0 1px 2px rgba(0,0,0,.06), 0 4px 12px -2px rgba(0,0,0,.10)`                       | `0 16px 44px -26px …/0.34`                    |
| Raio               | barras 16 px, botões 8 px, pílulas 9999 px                                         | 12 px                                         |
| Cor de ação        | `#1891FF`                                                                          | `oklch(0.58 0.17 258)`                        |
| Fonte              | Figtree (400/500/600/700)                                                          | sistema + Space Grotesk nos títulos           |
| Ideia central      | texto 26 px, peso 700, **sem caixa**                                               | balão com gradiente                           |
| Tópicos            | texto 19 px, peso 400, **sem caixa**, apoiado no fim da linha                      | balão branco com borda e sombra               |
| Linhas             | 4 px, pontas arredondadas, **uma cor por ramo** (`#4070FF`, `#A179F2`, `#F7578C`…) | 1 cor para todas                              |
| Seleção            | contorno azul arredondado, sem sombra                                              | anel azul                                     |

**Resumo da "suavidade":** branco puro, quase nenhuma borda visível (fios lavanda bem
transparentes), sombras curtas e leves, texto cinza-ardósia em vez de preto e cor só onde
informa (os ramos). Os tópicos não têm caixa, então o mapa parece desenhado, não montado com
cartões.

## Proposta para o Mindora

1. **Tema claro da interface** (tokens em `src/styles.css`): fundo branco, bordas em fio lavanda
   transparente, sombras curtas, texto secundário lavanda, superfícies `#F9F9FF`.
2. **Novo tema de mapa "Suave"**, padrão para mapas novos no tema claro: canvas branco sem
   pontos, ideia central em texto forte, tópicos sem caixa, linhas de 3–4 px com uma cor por ramo.
   Os mapas que já existem continuam como estão (o "Padrão" atual segue disponível).
3. **Facilidade de uso**: dica `Tab` / `Enter` ao lado do tópico selecionado (nos primeiros
   mapas), atalhos no menu de contexto e mapas novos com **Dois lados** por padrão.
4. Depois: barra de contexto acima do tópico e vista Esboço (Fase 2 do plano).

## O que foi aplicado (22/11/2026)

- **Interface clara**: fundo `oklch(0.985 0.004 285)`, texto `oklch(0.25 0.03 285)`, secundário
  lavanda `oklch(0.52 0.045 285)` (mais escuro que o do MindMeister, para manter contraste AA),
  bordas `oklch(0.9 0.018 285)` e sombra curta `0 1px 2px …, 0 4px 12px -2px …`.
- **Tema de mapa "Suave"** (`src/features/editor/themes.ts`): canvas branco no claro (segue o app
  no escuro), sem pontos, tópicos só texto em `#3d474d`, ideia central em 22 px negrito, linhas
  curvas de 3,5 px com pontas arredondadas e uma cor por ramo; conexões livres mais finas.
  Os mapas que já existem continuam no "Padrão" até alguém escolher o Suave.
- **Mapas novos** (`withNewMapStyle` em `src/store/maps.ts`): tema Suave, curvas e ramos dos
  dois lados.
- **Dicas**: com menos de 8 tópicos, o tópico selecionado mostra "Tab cria um tópico filho ·
  Enter cria um tópico irmão" (só com mouse); o menu de contexto mostra os atalhos.

## Segunda exploração (29/11/2026): início, telas e como eles vendem

Conta gratuita, com perfil "Educação" escolhido na tela de boas-vindas. Um mapa de teste foi
criado e mandado para a lixeira no fim; a conta voltou a 0 de 3 mapas.

### Tela inicial (`/app/home`)

- Barra de cima só com a marca à esquerda e o avatar à direita. Não há menu lateral.
- **Saudação grande**: "Olá, Gabriel!" (48 px, peso 700) e, embaixo, "O que você quer criar?"
  (20 px, peso 500, lavanda `#8A8AAB`).
- **Caixa de criação**: campo grande (638 × 148 px) para descrever o mapa ou enviar um documento
  (IA), com "+" para anexar e uma seta para enviar. Embaixo, **pílulas de sugestão** (fundo
  `#F9F9FF`, fio lavanda): "Ter ideias", "Planejar um roadmap"…
- Uma linha com "**ou retome exatamente de onde parou.**" separa a criação da biblioteca.
- **Minha biblioteca** (24 px, peso 600): lupa, alternância grade/lista e botão azul "+ Novo"
  (36 px, raio 8). Abas com ícone: Recentes, Favoritos, Mapas mentais, Quadros brancos,
  Compartilhados comigo, Publicados e Lixeira (esta com o selo de plano pago).
- **Lista** (padrão): colunas Nome, Dono, Acesso, Modificado, caixa de seleção e "⋯" por linha.
  **Grade**: cartões com a miniatura do mapa, o nome, o avatar e a data.
- Fundo com pontilhado suave no alto e um brilho lavanda no canto.
- "+ Novo" abre: Novo mapa mental, Novo quadro branco, A partir de modelos, Importar e Importar
  diagrama Mermaid.
- **Galeria de modelos** ("Começar"): categorias à esquerda (Destaque, Gerenciamento de projetos,
  Negócios e metas, Educação e Notas, Recursos Humanos, Brainstorming, Marketing, Layout), busca
  no alto, cartões com miniatura. Ao passar o mouse aparecem "Visualizar" e "Usar modelo".
  "Visualizar" abre o modelo de verdade, navegável, com setas para o anterior e o próximo, uma
  descrição e "Usar modelo". Os modelos de Educação são: Cornell, Preparação para prova, Plano de
  aula, 7 E's, Redação de 5 parágrafos, Ementa e Ata de reunião.

### Editor (o que não estava na primeira exploração)

- Menu "⋯" do mapa: Duplicar, Ajuda (Atalhos do teclado, Central de ajuda, Contate-nos),
  Novidades e Mover para a lixeira.
- **Atalhos do teclado**: janela em duas colunas, por grupos (Geral, Formate e edite, Mova e
  reorganize, Navegue e selecione, Corte e cole, Editor de mapas), com as teclas desenhadas como
  teclas.
- **Vistas** (canto de baixo): Vista do mapa, **Esboço** (o mapa vira um documento com títulos,
  marcadores e setas para recolher, com dicas "Enter para criar tópicos" e "Shift+Tab para
  remover o recuo") e **Modo Foco**.
- **Mostrar detalhe**: um controle deslizante que mostra o mapa até o nível 1, 2, 3…
- **Versões**: painel à direita com a linha do tempo das alterações.
- **Apresentar**: cada tópico vira um slide; a câmera dá zoom de tópico em tópico (← → e Esc).
- **Busca**: substitui a barra do canto, com filtros Todos, Tópicos, Comentários e Notas.
- **Compartilhar**: convite por e-mail e link com níveis de acesso; o botão ao lado abre
  configurações, liga ou desliga o link e "Publicar no Universo".
- Estilo do texto: quatro estilos prontos ("Abc"), negrito, itálico, tamanhos e cores do tema.

### Como eles levam o usuário a assinar

1. **Logo depois do cadastro**, uma janela "Amplie sua experiência com mapas mentais" lista o que o
   plano pago dá (mapas ilimitados, anexos e imagens, imprimir e exportar, versões antigas,
   restaurar mapas excluídos) com "Faça upgrade agora" e "Comparar planos".
2. **Faixa fixa na biblioteca**: "Faça upgrade agora para obter mapas mentais ilimitados", com uma
   barra em 3 partes ("0 de 3 mapas mentais gratuitos usados") e o botão "Faça upgrade agora".
3. **Botão sempre visível no editor**: a pílula "Faça upgrade agora" fica ao lado do nome do mapa.
4. **Recursos pagos à mostra, mas trancados**: Lixeira, Exportar, Imprimir, Exportar apresentação,
   Cores personalizadas e Versões aparecem nos menus com um selo; clicar abre direto o checkout.
5. **Aversão à perda**: ao mandar um mapa para a lixeira, o aviso diz que ele só volta assinando.
6. **Limite simples de entender**: 3 mapas no grátis. O resto do editor é liberado, então a pessoa
   se apega antes de bater no limite.
7. **Página de preços**: três planos (Personal US$ 3,50, Pro US$ 6, Business US$ 12 por mês),
   anual com "economize até 22%", o do meio destacado com uma faixa, tabela completa de recursos e
   perguntas frequentes (inclusive desconto para estudantes).

### O que o Mindora tinha (29/11)

Planos prontos (Free com 5 mapas, Estudante R$ 9,90, semestral R$ 49,90 e Pro R$ 19,90) e Pix, mas
o convite para assinar quase não aparecia: um selo pequeno de uso, um aviso rápido (toast) ao bater
no limite e o item "Planos" no menu da conta.
