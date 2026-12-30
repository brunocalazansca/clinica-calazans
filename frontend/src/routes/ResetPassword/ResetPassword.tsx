import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import { z } from "zod";
import { useAuth } from "@/contexts/AuthContext";
import { Brand } from "@/components/Brand/Brand";
import { Button } from "@/components/Button/Button";
import { Input } from "@/components/Input/Input";
import { Label } from "@/components/Label/Label";
import { clinicHead } from "@/lib/clinic-head";
import styles from "./ResetPassword.module.scss";

export const Route = createFileRoute("/redefinir-senha")({
  validateSearch: z.object({
    email: z.string().optional(),
    token: z.string().optional(),
  }),
  head: () => clinicHead("Nova senha", "Redefina sua senha com o link enviado por e-mail."),
  component: Reset,
});

function Reset() {
  const search = Route.useSearch();
  const { resetPassword } = useAuth();
  const [email, setEmail] = useState(search.email ?? "");
  const [token, setToken] = useState(search.token ?? "");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [message, setMessage] = useState("");
  const [isError, setIsError] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const hashParams = new URLSearchParams(window.location.hash.slice(1));
    const searchParams = new URLSearchParams(window.location.search);
    const recoveryToken = search.token ?? searchParams.get("token") ?? hashParams.get("token") ?? "";
    const recoveryEmail = search.email ?? searchParams.get("email") ?? "";
    if (recoveryToken) setToken(recoveryToken);
    if (recoveryEmail) setEmail(recoveryEmail);
  }, [search.email, search.token]);

  return (
    <main className={styles.screen}>
      <section className={styles.card}>
        <Brand variant="auth" />
        <div className={styles.header}>
          <span className={styles.goldRule} aria-hidden="true" />
          <h1 className={styles.title}>Definir nova senha</h1>
          <p className={styles.subtitle}>
            Informe seu e-mail, o código recebido e escolha uma nova senha
          </p>
        </div>

        <form
          className={styles.form}
          onSubmit={async (e) => {
            e.preventDefault();
            if (password !== confirm) {
              setIsError(true);
              setMessage("As senhas precisam ser iguais.");
              return;
            }
            setBusy(true);
            setIsError(false);
            try {
              const res = await resetPassword({ email, token, password });
              setMessage(res.message);
            } catch (err) {
              setIsError(true);
              setMessage(
                err instanceof Error
                  ? err.message
                  : "Não foi possível alterar a senha. Solicite um novo link.",
              );
            }
            setBusy(false);
          }}
        >
          <div className={styles.field}>
            <Label htmlFor="reset-email" className={styles.label}>
              E-mail da conta
            </Label>
            <Input
              id="reset-email"
              type="email"
              required
              autoComplete="email"
              placeholder="nome@calazans.med.br"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div className={styles.field}>
            <Label htmlFor="reset-token" className={styles.label}>
              Código / Token de recuperação
            </Label>
            <Input
              id="reset-token"
              required
              placeholder="Cole o token recebido"
              value={token}
              onChange={(e) => setToken(e.target.value)}
            />
          </div>
          <div className={styles.field}>
            <Label htmlFor="new-password" className={styles.label}>
              Nova senha
            </Label>
            <Input
              id="new-password"
              type="password"
              minLength={6}
              required
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          <div className={styles.field}>
            <Label htmlFor="confirm-password" className={styles.label}>
              Confirmar nova senha
            </Label>
            <Input
              id="confirm-password"
              type="password"
              minLength={6}
              required
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
          </div>
          {message && (
            <p
              role={isError ? "alert" : "status"}
              className={isError ? styles.errorMsg : styles.statusMsg}
            >
              {isError ? (
                <AlertCircle className={styles.msgIcon} />
              ) : (
                <CheckCircle2 className={styles.msgIcon} />
              )}
              <span>{message}</span>
            </p>
          )}
          <Button disabled={busy} className={styles.submitBtn}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            Salvar nova senha
          </Button>
        </form>

        <div className={styles.footer}>
          <Link to="/entrar" className={styles.backLink}>
            Voltar para entrar
          </Link>
        </div>
      </section>
    </main>
  );
}
