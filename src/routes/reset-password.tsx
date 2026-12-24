import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Brand } from "@/components/clinic/layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { clinicHead } from "@/lib/clinic-head";
export const Route = createFileRoute("/reset-password")({
  head: () => clinicHead("Nova senha", "Redefina sua senha com o link enviado por e-mail."),
  component: Reset,
});
function Reset() {
  const [recovery, setRecovery] = useState(false),
    [password, setPassword] = useState(""),
    [confirm, setConfirm] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    const type = new URLSearchParams(window.location.hash.slice(1)).get("type");
    setRecovery(type === "recovery");
  }, []);
  return (
    <main className="loading-page">
      <section className="auth-card">
        <Brand variant="auth" />
        <h1>Definir nova senha</h1>
        {recovery ? (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (password !== confirm) {
                setMessage("As senhas precisam ser iguais.");
                return;
              }
              setBusy(true);
              const { error } = await supabase.auth.updateUser({ password });
              setMessage(
                error
                  ? "Não foi possível alterar a senha. Solicite um novo link."
                  : "Senha alterada com sucesso.",
              );
              setBusy(false);
            }}
          >
            <Label htmlFor="new-password">Nova senha</Label>
            <Input
              id="new-password"
              type="password"
              minLength={6}
              required
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <Label htmlFor="confirm-password">Confirmar nova senha</Label>
            <Input
              id="confirm-password"
              type="password"
              minLength={6}
              required
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
            <Button disabled={busy}>Salvar nova senha</Button>
            <p role="status">{message}</p>
          </form>
        ) : (
          <p>Abra o link de recuperação recebido por e-mail para redefinir sua senha.</p>
        )}
        <Link to="/login">Voltar para entrar</Link>
      </section>
    </main>
  );
}
