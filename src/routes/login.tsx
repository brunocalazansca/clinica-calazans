import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { LovableMark } from "@lovable.dev/cloud-auth-js/react";
import { ShieldCheck, ArrowRight } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";
import { Brand } from "@/components/clinic/layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { clinicHead } from "@/lib/clinic-head";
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
  const navigate = useNavigate(),
    query = useQueryClient();
  const [mode, setMode] = useState<"login" | "signup" | "forgot">("login"),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [name, setName] = useState(""),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [error, setError] = useState(""),
    [ready, setReady] = useState(false);
  useEffect(() => {
    setReady(true);
    void supabase.auth.getSession().then(({ data }) => {
      if (data.session) void navigate({ to: "/", replace: true });
    });
  }, [navigate]);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      if (mode === "forgot") {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: window.location.origin + "/reset-password",
        });
        if (error) throw error;
        setMessage(
          "Se houver uma conta com este e-mail, você receberá um link para redefinir a senha.",
        );
      } else if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { data: { full_name: name }, emailRedirectTo: window.location.origin },
        });
        if (error) throw error;
        if (!data.session)
          setMessage(
            "Confira seu e-mail e confirme o cadastro antes de entrar. Novas contas recebem acesso de paciente.",
          );
        else {
          query.clear();
          await navigate({ to: "/", replace: true });
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        query.clear();
        await navigate({ to: "/", replace: true });
      }
    } catch (e) {
      setError(
        e instanceof Error && e.message.includes("Invalid login")
          ? "E-mail ou senha incorretos."
          : e instanceof Error && e.message.includes("Email not confirmed")
            ? "Confirme seu e-mail antes de entrar."
            : "Não foi possível concluir. Confira seus dados e tente novamente.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function social(provider: "google" | "lovable") {
    setBusy(true);
    setError("");
    try {
      const result = await lovable.auth.signInWithOAuth(provider, {
        redirect_uri: window.location.origin,
      });
      if (result.error) throw result.error;
      if (!result.redirected) {
        query.clear();
        await navigate({ to: "/", replace: true });
      }
    } catch {
      setError("Não foi possível entrar com este serviço. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="auth-page" data-testid={ready ? "auth-ready" : "auth-loading"}>
      <aside className="auth-story">
        <Brand variant="auth" />
        <div>
          <span className="eyebrow">CALAZANS MEDICINA E DIAGNÓSTICO</span>
          <h1>
            Mais organização.
            <br />
            Mais tempo
            <br />
            para cuidar.
          </h1>
          <p>Um espaço seguro para conectar pacientes, profissionais e cada etapa do cuidado.</p>
          <div className="auth-trust">
            <ShieldCheck />
            <span>
              Seus resultados e informações
              <br />
              acessíveis apenas a quem tem permissão.
            </span>
          </div>
        </div>
        <small>Feito para cuidar melhor.</small>
      </aside>
      <main className="auth-main">
        <section className="auth-card">
          <Link to="/" className="text-link">
            ← Explorar demonstração
          </Link>
          <h2>
            {mode === "signup"
              ? "Crie sua conta"
              : mode === "forgot"
                ? "Recupere seu acesso"
                : "Bem-vindo de volta"}
          </h2>
          <p>
            {mode === "signup"
              ? "Cadastre-se para acessar o portal do paciente."
              : mode === "forgot"
                ? "Enviaremos um link para definir uma nova senha."
                : "Entre para acessar seu espaço na clínica."}
          </p>
          {mode !== "forgot" && (
            <div className="auth-providers">
              <Button
                variant="outline"
                className="google-button"
                disabled={busy}
                onClick={() => {
                  void social("google");
                }}
              >
                <GoogleMark />
                Continuar com Google
              </Button>
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => {
                  void social("lovable");
                }}
              >
                <LovableMark />
                Continuar com Lovable
              </Button>
              <div className="auth-divider">ou use seu e-mail</div>
            </div>
          )}
          <form onSubmit={submit}>
            {mode === "signup" && (
              <div className="form-field">
                <Label htmlFor="full-name">Nome completo</Label>
                <Input
                  id="full-name"
                  autoComplete="name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
            )}
            <div className="form-field">
              <Label htmlFor="email">E-mail</Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            {mode !== "forgot" && (
              <div className="form-field">
                <Label htmlFor="password">Senha</Label>
                <Input
                  id="password"
                  type="password"
                  minLength={6}
                  autoComplete={mode === "signup" ? "new-password" : "current-password"}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
            )}
            {mode === "login" && (
              <button
                type="button"
                className="text-link"
                onClick={() => {
                  setMode("forgot");
                  setMessage("");
                  setError("");
                }}
              >
                Esqueci minha senha
              </button>
            )}
            {message && (
              <p role="status" className="auth-message">
                {message}
              </p>
            )}
            {error && (
              <p role="alert" className="auth-error">
                {error}
              </p>
            )}
            <Button type="submit" disabled={busy} className="auth-submit">
              {busy
                ? "Aguarde…"
                : mode === "signup"
                  ? "Cadastrar"
                  : mode === "forgot"
                    ? "Enviar link"
                    : "Entrar"}
              <ArrowRight size={16} />
            </Button>
          </form>
          <div className="auth-switch">
            {mode === "login" ? "Ainda não tem uma conta? " : ""}
            <button
              onClick={() => {
                setMode(mode === "login" ? "signup" : "login");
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
