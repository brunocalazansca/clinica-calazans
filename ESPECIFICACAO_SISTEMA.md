# Calazans Medicina e Diagnóstico — Especificação Funcional e Técnica do Sistema

## 1. Visão Geral

O **Calazans Medicina e Diagnóstico** é um sistema completo de gestão clínica, operacional, financeira e de atendimento médico, com portal seguro dedicado para pacientes.

A aplicação foi estruturada em arquitetura desacoplada **SPA React + API REST Laravel**, projetada para conectar recepção, corpo clínico, gestão administrativa e pacientes em um fluxo único, auditável e com interface limpa baseada nas **10 Heurísticas de Usabilidade de Nielsen**.

### Identidade Visual
- **Marca:** Calazans Medicina e Diagnóstico
- **Superfícies principais:** Branco (`#FFFFFF`) e cinza-neutro suave (`#F8FAFC`)
- **Cor de destaque principal (botões, bordas de campos e elementos ativos):** Azul-petróleo (`#0A2F3F`)
- **Cor secundária discreta:** Dourado institucional (`#9E732A` / `#D4A455`)
- **Semântica de status:** Verde (Aprovado / Disponível / Finalizado), Âmbar (Pendente / Em análise / Rascunho / Prioritário), Azul (Em atendimento / Chamado / Entregue) e Vermelho (Recusado / Urgente / Divergência / Bloqueio de Ultrassom)

---

## 2. Stack Tecnológica e Estrutura do Repositório

```text
calazans-care-compass/
├── backend/                  # API REST em Laravel 13 (PHP 8.3+)
│   ├── app/
│   │   ├── Http/
│   │   │   ├── Controllers/Api/
│   │   │   ├── Requests/
│   │   │   └── Resources/
│   │   ├── Models/
│   │   ├── Providers/RepositoryServiceProvider.php
│   │   ├── Repositories/
│   │   │   └── Contracts/
│   │   ├── Services/
│   │   └── Support/ApiResponse.php
│   ├── config/
│   ├── database/
│   │   ├── migrations/
│   │   └── seeders/
│   ├── routes/api.php
│   └── tests/Feature/
├── frontend/                 # SPA em React 19 + TypeScript + Vite 8
│   ├── public/               # Logo e favicon da clínica
│   └── src/
│       ├── components/       # 29 componentes em pastas PascalCase + .module.scss
│       ├── contexts/         # AuthContext
│       ├── lib/              # Regras de negócio, máscaras, PDF (jsPDF), query helpers
│       ├── routes/           # 10 rotas em pastas PascalCase + .module.scss
│       ├── services/         # Instância Axios e serviços da API + demo store
│       ├── styles/           # _tokens.scss compartilhado
│       └── test/             # Testes automatizados com Vitest
└── legacy-db-reference/      # Schema SQL e migrations antigas mantidos apenas como referência
```

### Tecnologias — Backend (`backend/`)
- **Framework:** Laravel `^13.17` (PHP `^8.3`, testado em PHP `8.4`)
- **Banco de Dados:** PostgreSQL (compatível com Supabase Pooler `pgsql`)
- **Autenticação:** `laravel/sanctum` `^4.5` (API Bearer Token) + `laravel/socialite` `^5.33` (Google OAuth)
- **Controle de Perfis (RBAC):** `spatie/laravel-permission` `^8.6`
- **Armazenamento de Laudos:** `league/flysystem-aws-s3-v3` `^3.35` (bucket privado `exam-results` compatível com S3 / Supabase Storage)
- **PDF no Backend:** `barryvdh/laravel-dompdf` `^3.1`
- **Padrão Arquitetural:** Controller → FormRequest → Service → Repository (Interface + Eloquent) → Model → Resource, com respostas padronizadas via `App\Support\ApiResponse`
- **Testes:** PHPUnit `^12.5`

### Tecnologias — Frontend (`frontend/`)
- **Core:** React `19`, TypeScript `5.8`, Vite `8`
- **Roteamento:** TanStack Router (`@tanstack/react-router` + `@tanstack/router-plugin` com `virtualRouteConfig`)
- **Estado Assíncrono e HTTP:** TanStack Query `^5` + Axios (`src/services/api.ts`)
- **Estilização:** SCSS Modules (`.module.scss` co-localizados em PascalCase com `@use "@/styles/tokens" as *;`) + Tailwind CSS v4 + Radix UI (`shadcn/ui`) + Framer Motion
- **Validação e Formulários:** Zod + React Hook Form
- **PDF no Frontend:** `jspdf` + `jspdf-autotable`
- **Notificações:** Sonner (`Toaster`)
- **Testes:** Vitest `^4.1` + Testing Library

---

## 3. Perfis de Acesso e Permissões (RBAC)

O sistema possui 4 perfis principais gerenciados pelo `spatie/laravel-permission` (`RoleSeeder`):

| Perfil | Escopo de Acesso |
| :--- | :--- |
| **`admin`** | Acesso integral a todos os módulos, ajustes manuais de ponto, aprovação/recusa de folgas e vales, exclusão de cadastros, gestão de usuários e auditoria. |
| **`recepcao`** | Dashboard, Agenda, Pacientes, Exames/Laudos, Médicos/Horários, Fila de Atendimento, Prontuários, Documentos Clínicos, Protocolos, Revisões/Correções, Financeiro/Caixa, Catálogo de Exames, Ponto próprio, solicitação de Folgas e Vales. |
| **`medico`** | Agenda, Exames/Laudos, Horários, Fila de Atendimento, Prontuários, Histórico Clínico do Paciente, Receituário/Documentos Clínicos, Protocolos Clínicos e Revisões/Correções. |
| **`paciente`** | Acesso restrito ao **Portal do Paciente** (visualização/download privado apenas dos próprios exames liberados) e consulta/solicitação na Agenda dos Médicos. Bloqueado de todos os módulos internos e do grupo **Clínico**. |

---

## 4. Módulos e Regras de Negócio

### 4.1 Autenticação, PIN Rápido e Recuperação de Senha
- Cadastro público (`POST /api/auth/register`) atribui **exclusivamente** o perfil `paciente` para impedir escalação de privilégio.
- Login via e-mail/senha (`POST /api/auth/login`) com emissão de token Sanctum Bearer e login via Google OAuth (`GET /api/auth/google` e `/callback`).
- **PIN Rápido:** Campo `quick_pin_hash` em `users` (armazenado com `Hash::make`, oculto nas serializações). Permite configurar (`POST /api/auth/pin/setup`) e validar (`POST /api/auth/pin/verify`) um PIN numérico de 4 a 6 dígitos para confirmar ações rápidas na recepção e retificações auditadas.
- **Recuperação de Senha:** Fluxo completo via `POST /api/auth/forgot-password` (gera token com hash na tabela `password_reset_tokens` com validade de 60 minutos) e `POST /api/auth/reset-password` (redefine a senha e revoga tokens ativos).

### 4.2 Dashboard da Clínica
- Endpoint `GET /api/dashboard/metrics` (restrito a `admin` e `recepcao`).
- Retorna até 4 indicadores principais (KPIs) no topo: faturamento diário (Dinheiro vs. Cartão), exames liberados hoje, atendimentos do dia e equipe em expediente.
- Inclui série financeira (Semana / Mês), atalhos rápidos da recepção, lista de exames recentes, agenda do dia, alerta de cobertura do próximo dia de ultrassom, total de vales pendentes no mês e saldos de banco de horas.

### 4.3 Pacientes
- CRUD completo (`full_name`, `cpf` único, `birth_date`, `phone`, `email`, vínculo opcional com `user_id`).
- Máscara parcial de CPF nas listagens (`DetailSheet` exibe o CPF completo sob demanda).
- Endpoint dedicado de histórico clínico consolidado: `GET /api/patients/{patient}/clinical-history` (retorna dados do paciente, consultas/prontuários, documentos emitidos e resultados de exames).

### 4.4 Médicos, Grade de Horários e Agendamentos
- CRUD de médicos (`full_name`, `crm`, `specialty`, `active`, vínculo opcional `user_id`).
- CRUD de grade de atendimento (`doctor_schedules`) suportando dia recorrente da semana (`day_of_week`) ou data específica (`specific_date`), janela (`start_time`–`end_time`), `service_type`, `slot_duration_minutes` e flag crítica `has_ultrasound`.
- Consulta de horários livres (`GET /api/schedules/available-slots`) cruzando grade ativa e agendamentos não cancelados.
- CRUD de agendamentos (`appointments`) com status `Solicitado`, `Confirmado`, `Em atendimento`, `Concluído` e `Cancelado`.

### 4.5 Exames e Laudos (Storage Privado S3)
- Categorias suportadas: `Laboratorial`, `Ultrassom`, `Endoscopia`, `Colonoscopia`.
- Status: `Em análise`, `Disponível`, `Entregue`.
- Upload de arquivos (`PDF`, `JPG`, `PNG`) armazenados exclusivamente no disco privado `s3` (`exam-results`).
- **Regra de segurança no `ExamResultService`:**
  - Pacientes só conseguem listar e abrir exames vinculados ao próprio cadastro e já liberados (`Disponível` ou `Entregue`).
  - Ao abrir (`GET /api/exams/{exam}/open`), o backend registra auditoria de acesso (`viewed_at`, `delivered_at`, `downloaded_at`) e retorna uma **URL assinada temporária válida por 60 segundos**.

### 4.6 Financeiro, Catálogo de Exames e Fechamento de Caixa
- **Catálogo de Exames (`exam_catalog`):** Categorias financeiras (`Laboratorial`, `Clínico`, `Imagem`) e preços separados para `Dinheiro` (`price_cash`) e `Cartão` (`price_card`).
- **Lançamentos (`financial_transactions`):** O valor (`amount`) e a categoria financeira são preenchidos **estritamente no backend** a partir do catálogo e da forma de pagamento selecionada — o valor enviado pelo navegador nunca é confiado. Lançamentos em datas já fechadas no caixa são bloqueados com erro `422`.
- **Fechamento de Caixa (`cash_closings`):**
  - Calcula no servidor os totais do dia por forma de pagamento (`Dinheiro` e `Cartão`) e por categoria (`Laboratorial`, `Clínico`, `Imagem`).
  - Recebe `declared_cash` e `declared_card`, calcula divergências e grava automaticamente `closed_by_user_id` e `closed_by_name` a partir do usuário autenticado.
  - Endpoint `GET /api/finance/cash-closings/{closing}/report` fornece os dados estruturados completos para o relatório em PDF (`cashPdf` via `jsPDF` + `jspdf-autotable` ou DomPDF).

### 4.7 Funcionários, Ponto Eletrônico e Banco de Horas
- CRUD de funcionários (`employees`) com `base_salary`, `daily_hours_target` (`8`), `expected_lunch_out` (padrão `12:00`), `expected_clock_out` (padrão `18:00`), `department` e `hire_date`.
- Registro sequencial obrigatório de ponto (`clock_in` → `lunch_out` → `lunch_in` → `clock_out`) em `POST /api/time-tracking/punch`.
- Ajuste manual de marcações (`POST /api/time-tracking/adjust`) permitido **exclusivamente para `admin`**, com justificativa obrigatória.
- **Regra do Banco de Horas (`TimeTrackingService`):**
  - Jornada base de 8 horas diárias.
  - **`clock_in` é completamente desconsiderado** no cálculo de horas extras.
  - `overtime_minutes` soma **apenas** os minutos positivos excedentes após `expected_lunch_out` (saída para almoço) + minutos positivos excedentes após `expected_clock_out` (saída final).
  - O saldo líquido subtrai 480 minutos (8h) para cada folga aprovada com `deduct_from_overtime = true`.

### 4.8 Escala de Folgas com Regra de Cobertura de Ultrassom
- Calendário mensal de cobertura (`GET /api/days-off/calendar`) indicando dias com ultrassom e quantas recepcionistas ativas permanecerão em expediente.
- **Regra crítica no `DayOffService`:** Ao agendar ou aprovar folga em uma data com atendimento ativo de `has_ultrasound = true`, o sistema verifica quantas funcionárias ativas do departamento `Recepção` permanecerão trabalhando; **bloqueia com HTTP `422`** caso a cobertura caia para `0`.
- No frontend, o calendário exibe aviso proativo visual em vermelho *antes* do clique nos dias bloqueados.
- Quando `deduct_from_overtime = true`, exige saldo mínimo de 480 minutos (8h) no banco de horas e abate 8h automaticamente na aprovação.

### 4.9 Vales e Adiantamentos Salariais
- Solicitação, listagem, aprovação (`Aprovado`), recusa (`Recusado`) e marcação como `Descontado na Folha`.
- Resumo mensal (`GET /api/salary-advances/summary`) totalizado por status e por funcionário comparado ao `base_salary`.

### 4.10 Fila de Atendimento (`/queue`)
- Tabela `queue_entries` com tipos (`consulta`, `ultrassom`, `endoscopia`, `colonoscopia`, `laboratorial`), prioridades (`urgente`, `prioritario`, `normal`) e status (`aguardando`, `chamado`, `em_atendimento`, `finalizado`, `ausente`).
- Ordenação automática priorizando `urgente` > `prioritario` > `normal` e ordem de chegada (`created_at`).
- Ação `POST /api/queue/call-next` chama automaticamente o próximo paciente prioritário aguardando.
- Registro automático de timestamps (`called_at`, `started_at`, `finished_at`) e botão direto para abrir o prontuário vinculado à entrada da fila.

### 4.11 Prontuário e Atendimento Clínico (`/visits`)
- Tabela `clinical_visits` (`visit_date`, `chief_complaint`, `anamnesis`, `physical_exam`, `diagnosis`, `conduct`, `status`: `rascunho`, `finalizado`, `em_revisao`).
- Integração automática com `queue_entry_id`: ao abrir ou finalizar o atendimento, atualiza o status correspondente na fila.
- **Imutabilidade após finalização:** Atendimentos com status `finalizado` bloqueiam edição/exclusão direta (`422`), exigindo retificação auditada no módulo de Correções.
- No frontend, workspace em **2 colunas**: formulário clínico à esquerda (com modal **"Aplicar Protocolo"**) e histórico clínico resumido do paciente à direita (abas de Consultas, Exames e Documentos).

### 4.12 Protocolos Clínicos (`/protocols`)
- CRUD completo de modelos padronizados (`clinical_protocols`) nas categorias `consulta`, `ultrassom`, `endoscopia`, `colonoscopia`, `receituario` e `atestado`, com especialidade, texto modelo e controle de ativação (`active`).
- Reutilizáveis tanto na tela de Prontuário quanto no editor de Receituário e Documentos.

### 4.13 Documentos Clínicos e Receituário (`/clinical-documents`)
- Tabela `clinical_documents` com tipos `receituario`, `atestado`, `laudo`, `encaminhamento` e `solicitacao_exame`, `pdf_settings` (JSON) e `issued_at`.
- Criação livre ou a partir de `protocol_id` (preenchendo título e conteúdo automaticamente).
- Endpoint `GET /api/clinical-documents/{document}/pdf-payload` retorna estrutura completa da clínica, paciente, médico (Nome + CRM + Especialidade) e documento.
- Editor com **pré-visualização em tempo real** e geração de PDF via `jsPDF` (`clinicalDocumentPdf`) em **fundo branco limpo** com logo da clínica, cabeçalho textual sem faixa escura/dourada, dados do paciente, conteúdo paginado automaticamente e bloco de assinatura médica (Nome + CRM).

### 4.14 Revisões Clínicas e Correções Auditadas (`/reviews`)
- **Revisões (`document_reviews`):** Polimórficas (`visit` / `document`), com status `pendente`, `aprovado` e `correcao_solicitada`. Ao solicitar correção em um prontuário, o status da visita é alterado automaticamente para `em_revisao`.
- **Correções Auditadas (`record_corrections`):**
  - Regra obrigatória no `CorrectionService`: dentro de uma transação de banco (`DB::transaction`), qualquer retificação em atendimento ou documento finalizado **grava `previous_snapshot` e `new_snapshot` (JSON) antes de aplicar a atualização** no registro original, junto com `reason`, `requested_by`, `applied_by` e `applied_at`.
  - No frontend, visualizador comparativo **Antes vs. Depois** campo a campo e confirmação por **PIN rápido** antes de aplicar novas retificações.

### 4.15 Portal do Paciente (`/portal`)
- Layout dedicado e simplificado com 2 blocos principais:
  1. **Meus Exames:** cards com busca rápida e botões diretos de **Baixar Laudo** e **Visualizar** (via URL assinada de 60s).
  2. **Agenda dos Médicos:** consulta interativa de horários livres por médico/especialidade e solicitação de agendamento.

---

## 5. Modelagem de Banco de Dados (Migrations)

| Tabela | Chave Primária | Finalidade |
| :--- | :--- | :--- |
| `users` | `bigint` | Contas de acesso (`google_id`, `cpf`, `phone`, `birth_date`, `quick_pin_hash`) |
| `roles`, `permissions`, `model_has_roles`, ... | `bigint` | Controle RBAC (Spatie Permission) |
| `personal_access_tokens` | `bigint` | Tokens de API Sanctum |
| `password_reset_tokens` | `email` | Tokens com hash para recuperação de senha |
| `patients` | `uuid` | Cadastro de pacientes e vínculo opcional com `users` |
| `employees` | `uuid` | Cadastro de funcionárias, salário base e jornada esperada |
| `doctors` | `uuid` | Corpo clínico (CRM, especialidade, ativo) |
| `doctor_schedules` | `uuid` | Grade semanal/pontual de horários e flag `has_ultrasound` |
| `appointments` | `uuid` | Agendamentos de consultas e exames |
| `exam_results` | `uuid` | Metadados de laudos, caminho no bucket privado S3 e logs de entrega |
| `exam_catalog` | `uuid` | Catálogo de procedimentos com preços distintos Dinheiro vs. Cartão |
| `financial_transactions` | `uuid` | Entradas financeiras calculadas pelo catálogo |
| `cash_closings` | `uuid` | Fechamentos diários de caixa (sistema vs. conferido + responsável) |
| `time_entries` | `uuid` | Marcações de ponto e `overtime_minutes` |
| `employee_days_off` | `uuid` | Escala de folgas e abatimento de 8h do banco de horas |
| `salary_advances` | `uuid` | Vales e adiantamentos salariais |
| `queue_entries` | `uuid` | Fila de atendimento diária por prioridade e status |
| `clinical_visits` | `uuid` | Prontuários e evoluções clínicas |
| `clinical_protocols` | `uuid` | Modelos clínicos reutilizáveis |
| `clinical_documents` | `uuid` | Receituários, atestados, laudos e encaminhamentos emitidos |
| `document_reviews` | `uuid` | Fluxo polimórfico de revisão clínica |
| `record_corrections` | `uuid` | Log imutável de retificações com `previous_snapshot` e `new_snapshot` |

---

## 6. Catálogo de Endpoints da API (`/api`)

### Saúde e Autenticação
- `GET /api/health` — Status da API
- `POST /api/auth/register` — Cadastro público (perfil `paciente`)
- `POST /api/auth/login` — Login com e-mail e senha
- `GET /api/auth/google` e `GET /api/auth/google/callback` — Login via Google OAuth
- `POST /api/auth/forgot-password` — Solicitação de token de recuperação
- `POST /api/auth/reset-password` — Redefinição de senha com token
- `GET /api/auth/me` *(auth)* — Usuário autenticado e perfis
- `POST /api/auth/logout` *(auth)* — Encerramento da sessão atual
- `POST /api/auth/pin/setup` *(auth)* — Configuração/atualização do PIN rápido
- `POST /api/auth/pin/verify` *(auth)* — Validação do PIN rápido

### Operação, Financeiro e Equipe *(auth:sanctum)*
- `GET /api/dashboard/metrics` — Métricas consolidadas do dashboard
- `GET|POST /api/patients`, `GET|PUT|DELETE /api/patients/{patient}`, `GET /api/patients/{patient}/clinical-history`
- `GET|POST /api/employees`, `GET|PUT|DELETE /api/employees/{employee}`
- `GET|POST /api/schedules/doctors`, `GET|PUT|DELETE /api/schedules/doctors/{doctor}`
- `GET|POST /api/schedules/doctor-schedules`, `GET|PUT|DELETE /api/schedules/doctor-schedules/{schedule}`
- `GET /api/schedules/available-slots`
- `GET|POST /api/schedules/appointments`, `GET|PUT|DELETE /api/schedules/appointments/{appointment}`
- `GET|POST /api/exams`, `GET|PUT|POST|DELETE /api/exams/{exam}`, `GET /api/exams/{exam}/open`
- `GET|POST /api/finance/catalog`, `GET|PUT|DELETE /api/finance/catalog/{catalog}`
- `GET|POST /api/finance/transactions`, `GET|DELETE /api/finance/transactions/{transaction}`
- `GET|POST /api/finance/cash-closings`, `GET /api/finance/cash-closings/{closing}`, `GET /api/finance/cash-closings/{closing}/report`
- `GET /api/time-tracking`, `POST /api/time-tracking/punch`, `POST /api/time-tracking/adjust`, `GET /api/time-tracking/balances`
- `GET|POST /api/days-off`, `GET /api/days-off/calendar`, `PATCH /api/days-off/{dayOff}/decide`, `DELETE /api/days-off/{dayOff}`
- `GET|POST /api/salary-advances`, `GET /api/salary-advances/summary`, `PATCH /api/salary-advances/{advance}/decide`, `DELETE /api/salary-advances/{advance}`

### Módulos Clínicos *(auth:sanctum + role:admin|recepcao|medico)*
- `GET|POST /api/queue`, `PATCH /api/queue/{entry}/status`, `POST /api/queue/call-next`
- `GET|POST /api/visits`, `GET|PUT|DELETE /api/visits/{visit}`
- `GET|POST /api/protocols`, `GET|PUT|DELETE /api/protocols/{protocol}`
- `GET|POST /api/clinical-documents`, `GET|PUT|DELETE /api/clinical-documents/{document}`, `GET /api/clinical-documents/{document}/pdf-payload`
- `GET|POST /api/reviews`, `PATCH /api/reviews/{review}/decide`
- `GET|POST /api/corrections`, `POST /api/corrections/{correction}/apply`

---

## 7. Arquitetura e Organização do Frontend

### Rotas (`frontend/src/routes/`)
Cada rota reside em um diretório próprio em **PascalCase** com seu `.tsx` e `.module.scss`, mapeada via `virtualRouteConfig` em `frontend/vite.config.ts`:
- `Root/` (`__root__`) — Provedores (`QueryClientProvider`, `AuthProvider`, `Toaster`) e telas globais de erro/404
- `Index/` (`/`) — Dashboard (ou redirecionamento visual por perfil: Portal para `paciente`, Agenda para `medico`)
- `Module/` (`/$module`) — Módulos operacionais (`agenda`, `pacientes`, `resultados`, `medicos`, `horarios`, `financeiro`, `caixa`, `procedimentos`, `funcionarios`, `ponto`, `horas`, `folgas`, `vales`, `portal`, `usuarios`)
- `Queue/` (`/queue`) — Fila de Atendimento
- `Visits/` (`/visits`) — Prontuários e Histórico do Paciente
- `ClinicalDocuments/` (`/clinical-documents`) — Receituário, Documentos Clínicos e PDF
- `Protocols/` (`/protocols`) — Protocolos Clínicos
- `Reviews/` (`/reviews`) — Revisões e Correções Auditadas
- `Login/` (`/login`) — Autenticação, cadastro e recuperação de senha
- `ResetPassword/` (`/reset-password`) — Definição de nova senha via token

### Organização da Sidebar (`ClinicLayout`)
- **Principal:** Dashboard, Agenda, Pacientes, Exames, Médicos
- **Clínico** *(oculto para `paciente`)*: Fila de Atendimento, Prontuários, Receituário e Docs, Protocolos, Revisões e Correções
- **Financeiro:** Caixa e Financeiro, Vales
- **Equipe:** Funcionários, Ponto, Horas e Folgas
- **Atalhos globais:** Busca rápida (`⌘K` / `Ctrl+K`), botão de PIN rápido no topo, central de notificações e ajuda.

### Padrão de Componentes e Estilização
- Todos os 29 componentes em `frontend/src/components/` seguem pastas independentes em **PascalCase** (`<Nome>/<Nome>.tsx` + `<Nome>/<Nome>.module.scss`).
- Tokens compartilhados em `frontend/src/styles/_tokens.scss`, importados via alias `@/styles/tokens` configurado em `vite.config.ts` e `vitest.config.ts`.
- Precedência CSS travada com `@layer theme, base, components, utilities;` em `frontend/index.html` e importação prioritária de `styles.css` em `frontend/src/main.tsx`.
- **Modo Demonstração Integrado:** Quando não há token autenticado, o frontend opera com dados realistas em memória (`clinic-demo.ts` e `clinicalDemoStore.ts`), permitindo explorar todas as telas sem bloqueio.

---

## 8. Configuração, Execução Local e Testes

### Variáveis de Ambiente

**Frontend (`frontend/.env`):**
```env
VITE_API_URL=http://localhost:8000/api
```

**Backend (`backend/.env`):**
```env
DB_CONNECTION=pgsql
DB_HOST=aws-0-sa-east-1.pooler.supabase.com
DB_PORT=6543
DB_DATABASE=postgres
DB_USERNAME=postgres.[SEU_PROJECT_REF]
DB_PASSWORD=

FRONTEND_URL=http://localhost:5173

GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_REDIRECT_URI=http://localhost:8000/api/auth/google/callback

AWS_ACCESS_KEY_ID=
AWS_SECRET_ACCESS_KEY=
AWS_DEFAULT_REGION=sa-east-1
AWS_BUCKET=exam-results
AWS_ENDPOINT=
```

### Comandos de Execução

**Backend:**
```powershell
cd backend
php artisan migrate --seed
php artisan serve
```

**Frontend:**
```powershell
cd frontend
npm install
npm run dev
```

### Suíte de Testes Automatizados
- **Backend (`cd backend && php artisan test`):** 18 testes de integração (145 asserções) cobrindo autenticação, segurança de exames S3, precificação do catálogo e fechamento de caixa, regra de banco de horas ignorando `clock_in`, bloqueio 422 de ultrassom em folgas, vales/dashboard, fila de atendimento, prontuários/protocolos/documentos, correções com snapshots antes/depois, PIN rápido e recuperação de senha.
- **Frontend (`cd frontend && npm test`):** 14 testes unitários e de roteamento (Vitest) cobrindo regras financeiras, cálculo de horas extras, cobertura de ultrassom e correspondência de todas as rotas da aplicação.
