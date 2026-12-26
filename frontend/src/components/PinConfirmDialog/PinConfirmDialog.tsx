import { useEffect, useState } from "react";
import { KeyRound, Loader2, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/Button/Button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/Dialog/Dialog";
import { Input } from "@/components/Input/Input";
import { Label } from "@/components/Label/Label";
import styles from "./PinConfirmDialog.module.scss";

export function PinConfirmDialog({
  open,
  onOpenChange,
  mode = "verify",
  title,
  description,
  onVerified,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode?: "verify" | "setup";
  title?: string;
  description?: string;
  onVerified?: () => void;
}) {
  const { setupPin, verifyPin, isDemo } = useAuth();
  const [activeMode, setActiveMode] = useState<"verify" | "setup">(mode);
  const [pin, setPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (open) {
      setActiveMode(mode);
      setPin("");
      setConfirmPin("");
      setError("");
    }
  }, [open, mode]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!/^\d{4,6}$/.test(pin)) {
      setError("Informe um PIN numérico entre 4 e 6 dígitos.");
      return;
    }

    if (activeMode === "setup" && pin !== confirmPin) {
      setError("Os dois PINs digitados precisam ser iguais.");
      return;
    }

    setBusy(true);
    try {
      if (activeMode === "setup") {
        await setupPin(pin);
        toast.success("PIN rápido salvo com sucesso.");
        if (onVerified) {
          onVerified();
        }
        onOpenChange(false);
      } else {
        await verifyPin(pin);
        toast.success("PIN confirmado com sucesso.");
        onVerified?.();
        onOpenChange(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível validar o PIN.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={styles.content}>
        <div className={styles.header}>
          <div className={styles.iconBox}>
            {activeMode === "setup" ? (
              <KeyRound className="h-5 w-5" />
            ) : (
              <ShieldCheck className="h-5 w-5" />
            )}
          </div>
          <div>
            <DialogTitle>
              {activeMode === "setup"
                ? (title ?? "Configurar PIN rápido")
                : (title ?? "Confirmar ação com PIN")}
            </DialogTitle>
            <DialogDescription>
              {activeMode === "setup"
                ? (description ?? "Defina um código numérico de 4 a 6 dígitos para agilizar ações na recepção.")
                : (description ?? "Digite seu PIN rápido para autorizar esta operação.")}
            </DialogDescription>
          </div>
        </div>

        <form onSubmit={handleSubmit} className={styles.form}>
          <div className={styles.field}>
            <Label htmlFor="quick-pin-input">
              {activeMode === "setup" ? "Novo PIN (4 a 6 dígitos)" : "PIN rápido"}
            </Label>
            <Input
              id="quick-pin-input"
              type="password"
              inputMode="numeric"
              maxLength={6}
              autoComplete="one-time-code"
              placeholder="••••"
              className={styles.pinInput}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
              required
            />
          </div>

          {activeMode === "setup" && (
            <div className={styles.field}>
              <Label htmlFor="quick-pin-confirm">Confirmar PIN</Label>
              <Input
                id="quick-pin-confirm"
                type="password"
                inputMode="numeric"
                maxLength={6}
                autoComplete="one-time-code"
                placeholder="••••"
                className={styles.pinInput}
                value={confirmPin}
                onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
                required
              />
            </div>
          )}

          {isDemo && activeMode === "verify" && (
            <p className={styles.hint}>Modo demonstração: PIN padrão 1234 (ou o PIN configurado).</p>
          )}

          {error && (
            <p role="alert" className={styles.errorBox}>
              {error}
            </p>
          )}

          <div className={styles.actions}>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={busy}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              {activeMode === "setup" ? "Salvar PIN" : "Confirmar PIN"}
            </Button>
          </div>

          <div className={styles.switchMode}>
            {activeMode === "verify" ? (
              <button
                type="button"
                className={styles.switchLink}
                onClick={() => {
                  setActiveMode("setup");
                  setError("");
                }}
              >
                Configurar ou alterar meu PIN rápido
              </button>
            ) : (
              <button
                type="button"
                className={styles.switchLink}
                onClick={() => {
                  setActiveMode("verify");
                  setError("");
                }}
              >
                Já tenho PIN — voltar para verificação
              </button>
            )}
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
