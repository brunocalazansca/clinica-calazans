# Documento de Requisitos do Sistema — Calazans Medicina e Diagnóstico

**Versão:** 1.0  
**Data:** 28/12/2026  
**Escopo:** Sistema completo de gestão clínica, operacional, financeira, estoque de medicamentos/materiais, gestão de equipe e Portal do Paciente.

---

## 1. Visão Geral do Sistema

O **Calazans Medicina e Diagnóstico** é uma aplicação web em arquitetura desacoplada composta por uma **API REST em Laravel 13 (PHP 8.3+)** e uma **SPA em React 19 + TypeScript + Vite 8**, com banco de dados relacional **PostgreSQL (Supabase)** e armazenamento privado de laudos em **S3 / Supabase Storage**.

O sistema centraliza todo o ciclo operacional e clínico da clínica:
- **Recepção e Operação:** cadastro de pacientes com provisionamento automático de acesso ao portal, agenda médica, fila de atendimento, entrega/liberação de exames, controle de medicamentos/materiais e atendimento financeiro.
- **Corpo Clínico:** fila de atendimento, prontuário eletrônico com histórico consolidado, protocolos clínicos reutilizáveis, emissão de receituários/documentos em PDF, revisões clínicas e retificações auditadas.
- **Administração e Equipe:** dashboard gerencial, catálogo de procedimentos com tabela de preços e combos, fechamento diário de caixa, cadastro de equipe/médicos com pré-cadastro e ativação guiada, ponto eletrônico, banco de horas, escala de folgas com proteção de cobertura de ultrassom, vales salariais e gestão de usuários/perfis.
- **Portal do Paciente:** acesso simplificado e seguro para visualização/download de laudos liberados e solicitação de agendamentos médicos.

---

## 2. Atores, Perfis de Acesso (RBAC) e Matriz de Permissões

O controle de acesso é baseado em papéis (**RBAC** via `spatie/laravel-permission`), com 4 perfis mutuamente exclusivos:

| Perfil | Código | Rota Inicial | Descrição |
| :--- | :--- | :--- | :--- |
| **Administrador** | `admin` | `/` (Dashboard) | Gestão integral de operação, financeiro, catálogo, equipe, usuários, médicos, horários, aprovações e auditoria. Visualiza e imprime prontuários/documentos clínicos sem permissão de criação/edição médica direta. |
| **Recepção** | `recepcao` | `/` (Dashboard) | Operação diária de recepção: dashboard, agenda, pacientes, exames/laudos, fila de atendimento, financeiro/caixa, medicamentos/materiais, ponto próprio, solicitação de folgas/vales e visualização/impressão de prontuários e documentos clínicos. |
| **Médico** | `medico` | `/agenda` | Atuação clínica completa: agenda própria, fila de atendimento, prontuários, histórico clínico, protocolos, emissão de documentos/receituário, revisões, correções auditadas, liberação de laudos e consulta/movimentação de medicamentos/materiais. |
| **Paciente** | `paciente` | `/portal` | Acesso restrito ao Portal do Paciente: consulta/download apenas dos próprios exames liberados e solicitação de agendamento nos horários disponíveis dos médicos ativos. |

### 2.1 Matriz Consolidada de Permissões por Módulo

| Módulo / Rota | `admin` | `recepcao` | `medico` | `paciente` |
| :--- | :---: | :---: | :---: | :---: |
| **Dashboard** (`/`) | Leitura | Leitura | Bloqueado | Bloqueado |
| **Agenda / Agendamentos** (`/agenda`) | Leitura / Escrita / Exclusão | Leitura / Escrita / Exclusão | Leitura (próprios) | Leitura (próprios) / Solicitar |
| **Pacientes** (`/pacientes`) | Leitura / Escrita / Exclusão / Reset Senha | Leitura / Escrita / Reset Senha | Leitura | Leitura (próprio) |
| **Histórico Clínico do Paciente** | Leitura (todos) | Leitura (todos) | Leitura (próprios atend./docs/exames) | Bloqueado |
| **Exames e Laudos** (`/resultados`) | Leitura / Escrita / Anexar / Exclusão | Leitura / Escrita / Anexar | Leitura / Anexar Laudo | Leitura / Abrir (próprios liberados) |
| **Médicos e Horários** (`/medicos`, `/horarios`) | Leitura / Escrita / Exclusão | Leitura | Leitura (próprio cadastro/grade) | Leitura (ativos) |
| **Fila de Atendimento** (`/queue`) | Leitura / Escrita | Leitura / Escrita | Leitura / Escrita | Bloqueado |
| **Prontuários** (`/visits`) | Leitura / Impressão | Leitura / Impressão | Leitura / Escrita / Exclusão (próprios) | Bloqueado |
| **Receituário e Documentos** (`/clinical-documents`) | Leitura / PDF | Leitura / PDF | Leitura / Escrita / Exclusão / PDF (próprios) | Bloqueado |
| **Protocolos Clínicos** (`/protocols`) | Leitura / Escrita / Exclusão | Bloqueado | Leitura / Escrita / Exclusão | Bloqueado |
| **Revisões e Correções** (`/reviews`) | Leitura / Decidir / Corrigir | Bloqueado | Leitura / Decidir / Corrigir | Bloqueado |
| **Medicamentos e Materiais** (`/medications`) | Leitura / Escrita / Movimentar / Excluir | Leitura / Escrita / Movimentar / Excluir | Leitura / Escrita / Movimentar / Excluir | Bloqueado |
| **Catálogo de Exames** (`/procedimentos`) | Leitura / Escrita / Exclusão | Leitura | Bloqueado | Bloqueado |
| **Financeiro (Lançamentos)** (`/financeiro`) | Leitura / Escrita / Exclusão | Leitura / Escrita | Bloqueado | Bloqueado |
| **Fechamento de Caixa** (`/caixa`) | Leitura / Fechar / Relatório PDF | Leitura / Fechar / Relatório PDF | Bloqueado | Bloqueado |
| **Funcionários** (`/funcionarios`) | Leitura / Escrita / Exclusão | Bloqueado | Bloqueado | Bloqueado |
| **Ponto Eletrônico** (`/ponto`) | Leitura (todos) / Bater / Ajuste Manual | Leitura (próprio) / Bater | Bloqueado | Bloqueado |
| **Banco de Horas** (`/horas`) | Leitura (todos) | Leitura (próprio) | Bloqueado | Bloqueado |
| **Escala de Folgas** (`/folgas`) | Leitura (todos) / Agendar / Decidir / Excluir | Leitura (próprias) / Solicitar | Bloqueado | Bloqueado |
| **Vales e Adiantamentos** (`/vales`) | Leitura (todos) / Criar / Decidir / Excluir | Leitura (próprios) / Solicitar | Bloqueado | Bloqueado |
| **Gestão de Usuários** (`/usuarios`) | Leitura / Alterar Perfil / Status / Reenviar Ativação | Bloqueado | Bloqueado | Bloqueado |
| **Portal do Paciente** (`/portal`) | Pré-visualização | Pré-visualização | Bloqueado | Acesso Principal |

---

## 3. Requisitos Funcionais (RF)

### 3.1 Autenticação, Segurança de Acesso e Onboarding Profissional

- **RF-001 — Cadastro Público de Paciente:** O sistema deve permitir que novos usuários se cadastrem publicamente informando nome, e-mail, senha (mínimo 6 caracteres) e, opcionalmente, CPF e telefone, criando automaticamente uma conta com perfil exclusivo `paciente`, `username` único e registro vinculado na tabela de pacientes.
- **RF-002 — Login por Múltiplos Identificadores:** O sistema deve permitir autenticação com senha utilizando **e-mail**, **CPF** (com ou sem pontuação) ou **nome de usuário (`primeiro.ultimo`)**, emitindo token Bearer Sanctum.
- **RF-003 — Login com Google OAuth:** O sistema deve permitir autenticação via Google OAuth 2.0 (Socialite stateless), vinculando automaticamente a conta pelo `google_id` ou e-mail existente, ou provisionando novo paciente com credenciais do portal quando não existir cadastro prévio.
- **RF-004 — Encerramento de Sessão (Logout):** O sistema deve permitir revogar o token de acesso atual do usuário autenticado e limpar a sessão local no frontend.
- **RF-005 — Recuperação e Redefinição de Senha:** O sistema deve disponibilizar fluxo de solicitação de recuperação de senha por e-mail (gerando token com hash válido por 60 minutos) e tela dedicada (`/reset-password`) para definição de nova senha com revogação de tokens ativos anteriores.
- **RF-006 — Configuração e Validação de PIN Rápido:** O sistema deve permitir que usuários autenticados configurem ou atualizem um PIN numérico de 4 a 6 dígitos e validem esse PIN para confirmar ações sensíveis (como retificações auditadas e confirmações rápidas na recepção).
- **RF-007 — Pré-cadastro e Ativação de Profissionais (Onboarding):** Quando um funcionário (`recepcao`) ou médico (`medico`) for cadastrado com e-mail pelo administrador, o sistema deve pré-registrar a conta sem senha e gerar um link de ativação válido por 48 horas (`/complete-registration`).
- **RF-008 — Conclusão de Cadastro Profissional em Dois Modos:** A tela `/complete-registration` deve suportar:
  1. **Modo Link de Ativação:** definição de senha, confirmação de senha, CPF, telefone e PIN rápido, consumindo o token e autenticando o profissional imediatamente.
  2. **Modo Pós-Google OAuth:** preenchimento apenas dos campos pendentes (CPF, telefone e PIN rápido) para usuários profissionais já autenticados pelo Google com `needs_onboarding = true`.

### 3.2 Gestão de Usuários e Perfis (`/usuarios`)

- **RF-009 — Listagem e Busca de Usuários:** O administrador deve poder listar todos os usuários com filtros por termo de busca (nome, e-mail ou username), perfil (`admin`, `recepcao`, `medico`, `paciente`) e status (`Ativo`, `Desativado`, `Pendente de ativação`), visualizando vínculos com funcionário, médico ou paciente.
- **RF-010 — Alteração de Perfil (RBAC):** O administrador deve poder alterar o perfil principal de um usuário.
- **RF-011 — Ativação e Desativação de Contas:** O administrador deve poder ativar ou desativar contas de usuários, revogando imediatamente todos os tokens ativos ao desativar.
- **RF-012 — Reenvio de Link de Ativação:** O administrador deve poder gerar um novo link de ativação com validade renovada de 48 horas para profissionais com cadastro pendente.

### 3.3 Dashboard Operacional e Gerencial (`/`)

- **RF-013 — Indicadores Principais (KPIs) do Dia:** O dashboard (acessível a `admin` e `recepcao`) deve exibir métricas consolidadas para a data selecionada: faturamento diário (total, Dinheiro/PIX e Cartão), exames liberados hoje, exames pendentes de liberação (`Em análise`), atendimentos/agendamentos do dia e equipe em expediente (funcionários ativos e pontos abertos no dia).
- **RF-014 — Série Financeira e Alertas Operacionais:** O dashboard deve apresentar série temporal de faturamento (visão semanal/mensal), alerta de cobertura do próximo dia de ultrassom (nos próximos 60 dias), resumo mensal de vales e saldos consolidados de banco de horas.
- **RF-015 — Atalhos Rápidos da Recepção:** O dashboard deve oferecer acessos diretos para os fluxos mais frequentes da clínica (agenda, exames recentes, financeiro, fila e ponto).

### 3.4 Gestão de Pacientes e Credenciais do Portal (`/pacientes`)

- **RF-016 — CRUD de Pacientes:** Administradores e recepcionistas devem poder cadastrar, consultar, filtrar e editar pacientes (nome completo, CPF único, data de nascimento, telefone e e-mail); a exclusão é restrita ao administrador.
- **RF-017 — Provisionamento Automático de Acesso ao Portal:** Ao cadastrar um paciente sem `user_id`, o sistema deve criar automaticamente a conta `paciente` com `username` (`primeiro.ultimo`) e senha legível de 8 caracteres, exibindo um diálogo imediato com opções de **copiar dados** e **imprimir protocolo de acesso em PDF com QR Code**.
- **RF-018 — Redefinição de Senha do Portal pela Recepção:** Administradores e recepcionistas devem poder redefinir a senha do portal de um paciente existente (revogando tokens anteriores) e receber a nova senha legível para impressão/entrega.
- **RF-019 — Consulta de Histórico Clínico Consolidado:** Administradores, recepcionistas e médicos devem poder consultar o histórico consolidado de um paciente (`GET /api/patients/{patient}/clinical-history`), reunindo dados cadastrais, consultas/prontuários, documentos clínicos emitidos e resultados de exames.

### 3.5 Corpo Clínico e Grade de Horários (`/medicos`, `/horarios`)

- **RF-020 — CRUD de Médicos:** O administrador deve poder cadastrar, editar, ativar/desativar e excluir médicos (nome completo, CRM, especialidade, status ativo e vínculo opcional com conta de usuário, incluindo pré-cadastro automático por e-mail).
- **RF-021 — Gestão de Grade de Horários:** O administrador deve poder configurar grades de atendimento por médico suportando **dia recorrente da semana** (`day_of_week`) ou **data específica** (`specific_date`), horário inicial e final, tipo de serviço, duração de cada slot (`slot_duration_minutes`), status ativo e indicador booleano **`has_ultrasound`** (dia com ultrassonografia).

### 3.6 Agendamentos e Horários Disponíveis (`/agenda`)

- **RF-022 — Cálculo de Horários Livres:** O sistema deve calcular dinamicamente os horários disponíveis para um médico e uma data específica (`GET /api/schedules/available-slots`), cruzando grades ativas com agendamentos não cancelados.
- **RF-023 — Gestão de Agendamentos:** Administradores e recepcionistas devem poder criar, listar, editar status (`Solicitado`, `Confirmado`, `Em atendimento`, `Concluído`, `Cancelado`) e excluir agendamentos.
- **RF-024 — Autoagendamento pelo Paciente:** Pacientes devem poder consultar horários livres de médicos ativos e solicitar agendamento exclusivamente para o próprio cadastro, criado com status inicial `Solicitado`.

### 3.7 Exames, Laudos e Painel de Liberação (`/resultados`)

- **RF-025 — Cadastro de Exames (com ou sem Laudo Imediato):** Administradores e recepcionistas devem poder registrar solicitações de exames nas categorias `Laboratorial`, `Ultrassom`, `Endoscopia` e `Colonoscopia`, com ou sem arquivo anexado no ato (iniciando como `Em análise` quando sem anexo, ou `Disponível`/`Entregue` quando com anexo).
- **RF-026 — Painel de Liberação Rápida de Exames Pendentes:** O sistema deve oferecer painel dedicado (`ExamPendingReleasePanel`) agrupando exames com status `Em análise` por paciente, permitindo busca por nome/CPF, seleção ou arrastar e soltar (*drag-and-drop*) de arquivos PDF, JPG ou PNG para anexar e promover automaticamente o exame para `Disponível` (`POST /api/exams/{exam}/result`, acessível a `admin`, `recepcao` e `medico`).
- **RF-027 — Abertura e Download Seguro de Laudos:** Usuários autorizados devem poder visualizar ou baixar laudos via `GET /api/exams/{exam}/open`, recebendo uma **URL assinada temporária válida por 60 segundos** gerada para o bucket privado S3 (`exam-results`).
- **RF-028 — Emissão de Protocolo de Solicitação/Entrega de Exames:** O sistema deve gerar PDF de protocolo de exames (`examRequestProtocolPdf`) contendo lista de exames, orientações, credenciais do Portal do Paciente (`username` e senha do portal) e QR Code de acesso.

### 3.8 Fila de Atendimento (`/queue`)

- **RF-029 — Enfileiramento de Pacientes:** Administradores, recepcionistas e médicos devem poder inserir pacientes na fila do dia informando médico, agendamento opcional, tipo de atendimento (`consulta`, `ultrassom`, `endoscopia`, `colonoscopia`, `laboratorial`), prioridade (`urgente`, `prioritario`, `normal`) e observações.
- **RF-030 — Gestão de Status e Chamada do Próximo Paciente:** O sistema deve listar a fila ordenada automaticamente por prioridade (`urgente` > `prioritario` > `normal`) e ordem de chegada, permitir atualização de status (`aguardando`, `chamado`, `em_atendimento`, `finalizado`, `ausente`) com registro automático de timestamps (`called_at`, `started_at`, `finished_at`), e oferecer ação **"Chamar próximo"** (`POST /api/queue/call-next`).
- **RF-031 — Abertura Direta de Prontuário a partir da Fila:** A interface da fila deve permitir abrir diretamente o atendimento/prontuário vinculado à entrada da fila (`queue_entry_id`).

### 3.9 Prontuário e Atendimento Clínico (`/visits`)

- **RF-032 — Registro e Evolução de Prontuário:** Médicos devem poder criar, editar (enquanto não finalizado) e finalizar atendimentos clínicos contendo data, queixa principal (`chief_complaint`), anamnese (`anamnesis`), exame físico (`physical_exam`), diagnóstico (`diagnosis`), conduta (`conduct`) e status (`rascunho`, `finalizado`, `em_revisao`).
- **RF-033 — Workspace Clínico em 2 Colunas com Histórico Lateral:** A interface de prontuários deve apresentar o formulário clínico à esquerda (com modal **"Aplicar Protocolo"**) e o histórico clínico resumido do paciente à direita (abas de Consultas, Exames e Documentos).
- **RF-034 — Impressão/Exportação de Prontuário em PDF:** Administradores, recepcionistas e médicos autorizados devem poder visualizar e exportar o prontuário em PDF (`clinicalVisitPdf`).

### 3.10 Protocolos Clínicos (`/protocols`)

- **RF-035 — Gestão de Protocolos Clínicos:** Administradores e médicos devem poder criar, listar, filtrar, editar, ativar/desativar e excluir modelos clínicos padronizados nas categorias `consulta`, `ultrassom`, `endoscopia`, `colonoscopia`, `receituario` e `atestado`, com especialidade e conteúdo modelo reutilizável em prontuários e documentos clínicos.

### 3.11 Documentos Clínicos e Receituário (`/clinical-documents`)

- **RF-036 — Emissão de Documentos Clínicos:** Médicos devem poder emitir documentos nos tipos `receituario`, `atestado`, `laudo`, `encaminhamento` e `solicitacao_exame`, vinculados a paciente, médico e opcionalmente a um prontuário (`visit_id`) ou protocolo (`protocol_id`), com configurações de PDF (`pdf_settings`).
- **RF-037 — Pré-visualização em Tempo Real e Exportação PDF:** O sistema deve disponibilizar pré-visualização em tempo real do documento e gerar PDF estruturado (`GET /api/clinical-documents/{document}/pdf-payload` + `clinicalDocumentPdf`) em fundo branco limpo, com logo e dados da clínica, identificação do paciente, conteúdo com paginação automática e bloco de assinatura médica (Nome + CRM + Especialidade).

### 3.12 Revisões Clínicas e Correções Auditadas (`/reviews`)

- **RF-038 — Fluxo de Revisão Clínica Polimórfica:** Administradores e médicos devem poder abrir revisões sobre prontuários (`visit`) ou documentos clínicos (`document`) e registrar decisão (`pendente`, `aprovado`, `correcao_solicitada`) com comentários e data/hora de revisão.
- **RF-039 — Retificações Auditadas com Comparativo Antes vs. Depois:** Administradores e médicos devem poder registrar e aplicar retificações em prontuários finalizados ou documentos já emitidos informando justificativa obrigatória (`reason`) e campos alterados, com confirmação por **PIN rápido** na interface e visualização comparativa campo a campo (`previous_snapshot` vs. `new_snapshot`).

### 3.13 Controle de Medicamentos e Materiais (`/medications`)

- **RF-040 — Cadastro e Classificação de Itens:** Administradores, recepcionistas e médicos devem poder cadastrar, filtrar, editar e desativar/excluir medicamentos e materiais definindo nome, descrição, unidade de medida (`frasco`, `ampola`, `comprimido`, `cápsula`, `caixa`, `seringa`, `bisnaga`, `sachê`, `unidade`), estoque atual, estoque mínimo, preço unitário, status ativo e classificação entre **Item de Venda** (`is_internal_use = false`) e **Uso Interno da Clínica** (`is_internal_use = true`).
- **RF-041 — Registro de Entradas e Saídas de Estoque:** O sistema deve permitir registrar movimentações de `entrada` e `saida` com quantidade, preço unitário (para itens de venda), data/hora, lote (`batch_number`), data de validade (`expiration_date`), motivo, paciente opcional e forma de pagamento (em saídas de venda).
- **RF-042 — Painel de Resumo e Alertas de Estoque:** O módulo deve fornecer resumo consolidado (`GET /api/medications/summary`), filtrável por tipo de uso, exibindo indicadores de itens em estoque normal, baixo ou zerado, além de estatísticas diárias e mensais de movimentações.

### 3.14 Catálogo de Exames, Financeiro e Fechamento de Caixa (`/procedimentos`, `/financeiro`, `/caixa`)

- **RF-043 — Gestão do Catálogo de Procedimentos e Preços:** O administrador deve poder cadastrar, editar, ativar/desativar e excluir itens no catálogo de exames (`exam_catalog`) com categoria financeira (`Laboratorial`, `Clínico`, `Imagem`), preço em Dinheiro/PIX (`price_cash`), preço em Cartão (`price_card`) e preços promocionais para combo/pacote (`price_cash_bundle` e `price_card_bundle`). Recepcionistas possuem acesso somente leitura.
- **RF-044 — Lançamentos Financeiros Unitários e em Lote:** Administradores e recepcionistas devem poder registrar recebimentos selecionando paciente, um exame (`exam_catalog_id`) ou múltiplos exames simultaneamente (`exam_catalog_ids`), forma de pagamento (`Dinheiro` ou `Cartão`), data e observações. Exclusão é restrita ao administrador.
- **RF-045 — Fechamento Diário de Caixa:** Administradores e recepcionistas devem poder fechar o caixa de uma data informando os valores conferidos em espécie/PIX (`declared_cash`), cartão (`declared_card`) e observações, registrando automaticamente os totais do sistema por pagamento e categoria, as divergências e o responsável autenticado.
- **RF-046 — Relatório de Fechamento de Caixa em PDF:** O sistema deve gerar relatório detalhado de fechamento de caixa (`GET /api/finance/cash-closings/{closing}/report` + `cashPdf`) agrupando lançamentos por categoria (`Laboratorial`, `Clínico`, `Imagem`), comparativo Sistema vs. Conferido vs. Diferença e linhas de assinatura para o funcionário responsável e o gerente da clínica.

### 3.15 Gestão de Funcionários, Ponto Eletrônico e Banco de Horas (`/funcionarios`, `/ponto`, `/horas`)

- **RF-047 — CRUD de Funcionários:** O administrador deve poder cadastrar, editar e excluir funcionários (nome, cargo, departamento, salário base, meta diária de horas, horário esperado de saída para almoço, horário esperado de saída final, data de admissão, status ativo e vínculo/pré-cadastro de conta de acesso).
- **RF-048 — Registro de Ponto Eletrônico:** Funcionários vinculados (`admin` e `recepcao`) devem poder registrar suas 4 batidas diárias (`clock_in`, `lunch_out`, `lunch_in`, `clock_out`) em `POST /api/time-tracking/punch`.
- **RF-049 — Ajuste Manual de Ponto:** O administrador deve poder criar ou ajustar marcações de ponto de qualquer funcionário em qualquer data (`POST /api/time-tracking/adjust`), mediante justificativa obrigatória (`notes`), recalculando automaticamente os minutos extras.
- **RF-050 — Consulta de Saldos de Banco de Horas:** O sistema deve calcular e exibir o saldo líquido do banco de horas (`GET /api/time-tracking/balances`) em minutos e formato legível (`Xh YYmin`) para todos os funcionários (para `admin`) ou apenas para o próprio colaborador (para `recepcao`).

### 3.16 Escala de Folgas e Cobertura de Ultrassom (`/folgas`)

- **RF-051 — Calendário Mensal de Cobertura:** O sistema deve exibir calendário mensal (`GET /api/days-off/calendar`) indicando dias com agenda ativa de ultrassom, número de recepcionistas ativas restantes em expediente e disponibilidade para folga, destacando visualmente os dias bloqueados antes da solicitação.
- **RF-052 — Solicitação e Decisão de Folgas:** Recepcionistas podem solicitar folgas para si mesmas (com status inicial `Pendente`); administradores podem agendar, aprovar, recusar ou excluir folgas de qualquer funcionário, escolhendo se haverá abatimento do banco de horas (`deduct_from_overtime`).

### 3.17 Vales e Adiantamentos Salariais (`/vales`)

- **RF-053 — Solicitação e Decisão de Vales:** Recepcionistas podem solicitar vales para o próprio cadastro (status `Pendente`); administradores podem registrar, aprovar (`Aprovado`), recusar (`Recusado`), marcar como `Descontado na Folha` ou excluir vales.
- **RF-054 — Resumo Mensal de Vales vs. Salário Base:** O sistema deve disponibilizar consolidado mensal (`GET /api/salary-advances/summary`) com totais por status e comparativo por funcionário exibindo salário base, total aprovado/descontado, total pendente, saldo salarial restante e percentual comprometido.

### 3.18 Portal do Paciente (`/portal`)

- **RF-055 — Visualização e Download de Exames pelo Paciente:** O portal deve exibir lista pesquisável dos exames liberados do paciente autenticado com botões diretos para **Visualizar** e **Baixar Laudo** via URL temporária assinada.
- **RF-056 — Consulta de Agenda Médica pelo Paciente:** O portal deve permitir escolher médico ativo e data, consultar horários livres em tempo real e solicitar agendamento.

### 3.19 Navegação Global, Produtividade e Monitoramento

- **RF-057 — Busca Rápida Global e Atalhos:** O layout principal (`ClinicLayout`) deve oferecer busca rápida de módulos via atalho de teclado (`Ctrl+K` / `⌘K`), menu lateral retrátil filtrado por permissões do perfil, botão de gerenciamento do PIN rápido, central de notificações e ajuda.
- **RF-058 — Verificação de Saúde da API (Health Check):** O backend deve expor `GET /api/health` (JSON padronizado com nome do serviço, status operacional e timestamp ISO-8601) e `GET /up` (health check nativo do Laravel).

---

## 4. Regras de Negócio (RN)

### 4.1 Segurança, Autenticação e Governança de Perfis

- **RN-001 — Prevenção de Escalação de Privilégio no Cadastro Público:** O endpoint público `POST /api/auth/register` atribui **exclusivamente** o perfil `paciente`, ignorando qualquer tentativa de envio de outro perfil.
- **RN-002 — Restrição de Perfis no Pré-Cadastro:** O pré-cadastro profissional (`UserOnboardingService`) aceita **apenas** os perfis `recepcao` e `medico`, rejeitando a criação direta de contas `admin` por esse fluxo.
- **RN-003 — Proteção do Último Administrador Ativo:** O sistema impede alterar o perfil ou desativar a conta do único usuário `admin` ativo; exige ao menos **2 administradores ativos** antes de rebaixar ou desativar um deles.
- **RN-004 — Validade e Uso Único do Link de Ativação:** Tokens de ativação profissional possuem validade máxima de **48 horas**, são armazenados com hash (`token_hash`) e consumidos/excluídos imediatamente após a conclusão do cadastro.
- **RN-005 — Bloqueio de Contas Desativadas:** Contas com `active = false` têm todos os tokens Sanctum revogados na desativação e ficam bloqueadas de autenticar por senha, Google OAuth ou link de ativação.
- **RN-006 — Identificação Inteligente no Login:** O identificador de login é resolvido na seguinte ordem:
  1. Contém `@` → busca por e-mail (*case-insensitive*).
  2. Exatamente 11 dígitos numéricos (ignorando pontuação) → busca por CPF em `users` ou em `patients` vinculado.
  3. Caso contrário → busca por `username` (*case-insensitive*).
- **RN-007 — Primeiro Acesso de Profissionais sem Senha:** Se um usuário pré-cadastrado tentar logar com `password` nulo/vazio, o backend emite um token de ativação e sinaliza `first_access_required = true`, redirecionando para `/complete-registration`.
- **RN-008 — Formato de Credenciais Automáticas do Paciente:**
  - `username` segue o padrão ASCII minúsculo `primeiro.ultimo` (com sufixo numérico incremental `2, 3, ...` em caso de colisão).
  - Senha legível possui **8 caracteres** sorteados criptograficamente (`random_int`) do alfabeto sem ambiguidade `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` (omite `0, O, 1, I, l` e símbolos).
  - Para contas puramente `paciente`, a senha legível é armazenada criptografada em `patients.portal_password_encrypted` (`Crypt::encryptString`) para impressão de protocolos de exames sem jamais sobrescrever senhas de contas de equipe/médicos.

### 4.2 Agenda Médica e Agendamentos

- **RN-009 — Validade da Grade de Horários:** Toda grade médica exige `day_of_week` ou `specific_date` preenchido, `end_time > start_time` e duração mínima de slot de 5 minutos.
- **RN-010 — Bloqueio de Datas Passadas e Conflitos:** Não são retornados horários livres para datas anteriores ao dia corrente. É proibido criar ou atualizar agendamento ativo (`status != 'Cancelado'`) em um horário já ocupado para o mesmo médico, data e hora.
- **RN-011 — Regras de Autoagendamento do Paciente:** O paciente só pode agendar para o próprio `patient_id`, em um slot exatamente presente nos horários disponíveis para aquele médico, data e tipo de serviço, sempre criado com status inicial `Solicitado`. Apenas a equipe (`admin`/`recepcao`) pode alterar ou excluir agendamentos.

### 4.3 Exames, Laudos e Storage Privado

- **RN-012 — Regra de Status Inicial de Exames:** Exames criados **sem arquivo anexado** iniciam obrigatoriamente com status `Em análise`. Ao anexar um arquivo posteriormente via `attachResult`, o status é promovido automaticamente para `Disponível` e `released_at` é preenchido.
- **RN-013 — Isolamento e Privacidade de Laudos:** Pacientes só podem listar, consultar e abrir exames vinculados ao próprio `patient_id` cujo status seja diferente de `Em análise` (`Disponível` ou `Entregue`).
- **RN-014 — Acesso Temporário e Auditoria de Entrega:** Laudos são armazenados exclusivamente em disco privado S3 (`exam_results` / bucket `exam-results`) sem URL pública. A abertura gera URL temporária assinada válida por **60 segundos** e, quando acionada pelo paciente proprietário, registra automaticamente `viewed_at`, `delivered_at` e (se download) `downloaded_at`.
- **RN-015 — Limites de Arquivo de Laudo:** São aceitos apenas arquivos `PDF`, `JPG`, `JPEG` e `PNG` (limite de 10 MB no painel de liberação rápida e até 20 MB no formulário geral de criação de exame). Em caso de erro ao salvar no banco, o arquivo recém-enviado ao S3 é removido automaticamente.

### 4.4 Financeiro, Precificação e Fechamento de Caixa

- **RN-016 — Precificação Estritamente no Servidor:** Valores monetários (`amount`) e categoria financeira (`financial_category`) de lançamentos **nunca são confiados ao cliente** — são sempre recalculados no backend a partir do item ativo do `exam_catalog`.
- **RN-017 — Regra de Preço Unitário vs. Combo/Pacote:** No modelo `ExamCatalog::effectivePrice()`:
  - Quando apenas **1 exame** é selecionado (`count <= 1`), aplica-se o **maior valor** entre o preço padrão e o preço bundle.
  - Quando **2 ou mais exames** são selecionados no mesmo lançamento em lote (`count >= 2`), aplica-se o **menor valor** (`price_cash_bundle` / `price_card_bundle`, quando configurado).
- **RN-018 — Imutabilidade do Caixa Fechado:** Após existir fechamento em `cash_closings` para uma data:
  - Novos lançamentos financeiros nessa data são bloqueados (HTTP `422`).
  - Vendas de medicamentos com impacto financeiro nessa data são bloqueadas (HTTP `422`).
  - Exclusões de lançamentos financeiros dessa data são bloqueadas (HTTP `422`).
  - É proibido registrar dois fechamentos para a mesma data.
- **RN-019 — Apuração Automática no Fechamento de Caixa:** Todos os totais do sistema (`system_total_cash`, `system_total_card`, `total_laboratorial`, `total_clinico`, `total_imagem`) e a identificação do responsável (`closed_by_user_id`, `closed_by_name`) são apurados exclusivamente no servidor a partir dos lançamentos do dia e do usuário autenticado.

### 4.5 Medicamentos e Materiais

- **RN-020 — Separação Estrita entre Venda e Uso Interno:**
  - Itens de **venda** (`is_internal_use = false`) exigem `unit_price > 0`.
  - Itens de **uso interno** (`is_internal_use = true`) têm `unit_price = 0.00` e `total_price = 0.00` forçados no servidor, e suas movimentações são **estritamente isoladas** das tabelas `financial_transactions` e `cash_closings`.
- **RN-021 — Atomicidade e Validação de Estoque:** Movimentações executam em transação com bloqueio pessimista (`findForUpdate`). Itens inativos não aceitam movimentações. Saídas exigem `current_stock >= quantity` (caso contrário retornam HTTP `422` — *"Estoque insuficiente para esta saída"*). O `total_price = quantity * unit_price` é sempre calculado no servidor.
- **RN-022 — Integração Automática de Venda ao Financeiro:** Toda movimentação do tipo `saida` de item de venda (`is_internal_use = false`) com `total_price > 0` gera automaticamente um lançamento correspondente em `financial_transactions` na categoria `Clínico` vinculado a `medication_movement_id` (padrão `Dinheiro` se forma de pagamento não informada), respeitando o bloqueio de caixa fechado.
- **RN-023 — Preservação de Histórico na Exclusão:** Se um medicamento/material já possuir movimentações registradas, a exclusão realiza **desativação lógica** (`active = false`) em vez de remoção física; itens sem histórico podem ser excluídos fisicamente.
- **RN-024 — Atualização de Preço na Entrada:** Em movimentações de `entrada` de itens de venda com `unit_price` informado, o preço unitário do medicamento é atualizado automaticamente.

### 4.6 Ponto Eletrônico, Banco de Horas, Folgas e Vales

- **RN-025 — Sequência Obrigatória de Marcações de Ponto:** As batidas diárias devem seguir rigorosamente a ordem `clock_in` → `lunch_out` → `lunch_in` → `clock_out`, sem duplicação ou salto de etapa (HTTP `422` em caso de violação).
- **RN-026 — Fórmula de Cálculo de Horas Extras:**
  - Jornada base de **8 horas diárias**.
  - **`clock_in` é completamente desconsiderado** no cálculo de horas extras.
  - `overtime_minutes` soma **exclusivamente** os minutos positivos excedentes após `expected_lunch_out` (padrão `12:00`) + os minutos positivos excedentes após `expected_clock_out` (padrão `18:00`).
  - Saldo líquido do banco de horas = $\sum \text{overtime\_minutes} - (\sum \text{hours\_deducted aprovadas} \times 60)$.
- **RN-027 — Ajuste Manual Exclusivo de Administrador:** Apenas `admin` pode ajustar manualmente marcações de ponto, sempre com justificativa obrigatória (`notes`).
- **RN-028 — Regra Crítica de Cobertura de Ultrassom em Folgas:** Ao agendar ou aprovar folga para funcionária ativa do departamento `Recepção` em uma data que possua grade ativa com `has_ultrasound = true`, o sistema verifica quantas recepcionistas ativas permanecerão trabalhando (`total_ativas - outras_aprovadas - 1`). Se o restante for **menor que 1**, a operação é bloqueada com HTTP `422`.
- **RN-029 — Abatimento de 8h no Banco de Horas para Folgas:** Quando `deduct_from_overtime = true`, o sistema exige saldo mínimo de **480 minutos (8h)** no banco de horas do colaborador e abate automaticamente `hours_deducted = 8` ao aprovar a folga. É proibida mais de uma folga para o mesmo funcionário na mesma data.
- **RN-030 — Isolamento de Dados de Equipe:** Usuários `recepcao` só podem consultar histórico de ponto, banco de horas, folgas e vales referentes ao próprio cadastro de funcionário, e suas solicitações nascem sempre com status `Pendente`.

### 4.7 Fluxo Clínico (Fila, Prontuário, Documentos, Revisões e Correções)

- **RN-031 — Escopo de Autoria e Visibilidade Médica:**
  - Apenas usuários com perfil `medico` podem criar, editar ou excluir prontuários (`visits`) e documentos clínicos (`clinical_documents`), vinculados obrigatoriamente ao próprio CRM.
  - Usuários `medico` visualizam apenas os **próprios** prontuários, documentos e exames no histórico clínico.
  - Usuários `admin` e `recepcao` possuem acesso de **leitura e impressão/PDF** em prontuários e documentos clínicos de todos os médicos, sem permissão de escrita clínica direta.
- **RN-032 — Sincronização Automática Prontuário ↔ Fila:** Ao criar um prontuário vinculado a `queue_entry_id`, a entrada da fila passa automaticamente para `em_atendimento` (ou `finalizado` se o prontuário já nascer finalizado). Ao finalizar um prontuário vinculado, a entrada na fila é marcada como `finalizado` com `finished_at`.
- **RN-033 — Imutabilidade de Registros Clínicos Finalizados/Emitidos:**
  - Prontuários com status `finalizado` bloqueiam edição e exclusão diretas (HTTP `422`).
  - Documentos clínicos com `issued_at` preenchido bloqueiam edição direta (HTTP `422`).
  - Qualquer alteração posterior exige retificação auditada via módulo de **Correções**.
- **RN-034 — Transição de Revisão Clínica:** Ao decidir uma revisão de prontuário como `correcao_solicitada`, o sistema altera automaticamente o status do prontuário para `em_revisao`.
- **RN-035 — Garantia Transacional de Snapshots na Correção Auditada:** Dentro de `DB::transaction`, toda retificação em prontuário ou documento **persiste obrigatoriamente `previous_snapshot` e `new_snapshot` (JSON) antes de aplicar as alterações** no registro de destino, registrando também `reason`, `requested_by`, `applied_by` e `applied_at`. Correções já aplicadas não podem ser reaplicadas.

---

## 5. Requisitos Não Funcionais (RNF)

### 5.1 Segurança e Privacidade (LGPD)

- **RNF-001 — Autenticação Stateless via API Token:** Todas as rotas protegidas exigem token Bearer válido via Laravel Sanctum (`auth:sanctum`), com exceção apenas de `/api/health`, `/up` e rotas públicas de autenticação (`/api/auth/*`).
- **RNF-002 — Proteção de Segredos e Credenciais:** Senhas e PINs rápidos são armazenados exclusivamente em hash Bcrypt (12 rounds, configurável via `BCRYPT_ROUNDS`) e ocultos em serializações JSON. Tokens de recuperação de senha e ativação de conta são armazenados somente em formato hash.
- **RNF-003 — Criptografia de Credenciais Reversíveis:** A senha provisória do Portal do Paciente (`portal_password_encrypted`) utiliza criptografia simétrica autenticada do Laravel (`APP_KEY` / `Crypt`), nunca texto plano no banco.
- **RNF-004 — Isolamento de Dados por Papel e Proprietário (Defense in Depth):** O controle de acesso é validado simultaneamente na camada de roteamento (middleware `role:*`), na camada de serviço (escopo por `user_id`/`doctor_id`/`patient_id`/`employee_id`) e na interface (`permissions.ts`).
- **RNF-005 — Privacidade de Arquivos Médicos:** Documentos de exames residem em bucket S3 privado sem acesso público direto, acessíveis apenas por URLs pré-assinadas com expiração rígida de 60 segundos.
- **RNF-006 — Mascaramento de Dados Sensíveis na Interface:** CPFs são exibidos mascarados parcialmente em listagens gerais, com visualização completa sob demanda no painel de detalhes (`DetailSheet`).
- **RNF-007 — Trilha de Auditoria Clínica e Operacional:** Operações críticas registram autor e carimbo de data/hora (`uploaded_by`, `recorded_by`, `closed_by_user_id`, `approved_by`, `created_by`, `viewed_at`, `delivered_at`, `downloaded_at`, `requested_by`, `applied_by`, `previous_snapshot`, `new_snapshot`).

### 5.2 Desempenho e Escalabilidade

- **RNF-008 — Cache Versionado Orientado a Escrita (`DomainCache`):** Leituras frequentes (dashboard, saldos de banco de horas, calendário mensal de folgas, horários disponíveis, listagens) utilizam cache versionado por domínio com TTL de 24h e invalidação imediata em cascata nas escritas, sem depender de `Cache::tags()`, compatível com drivers `file` (local), `redis` / `hybrid` (produção), `database` e `array` (testes).
- **RNF-009 — Invariantes de Segurança no Cache:** O sistema nunca armazena em cache rotas de autenticação (`/api/auth/*`), validação de PIN, recuperação de senha ou URLs assinadas S3 (`/exams/{exam}/open`). Leituras sensíveis a perfil incluem obrigatoriamente `role + user_id` na chave de cache (`userScope()`).
- **RNF-010 — Otimização de Consultas SQL e Prevenção de N+1:** Agregações críticas utilizam consultas em lote no banco (ex.: calendário mensal de cobertura e busca do próximo ultrassom em **3 queries SQL**; cálculo de saldos de banco de horas em **2 queries `GROUP BY`**), acompanhadas de índices de desempenho dedicados (`add_performance_indexes`).
- **RNF-011 — Paginação Padronizada:** Endpoints de listagem suportam paginação controlada (`per_page` limitado entre 1 e 100, padrão 25 ou 50) com metadados `current_page`, `per_page`, `total` e `last_page`.
- **RNF-012 — Otimização de Bundle no Frontend:** O build Vite aplica *code splitting* automático de rotas (TanStack Router) e separação de chunks de bibliotecas (`react-vendor`, `tanstack-vendor`, `radix-vendor`, `motion-vendor`, `icons-vendor`, `pdf-vendor`) com carregamento dinâmico de `jsPDF` e `qrcode`.

### 5.3 Confiabilidade e Integridade de Dados

- **RNF-013 — Atomicidade Transacional:** Operações compostas (provisionamento de paciente/usuário, lançamento financeiro em lote, fechamento de caixa, registro de ponto, agendamento/aprovação de folga, movimentação de medicamentos com venda automática, aplicação de correção auditada) executam sob `DB::transaction()`.
- **RNF-014 — Controle de Concorrência em Estoque:** Movimentações de medicamentos utilizam trava pessimista de linha (`SELECT ... FOR UPDATE` via `findForUpdate`) para impedir saldo negativo em requisições concorrentes.
- **RNF-015 — Consistência entre Banco e Storage S3:** Falhas na persistência de metadados de exames acionam limpeza compensatória automática do arquivo enviado ao S3; substituições/exclusões removem arquivos órfãos.
- **RNF-016 — Chaves Primárias UUID nas Entidades de Domínio:** Todas as entidades clínicas, operacionais e financeiras utilizam UUID como chave primária, dificultando enumeração sequencial de registros.

### 5.4 Usabilidade, Interface e Experiência do Usuário

- **RNF-017 — Conformidade com as 10 Heurísticas de Nielsen:** A interface prioriza visibilidade de status do sistema (badges semânticos, skeletons, toasts via Sonner), prevenção de erros (alerta visual prévio em dias bloqueados de ultrassom, confirmação em ações destrutivas, validação Zod/React Hook Form), consistência visual e atalhos de produtividade (`Ctrl+K` / `⌘K`).
- **RNF-018 — Identidade Visual Institucional:** Superfícies em branco (`#FFFFFF`) e cinza-neutro (`#F8FAFC`), destaque em azul-petróleo (`#0A2F3F`), acento dourado (`#9E732A` / `#D4A455`) e semântica de cores consistente para status (Verde, Âmbar, Azul e Vermelho).
- **RNF-019 — Máscaras e Formatação Brasileira:** Entradas e exibições aplicam formatação pt-BR para CPF, telefone, datas (`DD/MM/AAAA`), horários e valores monetários (`R$`).
- **RNF-020 — Responsividade:** O layout principal adapta-se a desktop e dispositivos móveis (menu lateral retrátil/drawer e cabeçalho responsivo).

### 5.5 Manutenibilidade, Arquitetura e Qualidade

- **RNF-021 — Arquitetura em Camadas no Backend:** Separação estrita em `Controller → FormRequest → Service → Repository (Interface + Eloquent) → Model → Resource`, com envelope de resposta padronizado (`ApiResponse`: `success`, `message`, `data`, `meta`, `errors`) e tratamento centralizado de exceções JSON em `bootstrap/app.php`.
- **RNF-022 — Organização Modular no Frontend:** Rotas e componentes organizados em diretórios PascalCase co-localizados com estilos SCSS Modules (`.module.scss`) consumindo tokens compartilhados (`@/styles/tokens`), combinados com Tailwind CSS v4 e primitivos acessíveis Radix UI.
- **RNF-023 — Cobertura de Testes Automatizados:** O projeto mantém suítes de testes automatizados no backend (**PHPUnit 12**, cobrindo RBAC, onboarding, credenciais de pacientes, fluxo de exames/S3, precificação de combos, medicamentos, fluxos clínicos, histórico e `DomainCache`) e no frontend (**Vitest 4 + Testing Library**, cobrindo regras de negócio e roteamento).

### 5.6 Portabilidade, Localização e Operação

- **RNF-024 — Localização e Fuso Horário:** Toda a aplicação opera em português do Brasil (`pt_BR`) e fuso horário `America/Sao_Paulo` para cálculos de data de caixa, ponto, agenda e resumos diários/mensais.
- **RNF-025 — Portabilidade de Infraestrutura:** Compatível com PostgreSQL (incluindo Supabase Pooler com `DB_SSLMODE=require`), armazenamento S3 com *path-style endpoint* (`AWS_USE_PATH_STYLE_ENDPOINT=true`) e execução local em Windows/Linux/macOS.
- **RNF-026 — Geração de Documentos PDF Portáveis:** O sistema suporta geração de 5 documentos PDF prontos para impressão no navegador (`jsPDF` + `jspdf-autotable` + `qrcode`) sem depender de plugins externos: Fechamento de Caixa, Protocolo do Portal do Paciente, Protocolo de Exames, Documento Clínico/Receituário e Prontuário Clínico (além de suporte a `barryvdh/laravel-dompdf` no backend).

---

## 6. Mapa Consolidado de Entidades e Módulos

### 6.1 Entidades Principais do Banco de Dados

| Domínio | Tabelas |
| :--- | :--- |
| **Acesso e RBAC** | `users`, `roles`, `permissions`, `model_has_roles`, `model_has_permissions`, `role_has_permissions`, `personal_access_tokens`, `password_reset_tokens`, `user_activation_tokens` |
| **Cadastros e Agenda** | `patients`, `doctors`, `doctor_schedules`, `appointments` |
| **Exames** | `exam_results` |
| **Fluxo Clínico** | `queue_entries`, `clinical_visits`, `clinical_protocols`, `clinical_documents`, `document_reviews`, `record_corrections` |
| **Medicamentos e Materiais** | `medications`, `medication_movements` |
| **Financeiro** | `exam_catalog`, `financial_transactions`, `cash_closings` |
| **Equipe e RH** | `employees`, `time_entries`, `employee_days_off`, `salary_advances` |
| **Infraestrutura Laravel** | `cache`, `jobs` |

### 6.2 Prefixos da API REST (`/api`)

| Prefixo | Responsabilidade |
| :--- | :--- |
| `/api/health` | Status operacional da API |
| `/api/auth/*` | Registro, login, Google OAuth, recuperação de senha, conclusão de onboarding, PIN rápido, sessão |
| `/api/dashboard/*` | Métricas gerenciais e operacionais do dia |
| `/api/patients/*` | CRUD de pacientes, reset de senha do portal e histórico clínico consolidado |
| `/api/schedules/*` | Médicos, grades de horários, consulta de slots livres e agendamentos |
| `/api/exams/*` | Exames, upload/liberação de laudos e abertura via URL assinada S3 |
| `/api/queue/*` | Fila de atendimento diária e chamada do próximo paciente |
| `/api/visits/*` | Prontuários e evoluções clínicas |
| `/api/protocols/*` | Protocolos clínicos reutilizáveis |
| `/api/clinical-documents/*` | Emissão de documentos clínicos e payload para PDF |
| `/api/reviews/*` | Fluxo polimórfico de revisão clínica |
| `/api/corrections/*` | Retificações auditadas com snapshots antes/depois |
| `/api/medications/*` | Catálogo de medicamentos/materiais, movimentações e resumo de estoque |
| `/api/finance/*` | Catálogo de exames/preços, lançamentos financeiros e fechamento/relatório de caixa |
| `/api/employees/*` | Cadastro e gestão de funcionários |
| `/api/time-tracking/*` | Batida de ponto, ajuste manual e saldos de banco de horas |
| `/api/days-off/*` | Calendário de cobertura, solicitação e decisão de folgas |
| `/api/salary-advances/*` | Solicitação, decisão e resumo mensal de vales |
| `/api/users/*` | Administração de usuários, perfis, ativação/desativação e reenvio de convite |
