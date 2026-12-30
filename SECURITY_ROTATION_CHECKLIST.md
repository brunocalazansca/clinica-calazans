# Checklist de Revogação e Rotação de Credenciais (`SECURITY_ROTATION_CHECKLIST.md`)

> **REGRA DE OURO:** Nunca cole valores reais de chaves, senhas ou tokens neste arquivo ou em qualquer arquivo versionado no Git. Todos os identificadores abaixo estão mascarados.

---

## 1. Resumo Executivo da Auditoria de Segredos

### A. Histórico do Git (39 commits auditados em `main`)
1. **Encontrado no histórico Git (Projeto Supabase Legado — Pré-Laravel):**
   - **Arquivo:** `.env` (raiz do repositório)
   - **Introduzido em:** `b52c968f35ac06660ab0b2e957be9d7b6550f39d` (`2026-12-24 20:48:35 -0300` — *"first commit"*)
   - **Presente também em:** `1304b94fde7a9b806ac944eaf1543fd46fd5512d` (`2026-12-24 20:57:07 -0300` — *"feat: ajustar cor"*)
   - **Removido da árvore em:** `d64c0e1026322ebdf6e222f24d597fd66b514d50` (`2026-12-24 21:41:14 -0300` — *"feat: ajustar frontend e migrar backend para laravel"*)
   - **Valores identificados (mascarados):**
     - `SUPABASE_PROJECT_ID` / `VITE_SUPABASE_PROJECT_ID`: `hzyycl***`
     - `SUPABASE_URL` / `VITE_SUPABASE_URL`: `https://hzyycl***.supabase.co`
     - `SUPABASE_PUBLISHABLE_KEY` / `VITE_SUPABASE_PUBLISHABLE_KEY`: `sb_pub***` (chave pública `publishable`, 46 caracteres — nenhuma chave `service_role` ou senha de banco foi commitada).
2. **Backend Laravel atual (`backend/.env` — Projeto Supabase `mpjqph***`):**
   - **Status no Git:** **LIMPO** — `backend/.env` e `frontend/.env` nunca foram commitados em nenhum dos 39 commits.

### B. Exposição Fora de Banda (Out-of-Band / Sessões de Suporte)
Embora não tenham entrado no Git, as credenciais abaixo do `backend/.env` foram compartilhadas em texto claro durante configuração/suporte e **devem ser tratadas como expostas e rotacionadas antes do go-live definitivo**:

| Credencial | Identificador Mascarado | Impacto se Comprometida | Prioridade |
| --- | --- | --- | --- |
| Senha PostgreSQL Supabase (`DB_PASSWORD`) | `Clinica***` (usuário `postgres.mpjqph***`) | Acesso direto de leitura/escrita ao banco de produção | **CRÍTICA (P0)** |
| Par S3 Supabase Storage (`AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY`) | `d8f827***` / `3cf53f***` | Leitura, upload e exclusão de laudos no bucket privado `exam-results` | **CRÍTICA (P0)** |
| Google OAuth (`GOOGLE_CLIENT_SECRET`) | `GOCSPX-***` (Client ID `812178***`) | Troca de códigos OAuth em nome da aplicação | **ALTA (P1)** |
| Chave Criptográfica Laravel (`APP_KEY`) | `base64:sbV5lb***` | Descriptografia de `patients.portal_password_encrypted` e cookies assinados | **ALTA (P1)** |
| Projeto Supabase Legado (`hzyycl***`) | `sb_pub***` (commit `b52c968f35`) | Acesso à API pública do projeto antigo caso ainda exista | **MÉDIA (P2)** |

---

## 2. Ordem Segura de Revogação e Rotação (Zero Downtime)

Execute na sequência abaixo para evitar falhas de conexão ou perda das senhas provisórias criptografadas do Portal do Paciente (`patients.portal_password_encrypted`).

### Passo 1 — Verificar / Encerrar Projeto Supabase Legado (`hzyycl***`)
- [ ] Acesse o [Painel da Supabase](https://supabase.com/dashboard) e verifique se o projeto legado `hzyycl***` ainda existe.
- [ ] Se não for mais utilizado, **pause ou exclua** o projeto `hzyycl***` (ou rotacione a `Publishable Key` em **Project Settings → API Keys**).

### Passo 2 — Rotacionar Senha do Banco PostgreSQL (`mpjqph***`)
- [ ] No Painel da Supabase do projeto ativo (`mpjqph***`), acesse **Project Settings → Database → Database password**.
- [ ] Clique em **Reset database password** e gere uma senha forte aleatória (mínimo 24 caracteres alfanuméricos; evite caracteres especiais que precisem de URL-encoding em DSNs como `@`, `#`, `/`, `:`).
- [ ] Atualize imediatamente `DB_PASSWORD` nas variáveis do **Railway** (e Render, se ainda ativo) e no seu `backend/.env` local.
- [ ] Valide o endpoint `GET /api/health`.

### Passo 3 — Revogar e Recriar Chaves S3 do Supabase Storage (`exam-results`)
- [ ] No Painel da Supabase (`mpjqph***`), acesse **Project Settings → Storage → S3 Access Keys**.
- [ ] Crie uma **nova** chave S3 (`New access key`) e copie o novo `Access key ID` e `Secret access key`.
- [ ] Atualize `AWS_ACCESS_KEY_ID` e `AWS_SECRET_ACCESS_KEY` no **Railway** e no `backend/.env` local.
- [ ] Teste a abertura/upload de um laudo em `/resultados` (URL assinada de 60s).
- [ ] Após confirmar funcionamento, **exclua/revogue** a chave antiga (`d8f827***`) no painel da Supabase.

### Passo 4 — Rotacionar `GOOGLE_CLIENT_SECRET` no Google Cloud Console
- [ ] Acesse **Google Cloud Console → APIs & Services → Credentials → OAuth 2.0 Client IDs** e abra o cliente `812178***`.
- [ ] Clique em **Add secret** (isso gera um novo `Client secret` mantendo o atual funcionando temporariamente).
- [ ] Atualize `GOOGLE_CLIENT_SECRET` no **Railway** e no `backend/.env` local.
- [ ] Confirme também que em **Authorized redirect URIs** constam apenas os domínios oficiais (`https://<dominio-api-railway>/api/auth/google/callback` e `http://localhost:8000/api/auth/google/callback` se usar dev local).
- [ ] Teste o botão **Continuar com Google** em `/entrar`.
- [ ] Volte ao Google Cloud Console e **exclua** o segredo antigo (`GOCSPX-***`).

### Passo 5 — Rotacionar `APP_KEY` do Laravel sem quebrar `portal_password_encrypted`
> **ATENÇÃO:** A coluna `patients.portal_password_encrypted` usa `Crypt::encryptString()` com a `APP_KEY` atual. Se você trocar `APP_KEY` sem informar `APP_PREVIOUS_KEYS`, o Laravel não conseguirá ler as senhas de protocolo já geradas até que o paciente gere nova senha.

1. [ ] Gere uma nova chave localmente sem sobrescrever o `.env` ainda:
   ```bash
   cd backend
   php artisan key:generate --show
   ```
2. [ ] No **Railway** (e no `backend/.env` local), configure simultaneamente:
   - `APP_PREVIOUS_KEYS=<valor_antigo_da_APP_KEY_incluindo_prefixo_base64:>`
   - `APP_KEY=<novo_valor_gerado_pelo_key:generate>`
3. [ ] Após o deploy no Railway, execute o comando de recriptografia criado no backend para migrar todos os registros de `patients.portal_password_encrypted` para a nova `APP_KEY`:
   ```bash
   php artisan security:reencrypt-portal-passwords
   ```
4. [ ] Remova `APP_PREVIOUS_KEYS` (deixe vazio) das variáveis do **Railway** e do `backend/.env` local.
5. [ ] *(Opcional — invalidação global de sessões de API)* Caso deseje forçar novo login de todos os tokens Bearer ativos do Sanctum:
   ```bash
   php artisan tinker --execute="Laravel\Sanctum\PersonalAccessToken::truncate();"
   ```

---

## 3. Variáveis Obrigatórias de Produção (Conferência Final)

### Railway (`backend/`)
- `APP_ENV=production`
- `APP_DEBUG=false`
- `LOG_CHANNEL=stderr`
- `LOG_LEVEL=error`
- `APP_KEY=base64:...` *(nova chave rotacionada)*
- `APP_URL=https://<seu-backend>.up.railway.app`
- `FRONTEND_URL=https://<seu-frontend>.vercel.app`
- `SANCTUM_STATEFUL_DOMAINS=<seu-frontend>.vercel.app`
- `SESSION_ENCRYPT=true` e `SESSION_SECURE_COOKIE=true`
- `DB_CONNECTION=pgsql`, `DB_PORT=6543`, `DB_SSLMODE=require`, `DB_EMULATE_PREPARES=true`

### Vercel (`frontend/`)
- Apenas `VITE_API_URL=https://<seu-backend>.up.railway.app/api`
- **Nenhuma** outra variável privada deve existir na Vercel com prefixo `VITE_`.

---

## 4. Limpeza Opcional do `.env` Legado no Histórico do Git (`git filter-repo`)

O histórico não foi reescrito automaticamente. Caso deseje expurgar completamente o arquivo `.env` legado dos commits `b52c968f35` e `1304b94fde`:

```powershell
# 1. Faça backup do repositório antes de reescrever o histórico
git clone --mirror https://github.com/brunocalazansca/clinica-calazans.git ../clinica-calazans-backup.git

# 2. Confirme que não há alterações pendentes na working tree
git status

# 3. Remova o arquivo `.env` da raiz de todos os commits do histórico
# (Instale git-filter-repo via `pip install git-filter-repo` se ainda não possuir)
git filter-repo --invert-paths --path .env --force

# 4. Reconecte o remote `origin` (o git-filter-repo remove o origin por segurança)
git remote add origin https://github.com/brunocalazansca/clinica-calazans.git

# 5. Envie o histórico limpo para o GitHub
git push origin --force --all
git push origin --force --tags
```
