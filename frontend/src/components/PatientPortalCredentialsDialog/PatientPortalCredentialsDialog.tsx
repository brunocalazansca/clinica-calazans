import { useState } from "react";
import { Check, Copy, KeyRound, Loader2, Printer } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/Dialog/Dialog";
import { Button } from "@/components/Button/Button";
import { getDefaultPortalLoginUrl, patientPortalProtocolPdf } from "@/lib/clinic-pdf";
import styles from "./PatientPortalCredentialsDialog.module.scss";

export interface PatientPortalCredentialsInfo {
  patientName: string;
  patientCpf?: string | null;
  username: string;
  password: string;
  isReset?: boolean;
}

export function PatientPortalCredentialsDialog({
  credentials,
  onClose,
}: {
  credentials: PatientPortalCredentialsInfo | null;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [printing, setPrinting] = useState(false);

  async function handleCopy() {
    if (!credentials) return;
    const portalUrl = getDefaultPortalLoginUrl();
    const text = [
      "Calazans Medicina e Diagnóstico — Portal do Paciente",
      `Paciente: ${credentials.patientName}`,
      `Endereço: ${portalUrl}`,
      `Usuário: ${credentials.username} (ou CPF)`,
      `Senha provisória: ${credentials.password}`,
    ].join("\n");

    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      toast.success("Dados de acesso copiados!");
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.info("Não foi possível copiar automaticamente. Anote os dados exibidos.");
    }
  }

  async function handlePrint() {
    if (!credentials) return;
    setPrinting(true);
    try {
      await patientPortalProtocolPdf({
        patientName: credentials.patientName,
        patientCpf: credentials.patientCpf ?? null,
        username: credentials.username,
        password: credentials.password,
      });
      toast.success("Protocolo de acesso gerado em PDF.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível gerar o PDF do protocolo.");
    } finally {
      setPrinting(false);
    }
  }

  return (
    <Dialog open={Boolean(credentials)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-primary" />
            {credentials?.isReset
              ? "Nova senha do Portal do Paciente"
              : "Acesso ao Portal do Paciente criado"}
          </DialogTitle>
          <DialogDescription>
            Entregue estas credenciais para <strong>{credentials?.patientName}</strong> acessar seus
            resultados de exames. A senha provisória é exibida apenas neste momento.
          </DialogDescription>
        </DialogHeader>

        {credentials && (
          <div className={styles.body}>
            <div className={styles.card}>
              <div className={styles.row}>
                <span className={styles.label}>Usuário</span>
                <span className={styles.code}>{credentials.username}</span>
              </div>
              <div className={styles.divider} />
              <div className={styles.row}>
                <span className={styles.label}>Senha provisória</span>
                <span className={styles.passwordCode}>{credentials.password}</span>
              </div>
            </div>

            <p className={styles.note}>
              O paciente também pode entrar informando o <strong>CPF</strong> no campo de
              identificação. Clique em <strong>Imprimir protocolo de acesso</strong> para gerar o
              comprovante com QR Code.
            </p>

            <div className={styles.actions}>
              <Button type="button" variant="outline" onClick={onClose}>
                Fechar
              </Button>
              <Button type="button" variant="outline" onClick={() => void handleCopy()}>
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                {copied ? "Copiado" : "Copiar dados"}
              </Button>
              <Button type="button" disabled={printing} onClick={() => void handlePrint()}>
                {printing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Printer className="h-4 w-4" />
                )}
                Imprimir protocolo de acesso
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
