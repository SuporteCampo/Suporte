# Documentação Técnica — Central de Chamados

**Nível:** Médio (arquitetura, fluxo de dados, principais funções, estilos e pontos de atenção)

**Arquivos documentados:** `index.html`, `style.css`, `codi.js`

## 1. Visão Geral da Arquitetura

A **Central de Chamados** é uma aplicação web *single-page* (SPA) construída em HTML, CSS e JavaScript puro (*vanilla JS*), utilizando **Supabase** como backend (autenticação, banco de dados PostgreSQL, armazenamento de arquivos via Storage e atualizações em tempo real via Realtime).

* **`index.html`**: ponto de entrada da aplicação, carrega dependências e define os contêineres principais do DOM.

* **`style.css`**: define o sistema de design com variáveis CSS, tema claro/escuro automático, layout responsivo e componentes visuais.

* **`codi.js`**: concentra toda a lógica da aplicação — configuração do Supabase, estado global, acesso a dados, renderização dinâmica das telas, relatórios, auditoria, eventos e notificações em tempo real.

## 2. `index.html` — Estrutura Base

O arquivo mantém uma estrutura mínima e semântica, delegando a renderização da interface ao JavaScript.

### 2.1 Cabeçalho (`<head>`)

* **Metadados:** `lang="pt-BR"`, `charset="utf-8"` e `viewport` com `viewport-fit=cover` para melhor adaptação em dispositivos móveis.

* **Identidade:** `<title>` ("Central de Chamados") e favicon em SVG embutido via *data URI*.

* **Dependências:**

  * `style.css` (folha de estilos local).

  * SDK do Supabase (`@supabase/supabase-js@2.45.4`) carregado via CDN (jsDelivr).

### 2.2 Corpo (`<body>`)

* **`<header>`**: barra superior fixa no fluxo contendo o título, o menu `<nav id="nav">` (preenchido dinamicamente) e o indicador `#busy` ("Salvando…").

* **`<div id="warn">`**: faixa de avisos e erros, ocultada pelo atributo `hidden` quando vazia.

* **`<main id="app">`**: contêiner principal onde todas as telas (login, lista, detalhes, usuários, relatórios, auditoria e portal) são renderizadas.

* **`<div id="ov">`**: *overlay* (lightbox) para visualização ampliada de prints/imagens (`.th`), fechado ao clicar.

* **`<script src="codi.js">`**: carregado ao final do `<body>` para garantir que o DOM já exista antes da execução.

## 3. `style.css` — Estilização e Design System

### 3.1 Tokens e Temas (`:root` e Tema Escuro)

O CSS centraliza cores e espaçamentos em *custom properties* (variáveis CSS):

* **Superfícies e texto:** `--bg`, `--card`, `--tx`, `--mut`, `--bd`.

* **Destaques:** `--pri` (cabeçalho), `--acc` (ações e links), `--accbg` (fundos suaves/hover).

* **Status de chamados:** `--s-aberto`, `--s-andamento`, `--s-aguardando`, `--s-resolvido`, `--s-fechado`.

* **Tema escuro automático:** ativado via `@media (prefers-color-scheme: dark)` usando o seletor `:root:not([data-theme="light"])`, ajustando todas as variáveis de cor e `color-scheme: dark`.

### 3.2 Layout e Componentes Principais

* **Cabeçalho e navegação (`header`, `#nav`):** usa Flexbox. `#nav` possui `flex: 1`, e `#nav small` usa `margin-left: auto` para empurrar o e-mail do usuário e o botão "Sair" para o canto direito.

* **Cartões e formulários (`.card`, `.bar`, `.grid`):** layout baseado em Grid (`repeat(auto-fit, minmax(200px, 1fr))`) para formulários responsivos e Flexbox para barras de busca e ações.

* **Botões:** variantes por classe — `.b` (primário), `.g` (secundário/contorno) e `.r` (texto de alerta/exclusão).

* **Listagens e filtros (`.chips`, `.chip`, `.row`, `.pill`, `.pr`):** suporte a filtros em formato de pílulas, truncamento de títulos com reticências (`.t`) e destaque para prioridades `Alta` e `Urgente`.

* **Observações e linha do tempo (`.tl`, `.nt`, `.row-obs`):** exibe histórico vertical com marcadores circulares; `.obs-first` limita a prévia na lista a uma linha, enquanto `.nt p` preserva quebras de linha e quebra palavras longas (`overflow-wrap: anywhere`).

* **Mídia e *overlays* (`.imgs`, `.th`, `#ov`):** miniaturas com `cursor: zoom-in` e modal em tela cheia com `z-index: 50`.

* **Feedback e relatórios (`#toast`, `.stats`, `.bar-row`):** notificação flutuante fixa na base (`z-index: 60`), grade de cartões numéricos e barras horizontais proporcionais para os gráficos da aba de relatórios.

## 4. `codi.js` — Lógica da Aplicação

### 4.1 Configuração, Chaves e Estado Global

* **Supabase:** `SUPA_URL`, `SUPA_KEY`, `BUCKET = "prints"` e criação do cliente `sb`.

* **Chaves opcionais:** `TURNSTILE_SITE_KEY` (ativa/desativa captcha da Cloudflare) e `DEFAULT_EMAIL` / `DEFAULT_PASS` (conta compartilhada opcional).

* **Estado em memória (`S` e variáveis auxiliares):**

  * `S.users`, `S.tickets`, `S.emails`, `S.audit` e `S.author` (persistido em `localStorage`).

  * Controle de navegação e interface: `view`, `sel` (chamado aberto), `form`, `f` (filtros de chamados e período de relatórios), `uf` (filtros/ordenação de usuários), `rowLimit` (paginação local, iniciando em 10).

  * Controle de sessão e fluxo: `sess`, `role` (`"admin"` ou `"usuario"`), `booted`, `loaded`, `busy`, `recoveryMode`, `closing`, `pend` (imagens pendentes) e `uPrintData`.

### 4.2 Utilitários e Tratamento de Erros

* **Formatação e busca:** `normEmail`, `normBusca` (remove acentos), `dt`, `lv`, `fromLv`, `dur`, `pad` (`#0001`), `iso`, `uuid` e `esc` (escape básico de HTML contra XSS).

* **Helpers de DOM e UI:** `$` (atalho para `getElementById`), `pill`, `opts`, `setWarn` e `authMsg` (traduz mensagens de erro comuns do Supabase Auth para português).

### 4.3 Manipulação de Imagens (Prints)

* **`pack(file, cb)`**: lê imagens via `FileReader`, redimensiona em `<canvas>` (máximo de `1280px` no maior lado) e comprime em JPEG com qualidade `0.7`.

* **`addImg`, `pvHtml`, `pvRender`, `attachBox`**: gerenciam anexos de chamados e observações (via seletor de arquivo ou `Ctrl+V`).

* **`setUPrint`, `handleUserPrintFile`**: gerenciam o print/foto associado ao cadastro de máquinas/usuários.

### 4.4 Acesso a Dados e Persistência

* **`chk(r)`**: valida respostas do Supabase, lançando `r.error` caso exista.

* **`fetchAll(tb)`**: realiza paginação automática em lotes de `1000` registros para carregar tabelas completas.

* **`reload()`**:

  1. Consulta o perfil em `perfis` (bloqueia e desloga se `ativo === false`).

  2. Carrega `usuarios`, `chamados`, `observacoes`, `anexos` e `perfis` conforme o papel (`admin` vs. `usuario`).

  3. Gera URLs assinadas (`createSignedUrls` por 3600s) para os anexos e prints do bucket.

  4. Reconstrói os objetos de chamados, ordena observações por data e popula o estado global `S`.

* **`persist(t)`**: insere ou atualiza o chamado, envia a fila de observações (`t._q`) e faz upload das imagens pendentes para o Storage, vinculando os caminhos na tabela `anexos`.

* **`act(fn, rb)`**: encapsula ações assíncronas, impede cliques duplicados via `busy`, exibe `#busy`, captura erros em `#warn` e opcionalmente recarrega os dados (`rb`).

### 4.5 Autenticação, Senha e Captcha

* **Captcha (Turnstile):** `loadTurnstile`, `mountCaptcha`, `capOpt` e `resetCaptcha` são acionados automaticamente quando `TURNSTILE_SITE_KEY` está preenchida.

* **Telas:** `loginView` (login e cadastro, com oferta para atualizar senha caso o e-mail já exista), `updatePassBox` (troca de senha com reautenticação) e `recoveryView` (redefinição via link de recuperação).

### 4.6 Telas e Renderização (`render`)

A função `render()` decide qual visão exibir em `#app` com base em `recoveryMode`, `!sess`, `!loaded`, `role`, `view` e `sel`:

* **Administrador (`role === "admin"`):**

  * `listView` / `ticketForm` / `rows`: busca, chips por status, paginação e abertura de chamados.

  * `detail`: edição de status, prioridade, categoria, técnico, horários, vínculo com máquina cadastrada, exclusão em dois cliques e linha do tempo de observações (com opção de tornar pública ao solicitante).

  * `usersView` / `userRows` / `getFilteredUsers`: cadastro/edição de máquinas e usuários, busca sem acentos, ordenação e visualização de senha via RPC (`ver_senha_maquina`).

  * `emailsView`: gestão de contas, promoção/remoção de admin, ativação/inativação e exclusão (via RPC `admin_excluir_conta`).

  * `reportsView`: métricas por período, gráficos de barras (`barCard`) e exportação via `exportCsv` (com proteção contra *CSV injection* em `csvCell`) e `exportJson` (sem senhas e sem prints).

  * `auditView`: exibe os últimos 300 registros da tabela `auditoria`.

* **Usuário comum (`role !== "admin"`):**

  * `portalView`: abertura de novos chamados e lista "Meus chamados".

  * `portalDetail`: exibe apenas o resumo do chamado e as observações marcadas como públicas (`pub`).

### 4.7 Encerramento e Controle de Horários

* **`closePanel`, `doClose`**: impedem marcar um chamado como `Resolvido` ou `Fechado` sem informar início e término válidos (término após início e não no futuro).

* **`timeChange`**: valida e registra ajustes manuais de início/término no histórico do chamado.

### 4.8 Tempo Real e Notificações

* **`startRealtime` / `stopRealtime`**: assinam mudanças nas tabelas `chamados` e `observacoes` via `sb.channel("chamados-rt")`.

* **`notifyNew`**: exibe `toast`, toca aviso sonoro (`beep`), atualiza o contador no título da aba e dispara notificação do navegador (`Notification`) se permitida.

* **`syncSoon` / `silentReload`**: evitam interromper o usuário checando `userBusy()` (campos focados, formulários ou anexos pendentes). Há também um *polling* de segurança a cada `60s`.

### 4.9 Delegação de Eventos e Inicialização

* **Eventos globais no `document`:**

  * `click`: centraliza todas as ações via atributo `data-a` (login, logout, navegação, CRUD de chamados/usuários/contas, exportações, troca de senha e controle de modais) além do zoom de imagens (`.th`).

  * `change`: trata alterações de status/prioridade/categoria, vínculo de máquina, datas de relatório, upload de arquivos (`#fi`, `#ufi`), horários, técnico e ordenação de usuários.

  * `input`: filtros instantâneos de busca (`#q` e `#uq`).

  * `keydown`: permite submeter login/cadastro com `Enter`.

  * `paste`: permite colar imagens (`Ctrl+V`) tanto no print do usuário quanto nos anexos do chamado.

* **Inicialização (`boot` e Auth):** escuta `sb.auth.onAuthStateChange` (`PASSWORD_RECOVERY`, `SIGNED_OUT`, `SIGNED_IN`), recupera a sessão inicial com `getSession()`, carrega os dados e inicia o Realtime para administradores.

## 5. Pontos de Atenção e Próximos Passos Recomendados

1. **Segurança no backend (Supabase):** como `SUPA_URL` e `SUPA_KEY` ficam no cliente, garanta que as políticas **RLS (Row Level Security)** das tabelas (`chamados`, `observacoes`, `usuarios`, `perfis`, `anexos`, `auditoria`) e do bucket `prints` restrinjam corretamente o acesso por papel (`admin` vs. `usuario`).

2. **Modularização futura:** caso o `codi.js` continue crescendo, vale separá-lo em módulos ES (`api.js`, `views.js`, `reports.js`, `events.js`) para facilitar a manutenção.