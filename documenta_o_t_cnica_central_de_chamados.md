# Documentação Técnica — Central de Chamados

## 1. Visão Geral
A **Central de Chamados** é uma aplicação web de suporte técnico integrada ao **Supabase** (Auth, PostgreSQL/RPC, Storage e Realtime). O sistema atende dois tipos de acesso:
- **Administrador (`role === "admin"`):** gerencia chamados, usuários/máquinas, contas e permissões, relatórios, exportações e histórico de auditoria, além de receber atualizações em tempo real.
- **Usuário / Conta compartilhada (`role !== "admin"`):** abre chamados, acompanha respostas públicas em chamados vinculados ou visualiza os chamados registrados localmente no navegador quando usa a conta compartilhada (`DEFAULT_EMAIL`).

---

## 2. Configuração e Identificação do Dispositivo
No topo do `codi.js`, ficam os parâmetros principais:
- `SUPA_URL`, `SUPA_KEY` e `BUCKET` (`prints`): conexão com o projeto Supabase e bucket de armazenamento de imagens.
- `TURNSTILE_SITE_KEY`: chave opcional do Cloudflare Turnstile para login, cadastro e recuperação de senha.
- `DEFAULT_EMAIL` e `DEFAULT_PASS`: credenciais da conta compartilhada para abertura rápida de chamados.
- `DEVICE_ID`: identificador persistido em `localStorage` (`chamados_device`), enviado ao RPC `abrir_chamado` para controle de abertura por dispositivo.

---

## 3. Autenticação, Perfis e Fluxo de Inicialização
1. **Sessão e recuperação de senha:** `sb.auth.getSession()` e `sb.auth.onAuthStateChange` controlam sessão ativa, logout e o modo `PASSWORD_RECOVERY`.
2. **Validação de perfil (`reload()`):** consulta `perfis` (`papel`, `ativo`) para o usuário autenticado. Se `ativo === false`, encerra a sessão local e exibe aviso de conta inativa.
3. **Carregamento paralelo e colunas seletivas:** após definir `role`, o `reload()` executa `fetchAll` em paralelo via `Promise.all` passando apenas as colunas necessárias (`COLS_CHAMADOS`, `COLS_OBS`, `COLS_USERS`, `COLS_ANEXOS`, `COLS_PERFIS`), evitando `SELECT *` e reduzindo o efeito cascata na rede. Para administradores, também gera URLs assinadas (`createSignedUrls`, validade de 3600s) para anexos e prints de usuários.

---

## 4. Chamados, Observações e Validação Local (`chamados_locais`)
- **Abertura de chamados:**
  - Usuários não-admin utilizam o RPC `abrir_chamado` e podem inserir observações/anexos.
  - Administradores inserem diretamente na tabela `chamados`, gerenciam status, prioridade, categoria, técnico, vínculo com máquina e horários de início/término (obrigatórios para encerrar em `Resolvido` ou `Fechado`).
- **Conta compartilhada e `chamados_locais`:**
  - Ao abrir um chamado na conta compartilhada (`isShared()`), o item é salvo em `localStorage` (`chamados_locais`) com `id`, `n` (número), `t` (título) e `d` (data de criação).
  - **Validação sem pesar a abertura:** `scheduleLocalValidation()` executa `validateLocalTickets()` de forma assíncrona após a renderização (e em `focus` ou clique em `↻`), respeitando intervalo mínimo de 15 segundos entre verificações automáticas (exceto quando forçado).
  - A validação consulta apenas os `id` e `num` presentes na lista local (`select("id,num,titulo,criado_em")`) e confere `isLocalItemValid()` (identificadores, título e proximidade da data de criação), removendo itens inválidos ou excluídos do banco e atualizando `#shared_list_box` quando houver mudança.

---

## 5. Usuários/Máquinas, Contas, Relatórios e Auditoria
- **Usuários e máquinas:** cadastro e edição de dados do computador e do usuário, upload/remoção de print no Storage e armazenamento/consulta de senhas via RPCs (`salvar_senha_maquina`, `ver_senha_maquina`, `salvar_senha_email`, `ver_senha_email`).
- **Contas (`perfis`):** promoção/remoção de `admin`, ativação/inativação e exclusão via RPC `admin_excluir_conta` (quando não há chamados vinculados).
- **Relatórios e exportação:** indicadores por período (abertos, encerrados, tempo médio de atendimento, urgentes em aberto) e agrupamentos por categoria, departamento, prioridade, técnico e mês, com exportação em **CSV** e **JSON**.
- **Histórico (`auditoria`):** exibe as últimas 300 ações registradas no banco para administradores.