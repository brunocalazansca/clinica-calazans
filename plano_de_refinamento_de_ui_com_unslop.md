# Plano de Refinamento de Frontend (Unslop) — Calazans Medicina e Diagnóstico

Este documento define as diretrizes visuais, restrições técnicas e o roteiro em 4 fases para refinar a interface do frontend (`frontend/`) utilizando a skill **`unslop`** no Google Antigravity.

---

## 1. Direção Visual e Identidade (Obrigatório)

- **Conceito:** Clínica médica moderna, limpa, confiável e de alta legibilidade, guiada pelas **10 Heurísticas de Usabilidade de Nielsen**.
- **Superfícies:** Branco (`#FFFFFF`) para cards/áreas de conteúdo principal e cinza-neutro suave (`#F8FAFC`) para o fundo da aplicação.
- **Cor Primária:** Azul-petróleo (`#0A2F3F`) para ações principais, estados ativos, foco de inputs e cabeçalhos-chave.
- **Cor Secundária:** Dourado institucional (`#9E732A` / `#D4A455`) usado **apenas como acento discreto** (detalhes sutis, divisores finos ou destaques institucionais — nunca em blocos pesados).
- **Semântica de Status (preservar rigorosamente):**
  - **Verde:** Aprovado / Disponível / Finalizado
  - **Âmbar:** Pendente / Em análise / Rascunho / Prioritário
  - **Azul:** Em atendimento / Chamado / Entregue
  - **Vermelho:** Recusado / Urgente / Divergência / Bloqueio de Ultrassom
- **Anti-Slop (o que eliminar):**
  - Sombras pesadas ou difusas demais (preferir bordas sutis de `1px` e elevação mínima).
  - Gradientes artificiais ou excesso de cores competindo por atenção.
  - Cards aninhados dentro de cards sem necessidade.
  - Espaçamentos apertados e tabelas com baixa escaneabilidade.
  - Textos genéricos ou falta de hierarquia tipográfica clara entre títulos, rótulos e valores.

---

## 2. Restrições Técnicas (Não Quebrar)

1. **Escopo estrito:** Alterar arquivos **apenas** dentro de `frontend/src/`. Nunca modificar `backend/` ou `legacy-db-reference/`.
2. **Lógica intacta:** Não alterar regras de negócio, `AuthContext`, serviços Axios (`src/services/`), hooks do TanStack Query, validações Zod, geração de PDF (`jsPDF` / `clinicalDocumentPdf` / `cashPdf`), modo demonstração (`clinic-demo.ts`, `clinicalDemoStore.ts`) nem a configuração de rotas do TanStack Router.
3. **Arquitetura de estilos:**
   - Manter pastas de componentes e rotas em **PascalCase** com `.module.scss` co-localizado.
   - Usar `@use "@/styles/tokens" as *;` nos arquivos `.module.scss`.
   - Respeitar a precedência de `@layer theme, base, components, utilities;` definida em `frontend/index.html`.
4. **Validação obrigatória:** Ao concluir cada fase, executar `npm test` dentro de `frontend/` e garantir que todos os **14 testes do Vitest** continuem passando.

---

## 3. Roteiro de Execução em Fases

> **Ambiente:** Subir o frontend em `http://localhost:5173` (`cd frontend && npm run dev`). O modo demonstração integrado permite inspecionar todas as telas sem depender do backend.

### Fase 1 — Fundação Visual e Shell Global
**Arquivos-alvo:**
- `frontend/src/styles/_tokens.scss`
- `frontend/src/components/ClinicLayout/`
- `frontend/src/routes/Login/`
- `frontend/src/routes/ResetPassword/`

**Mudanças sugeridas:**
- [ ] Revisar escala tipográfica, espaçamentos, raios de borda e tokens de superfície/borda em `_tokens.scss`.
- [ ] Refinar a **Sidebar** (`ClinicLayout`): separação limpa entre os grupos (*Principal*, *Clínico*, *Financeiro*, *Equipe*), estado ativo bem definido em azul-petróleo e colapso/responsividade suaves.
- [ ] Refinar a **Topbar**: alinhamento e hierarquia da busca rápida (`⌘K` / `Ctrl+K`), botão de **PIN rápido**, central de notificações e ajuda.
- [ ] Elevar o visual das telas de **Login** e **Redefinição de Senha**: layout limpo e acolhedor, foco claro nos inputs, botão do Google OAuth bem integrado e feedback visual nítido de erro/carregamento.

---

### Fase 2 — Dashboard e Portal do Paciente
**Arquivos-alvo:**
- `frontend/src/routes/Index/`
- `frontend/src/routes/Module/` (módulo `portal`)

**Mudanças sugeridas:**
- [ ] **Dashboard (`/`):** Destacar os 4 KPIs principais no topo com leitura imediata (faturamento Dinheiro vs. Cartão, exames liberados, atendimentos do dia, equipe em expediente), limpar o ruído visual da série financeira (Semana/Mês) e dar destaque claro ao alerta de cobertura do próximo dia de ultrassom.
- [ ] **Atalhos e listas do Dashboard:** Melhorar escaneabilidade de exames recentes, agenda do dia, vales pendentes e banco de horas.
- [ ] **Portal do Paciente (`/portal`) — Foco Mobile-First:**
  - Garantir layout impecável em telas de celular (onde pacientes costumam abrir laudos).
  - Deixar os cards de **Meus Exames** com busca rápida e botões de **Visualizar** e **Baixar Laudo** óbvios e acessíveis.
  - Tornar a **Agenda dos Médicos** intuitiva para filtrar especialidade/médico e escolher horários livres.

---

### Fase 3 — Workspace Clínico
**Arquivos-alvo:**
- `frontend/src/routes/Queue/`
- `frontend/src/routes/Visits/`
- `frontend/src/routes/ClinicalDocuments/`
- `frontend/src/routes/Protocols/`
- `frontend/src/routes/Reviews/`

**Mudanças sugeridas:**
- [ ] **Fila de Atendimento (`/queue`):** Diferenciação visual imediata das prioridades (`urgente` em vermelho, `prioritario` em âmbar, `normal` neutro), destaque claro para a ação **"Chamar Próximo"** e transição limpa para abrir o prontuário.
- [ ] **Prontuário (`/visits`):** Polir o workspace em **2 colunas** (formulário clínico à esquerda + histórico resumido à direita com abas de Consultas, Exames e Documentos), melhorando o conforto de leitura para uso prolongado pelos médicos e o destaque do modal **"Aplicar Protocolo"**.
- [ ] **Documentos Clínicos (`/clinical-documents`):** Aprimorar o layout dividido entre editor e pré-visualização em tempo real (sem alterar a lógica do `clinicalDocumentPdf`).
- [ ] **Protocolos (`/protocols`):** Melhorar organização de filtros por categoria/especialidade e leitura dos modelos.
- [ ] **Revisões e Correções (`/reviews`):** Deixar o visualizador comparativo **Antes vs. Depois** campo a campo extremamente legível, com destaque claro para o modal de confirmação por **PIN rápido**.

---

### Fase 4 — Operacional, Financeiro e Equipe
**Arquivos-alvo:**
- `frontend/src/routes/Module/` (`agenda`, `pacientes`, `resultados`, `medicos`, `horarios`, `financeiro`, `caixa`, `procedimentos`, `funcionarios`, `ponto`, `horas`, `folgas`, `vales`, `usuarios`)
- Componentes compartilhados em `frontend/src/components/` (tabelas, `DetailSheet`, modais e formulários)

**Mudanças sugeridas:**
- [ ] **Tabelas e `DetailSheet`:** Padronizar densidade, alinhamento numérico (valores monetários e datas com `tabular-nums`), estados vazios (*empty states*) úteis e exibição clara do CPF mascarado com revelação no `DetailSheet`.
- [ ] **Financeiro e Fechamento de Caixa:** Facilitar a conferência entre valores do sistema vs. valores declarados (`Dinheiro` e `Cartão`), destacando divergências em vermelho de forma inequívoca.
- [ ] **Ponto Eletrônico e Banco de Horas:** Clareza visual na sequência obrigatória (`Entrada` → `Saída Almoço` → `Volta Almoço` → `Saída`) e na exibição do saldo de horas.
- [ ] **Calendário de Folgas:** Refinar a leitura mensal preservando e destacando o **aviso proativo em vermelho** nos dias com ultrassom onde a cobertura da recepção cairia para `0`.

---

## 4. Como Executar no Antigravity

1. Crie uma branch isolada antes de iniciar:
   ```bash
   git checkout -b ui/unslop-refinement
   ```
2. Suba o servidor do frontend:
   ```bash
   cd frontend
   npm run dev
   ```
3. No chat do Antigravity, execute **uma fase por vez** referenciando este arquivo:
   > *"Leia o arquivo `unslop_refinement_plan.md` e execute apenas a **Fase 1** usando a skill `unslop`. Ao final, rode `npm test` em `frontend/` e me mostre o resumo das alterações."*
4. Revise visualmente no navegador, faça um `git commit` e avance para a próxima fase.