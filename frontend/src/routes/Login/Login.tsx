import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertCircle, ArrowRight, CheckCircle2, Loader2, Mail, ShieldCheck } from "lucide-react";
import { motion } from "framer-motion";
import {
  buildClinicSessionFromUser,
  getSession,
  setAuthToken,
  signInWithOAuth,
  signInWithPassword,
  signUp,
} from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { Brand } from "@/components/Brand/Brand";
import { Button } from "@/components/Button/Button";
import { Input } from "@/components/Input/Input";
import { Label } from "@/components/Label/Label";
import { clinicHead } from "@/lib/clinic-head";
import { maskCpf, maskPhone } from "@/lib/masks";
import styles from "./Login.module.scss";

export const Route = createFileRoute("/login")({
  head: () =>
    clinicHead("Acesso", "Entre na sua conta ou cadastre-se para acessar o portal do paciente."),
  component: LoginPage,
});

function GoogleMark() {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}

function LoginPage() {
  const navigate = useNavigate();
  const query = useQueryClient();
  const { forgotPassword } = useAuth();
  const [mode, setMode] = useState<"login" | "signup" | "forgot">("login");
  const [showEmailForm, setShowEmailForm] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [cpf, setCpf] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [recoveryLink, setRecoveryLink] = useState("");
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setReady(true);

    // Handle redirect back from Laravel Google OAuth callback (#token=... or #oauth_error=...)
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const oauthToken = hashParams.get("token");
    const oauthError = hashParams.get("oauth_error");
    const needsOnboarding = hashParams.get("needs_onboarding") === "1";

    if (oauthToken) {
      setAuthToken(oauthToken);
      window.history.replaceState(null, "", window.location.pathname);
      query.clear();
      void navigate({
        to: needsOnboarding ? "/complete-registration" : "/",
        replace: true,
      });
      return;
    }

    if (oauthError) {
      setError(oauthError);
      window.history.replaceState(null, "", window.location.pathname);
    }

    void getSession().then((session) => {
      if (session) void navigate({ to: "/", replace: true });
    });
  }, [navigate, query]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    setRecoveryLink("");
    try {
      if (mode === "forgot") {
        const res = await forgotPassword(email);
        setMessage(res.message);
        if (res.dev_token) {
          setRecoveryLink(
            `/reset-password?email=${encodeURIComponent(email)}&token=${encodeURIComponent(res.dev_token)}`,
          );
        }
      } else if (mode === "signup") {
        const data = await signUp({ email, password, full_name: name, cpf, phone });
        if (!data.token) {
          setMessage(
            "Confira seu e-mail e confirme o cadastro antes de entrar. Novas contas recebem acesso de paciente.",
          );
        } else {
          query.clear();
          query.setQueryData(["clinic"], buildClinicSessionFromUser(data.user));
          await navigate({ to: "/", replace: true });
        }
      } else {
        const data = await signInWithPassword(email, password);
        if (data.first_access_required && data.activation_token) {
          await navigate({
            to: "/complete-registration",
            search: {
              email: data.user.email ?? email,
              token: data.activation_token,
            },
            replace: true,
          });
          return;
        }
        query.clear();
        query.setQueryData(["clinic"], buildClinicSessionFromUser(data.user));
        await navigate({ to: "/", replace: true });
      }
    } catch (e) {
      setError(
        e instanceof Error && e.message.includes("Invalid login")
          ? "E-mail ou senha incorretos."
          : e instanceof Error && e.message.includes("Email not confirmed")
            ? "Confirme seu e-mail antes de entrar."
            : e instanceof Error && e.message
              ? e.message
              : "Não foi possível concluir. Confira seus dados e tente novamente.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function social(provider: "google") {
    setBusy(true);
    setError("");
    try {
      await signInWithOAuth(provider);
    } catch {
      setError("Não foi possível entrar com este serviço. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  const formVisible = mode !== "login" || showEmailForm;

  return (
    <div className={styles.layout} data-testid={ready ? "auth-ready" : "auth-loading"}>
      <aside className={styles.aside}>
        <Brand variant="auth" />
        <div className={styles.story}>
          <span className={styles.goldRule} aria-hidden="true" />
          <span className={styles.eyebrow}>Calazans Medicina e Diagnóstico</span>
          <h1 className={styles.headline}>Prontuário, agenda e exames em um só lugar</h1>
          <p className={styles.lead}>
            Um ambiente seguro para conectar pacientes, recepção e corpo clínico em cada etapa do
            atendimento.
          </p>
          <div className={styles.securityBox}>
            <ShieldCheck className={styles.securityIcon} />
            <span>
              Resultados de exames e dados clínicos acessíveis somente a usuários autorizados.
            </span>
          </div>
        </div>
        <small className={styles.copyright}>© 2026 Calazans Medicina e Diagnóstico</small>
      </aside>

      <main className={styles.main}>
        <div className={styles.mobileBrand}>
          <Brand variant="auth" />
        </div>
        <section className={styles.card}>
          <div className={styles.header}>
            <h2 className={styles.title}>
              {mode === "signup"
                ? "Criar conta de paciente"
                : mode === "forgot"
                  ? "Recuperar acesso"
                  : "Entrar no sistema"}
            </h2>
            <p className={styles.subtitle}>
              {mode === "signup"
                ? "Acesse e baixe seus laudos de exames liberados com segurança"
                : mode === "forgot"
                  ? "Enviaremos as instruções para redefinir sua senha"
                  : "Use sua conta institucional ou de paciente"}
            </p>
          </div>

          {mode !== "forgot" && (
            <div className={styles.socialStack}>
              <Button
                type="button"
                variant="outline"
                className={styles.googleBtn}
                disabled={busy}
                onClick={() => {
                  void social("google");
                }}
              >
                <GoogleMark />
                Continuar com Google
              </Button>
              {mode === "login" && !showEmailForm && (
                <Button
                  type="button"
                  variant="outline"
                  className={styles.ssoBtn}
                  disabled={busy}
                  onClick={() => {
                    setShowEmailForm(true);
                    setError("");
                  }}
                >
                  <Mail className={styles.ssoIcon} />
                  Entrar com usuário, CPF ou e-mail
                </Button>
              )}
              {formVisible && (
                <div className={styles.divider}>
                  <div className={styles.dividerLineWrap}>
                    <span className={styles.dividerLine} />
                  </div>
                  <div className={styles.dividerTextWrap}>
                    <span className={styles.dividerText}>
                      {mode === "login" ? "ou entre com suas credenciais" : "ou use seu e-mail"}
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}

          {!formVisible && error && (
            <p role="alert" className={styles.errorMsg}>
              <AlertCircle className={styles.msgIcon} />
              <span>{error}</span>
            </p>
          )}

          {formVisible && (
            <motion.form
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.16 }}
              onSubmit={submit}
              className={styles.form}
            >
              {mode === "signup" && (
                <>
                  <div className={styles.field}>
                    <Label htmlFor="full-name" className={styles.label}>
                      Nome completo
                    </Label>
                    <Input
                      id="full-name"
                      placeholder="Ex.: Maria Clara Souza"
                      autoComplete="name"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                    />
                  </div>

                  <div className={styles.field}>
                    <Label htmlFor="cpf" className={styles.label}>
                      CPF
                    </Label>
                    <Input
                      id="cpf"
                      placeholder="000.000.000-00"
                      inputMode="numeric"
                      value={cpf}
                      onChange={(e) => setCpf(maskCpf(e.target.value))}
                    />
                  </div>

                  <div className={styles.field}>
                    <Label htmlFor="phone" className={styles.label}>
                      Telefone / WhatsApp
                    </Label>
                    <Input
                      id="phone"
                      placeholder="(61) 99999-0000"
                      inputMode="tel"
                      value={phone}
                      onChange={(e) => setPhone(maskPhone(e.target.value))}
                    />
                  </div>
                </>
              )}

              <div className={styles.field}>
                <Label htmlFor="email" className={styles.label}>
                  {mode === "login" ? "E-mail, Usuário ou CPF" : "E-mail"}
                </Label>
                <Input
                  id="email"
                  type={mode === "login" ? "text" : "email"}
                  placeholder={
                    mode === "login"
                      ? "seu@email.com, nome.sobrenome ou CPF"
                      : "nome@calazans.med.br"
                  }
                  autoComplete={mode === "login" ? "username" : "email"}
                  autoFocus={mode === "login" && showEmailForm}
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>

              {mode !== "forgot" && (
                <div className={styles.field}>
                  <div className={styles.fieldRow}>
                    <Label htmlFor="password" className={styles.label}>
                      Senha
                    </Label>
                    {mode === "login" && (
                      <button
                        type="button"
                        className={styles.inlineLink}
                        onClick={() => {
                          setMode("forgot");
                          setMessage("");
                          setError("");
                        }}
                      >
                        Esqueci minha senha
                      </button>
                    )}
                  </div>
                  <Input
                    id="password"
                    type="password"
                    placeholder="••••••••"
                    minLength={6}
                    autoComplete={mode === "signup" ? "new-password" : "current-password"}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </div>
              )}

              {message && (
                <p role="status" className={styles.statusMsg}>
                  <CheckCircle2 className={styles.msgIcon} />
                  <span>
                    {message}
                    {recoveryLink && (
                      <>
                        {" "}
                        <Link
                          to="/reset-password"
                          search={{
                            email,
                            token:
                              new URLSearchParams(recoveryLink.split("?")[1] ?? "").get("token") ??
                              undefined,
                          }}
                          className={styles.inlineLink}
                        >
                          Redefinir senha agora
                        </Link>
                      </>
                    )}
                  </span>
                </p>
              )}

              {error && (
                <p role="alert" className={styles.errorMsg}>
                  <AlertCircle className={styles.msgIcon} />
                  <span>{error}</span>
                </p>
              )}

              <Button type="submit" disabled={busy} className={styles.submitBtn}>
                {busy ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Aguarde…
                  </>
                ) : (
                  <>
                    {mode === "signup"
                      ? "Criar conta"
                      : mode === "forgot"
                        ? "Enviar link"
                        : "Entrar"}
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </Button>
            </motion.form>
          )}

          <div className={styles.footer}>
            {mode === "login" ? "Ainda não tem uma conta? " : ""}
            <button
              type="button"
              className={styles.switchBtn}
              onClick={() => {
                const nextMode = mode === "login" ? "signup" : "login";
                setMode(nextMode);
                if (nextMode === "login") setShowEmailForm(false);
                setMessage("");
                setError("");
              }}
            >
              {mode === "login" ? "Criar conta" : "Voltar para entrar"}
            </button>
          </div>
        </section>
      </main>
    </div>
  );
}
