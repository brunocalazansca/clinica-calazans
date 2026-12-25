import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { updatePassword } from "@/lib/api";
import { Brand } from "@/components/Brand/Brand";
import { Button } from "@/components/Button/Button";
import { Input } from "@/components/Input/Input";
import { Label } from "@/components/Label/Label";
import { clinicHead } from "@/lib/clinic-head";
import styles from "./ResetPassword.module.scss";

export const Route = createFileRoute("/reset-password")({
  head: () => clinicHead("Nova senha", "Redefina sua senha com o link enviado por e-mail."),
  component: Reset,
});

function Reset() {
  const [recovery, setRecovery] = useState(false);
  const [token, setToken] = useState<string | undefined>();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [message, setMessage] = useState("");
  const [isError, setIsError] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const hashParams = new URLSearchParams(window.location.hash.slice(1));
    const searchParams = new URLSearchParams(window.location.search);
    const recoveryToken = searchParams.get("token") ?? hashParams.get("token") ?? undefined;
    setToken(recoveryToken);
    setRecovery(hashParams.get("type") === "recovery" || Boolean(recoveryToken));
  }, []);

  return (
    <main className={styles.screen}>
      <section className={styles.card}>
        <Brand variant="auth" />
        <div className={styles.header}>
          <h1 className={styles.title}>Definir nova senha</h1>
          <p className={styles.subtitle}>Escolha uma senha segura com pelo menos 6 dígitos.</p>
        </div>

        {recovery ? (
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
                await updatePassword(password, token);
                setMessage("Senha alterada com sucesso.");
              } catch {
                setIsError(true);
                setMessage("Não foi possível alterar a senha. Solicite um novo link.");
              }
              setBusy(false);
            }}
          >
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
              <p role="status" className={isError ? styles.errorMsg : styles.statusMsg}>
                {message}
              </p>
            )}
            <Button disabled={busy} className={styles.submitBtn}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              Salvar nova senha
            </Button>
          </form>
        ) : (
          <p className={styles.infoBox}>
            Abra o link de recuperação recebido por e-mail para redefinir sua senha.
          </p>
        )}

        <div className={styles.footer}>
          <Link to="/login" className={styles.backLink}>
            Voltar para entrar
          </Link>
        </div>
      </section>
    </main>
  );
}
