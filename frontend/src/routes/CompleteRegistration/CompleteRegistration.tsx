import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { AlertCircle, ArrowRight, KeyRound, Loader2, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import {
  buildClinicSessionFromUser,
  completeRegistration,
  getAuthToken,
} from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { Brand } from "@/components/Brand/Brand";
import { Button } from "@/components/Button/Button";
import { Input } from "@/components/Input/Input";
import { Label } from "@/components/Label/Label";
import { StatusBadge } from "@/components/StatusBadge/StatusBadge";
import { clinicHead } from "@/lib/clinic-head";
import { maskCpf, maskPhone } from "@/lib/masks";
import { getDefaultRouteTarget, getRoleLabel } from "@/lib/permissions";
import styles from "./CompleteRegistration.module.scss";

export const Route = createFileRoute("/complete-registration")({
  validateSearch: z.object({
    token: z.string().optional(),
    email: z.string().optional(),
  }),
  head: () =>
    clinicHead(
      "Finalizar Cadastro",
      "Conclua a ativação do seu acesso profissional na Calazans Medicina e Diagnóstico.",
    ),
  component: CompleteRegistrationPage,
});

function CompleteRegistrationPage() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user, refreshUser } = useAuth();

  const hasInviteLink = Boolean(search.token);
  const isPostGoogleMode = Boolean(getAuthToken()) && !hasInviteLink;

  const [email, setEmail] = useState(search.email ?? user?.email ?? "");
  const [token, setToken] = useState(search.token ?? "");
  const [password, setPassword] = useState("");
  const [passwordConfirmation, setPasswordConfirmation] = useState("");
  const [cpf, setCpf] = useState(user?.cpf ? maskCpf(user.cpf) : "");
  const [phone, setPhone] = useState(user?.phone ? maskPhone(user.phone) : "");
  const [quickPin, setQuickPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (search.email) setEmail(search.email);
    if (search.token) setToken(search.token);
  }, [search.email, search.token]);

  useEffect(() => {
    if (isPostGoogleMode && !user) {
      void refreshUser();
    }
  }, [isPostGoogleMode, user, refreshUser]);

  useEffect(() => {
    if (user?.cpf && !cpf) setCpf(maskCpf(user.cpf));
    if (user?.phone && !phone) setPhone(maskPhone(user.phone));
    if (user?.email && !email) setEmail(user.email);
  }, [user, cpf, phone, email]);

  useEffect(() => {
    if (isPostGoogleMode && user && !user.needs_onboarding) {
      void navigate({ ...getDefaultRouteTarget(user.role), replace: true });
    }
  }, [isPostGoogleMode, user, navigate]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    if (!isPostGoogleMode) {
      if (!email.trim() || !token.trim()) {
        setError("Link de ativação incompleto. Solicite um novo link à administração.");
        return;
      }
      if (password.length < 6) {
        setError("A senha deve ter pelo menos 6 caracteres.");
        return;
      }
      if (password !== passwordConfirmation) {
        setError("A confirmação de senha não confere.");
        return;
      }
    }

    if (!/^\d{4,6}$/.test(quickPin)) {
      setError("O PIN rápido deve conter de 4 a 6 dígitos numéricos.");
      return;
    }

    setBusy(true);
    try {
      const res = await completeRegistration(
        isPostGoogleMode
          ? {
              cpf: cpf.trim(),
              phone: phone.trim(),
              quick_pin: quickPin,
            }
          : {
              email: email.trim(),
              token: token.trim(),
              password,
              password_confirmation: passwordConfirmation,
              cpf: cpf.trim(),
              phone: phone.trim(),
              quick_pin: quickPin,
            },
      );

      queryClient.setQueryData(["clinic"], buildClinicSessionFromUser(res.user));
      void queryClient.invalidateQueries({ queryKey: ["records", "doctors"] });
      void queryClient.invalidateQueries({ queryKey: ["records", "employees"] });
      void queryClient.invalidateQueries({ queryKey: ["lookup", "doctors"] });
      void queryClient.invalidateQueries({ queryKey: ["lookup", "employees"] });
      toast.success("Cadastro finalizado com sucesso! Bem-vindo(a).");
      await navigate({ ...getDefaultRouteTarget(res.user.role), replace: true });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível finalizar seu cadastro. Confira os dados e tente novamente.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className={styles.screen}>
      <section className={styles.card}>
        <Brand variant="auth" />

        <div className={styles.header}>
          <span className={styles.goldRule} aria-hidden="true" />
          <h1 className={styles.title}>Finalizar cadastro</h1>
          <p className={styles.subtitle}>
            {isPostGoogleMode
              ? "Complete seus dados profissionais e defina seu PIN rápido para iniciar o acesso."
              : "Defina sua senha de acesso, complete seus dados e configure seu PIN rápido."}
          </p>
        </div>

        {isPostGoogleMode && user && (
          <div className={styles.welcomeBanner}>
            <div>
              <strong className={styles.welcomeName}>{user.name}</strong>
              <span className={styles.welcomeEmail}>{user.email}</span>
            </div>
            <StatusBadge value={getRoleLabel(user.role)} tone="info" />
          </div>
        )}

        <form className={styles.form} onSubmit={handleSubmit}>
          {!isPostGoogleMode && (
            <>
              <div className={styles.field}>
                <Label htmlFor="complete-email" className={styles.label}>
                  E-mail profissional
                </Label>
                <Input
                  id="complete-email"
                  type="email"
                  required
                  readOnly={Boolean(search.email)}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>

              {!search.token && (
                <div className={styles.field}>
                  <Label htmlFor="complete-token" className={styles.label}>
                    Código de ativação
                  </Label>
                  <Input
                    id="complete-token"
                    required
                    placeholder="Cole o token recebido da administração"
                    value={token}
                    onChange={(e) => setToken(e.target.value)}
                  />
                </div>
              )}

              <div className={styles.twoCols}>
                <div className={styles.field}>
                  <Label htmlFor="complete-password" className={styles.label}>
                    Nova senha
                  </Label>
                  <Input
                    id="complete-password"
                    type="password"
                    minLength={6}
                    required
                    autoComplete="new-password"
                    placeholder="Mínimo 6 caracteres"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </div>

                <div className={styles.field}>
                  <Label htmlFor="complete-password-confirm" className={styles.label}>
                    Confirmar senha
                  </Label>
                  <Input
                    id="complete-password-confirm"
                    type="password"
                    minLength={6}
                    required
                    autoComplete="new-password"
                    placeholder="Repita a senha"
                    value={passwordConfirmation}
                    onChange={(e) => setPasswordConfirmation(e.target.value)}
                  />
                </div>
              </div>
            </>
          )}

          <div className={styles.twoCols}>
            <div className={styles.field}>
              <Label htmlFor="complete-cpf" className={styles.label}>
                CPF
              </Label>
              <Input
                id="complete-cpf"
                required
                inputMode="numeric"
                placeholder="000.000.000-00"
                value={cpf}
                onChange={(e) => setCpf(maskCpf(e.target.value))}
              />
            </div>

            <div className={styles.field}>
              <Label htmlFor="complete-phone" className={styles.label}>
                Telefone / WhatsApp
              </Label>
              <Input
                id="complete-phone"
                required
                inputMode="tel"
                placeholder="(61) 99999-0000"
                value={phone}
                onChange={(e) => setPhone(maskPhone(e.target.value))}
              />
            </div>
          </div>

          <div className={styles.field}>
            <Label htmlFor="complete-pin" className={styles.label}>
              <span className="inline-flex items-center gap-1.5">
                <KeyRound className="h-3.5 w-3.5 text-primary" />
                PIN Rápido (4 a 6 dígitos)
              </span>
            </Label>
            <Input
              id="complete-pin"
              type="password"
              inputMode="numeric"
              maxLength={6}
              required
              placeholder="••••"
              value={quickPin}
              onChange={(e) => setQuickPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
            />
            <span className={styles.hint}>
              Utilizado para confirmações rápidas na recepção e retificações clínicas.
            </span>
          </div>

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
                Ativando acesso…
              </>
            ) : (
              <>
                <ShieldCheck className="h-4 w-4" />
                Concluir e acessar sistema
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </Button>
        </form>

        {!isPostGoogleMode && (
          <div className={styles.footer}>
            <Link to="/login" className={styles.backLink}>
              Voltar para tela de login
            </Link>
          </div>
        )}
      </section>
    </main>
  );
}
