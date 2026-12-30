import { cn } from "@/lib/utils";
import styles from "./StatusBadge.module.scss";

export type StatusTone = "success" | "warning" | "info" | "danger" | "neutral";

function resolveStatusTone(value: string): StatusTone {
  if (
    [
      "Disponível",
      "Entregue",
      "Confirmado",
      "Aprovado",
      "aprovado",
      "Concluído",
      "Finalizado",
      "finalizado",
      "Ativo",
      "Aplicada",
      "Descontado na Folha",
    ].includes(value)
  ) {
    return "success";
  }
  if (
    [
      "Pendente",
      "pendente",
      "Pendente de ativação",
      "Finalizar cadastro",
      "Em análise",
      "Solicitado",
      "Aguardando",
      "aguardando",
      "Rascunho",
      "rascunho",
      "Em revisão",
      "em_revisao",
      "Prioritário",
      "prioritario",
    ].includes(value)
  ) {
    return "warning";
  }
  if (
    [
      "Em atendimento",
      "em_atendimento",
      "Chamado",
      "chamado",
    ].includes(value)
  ) {
    return "info";
  }
  if (
    [
      "Recusado",
      "Cancelado",
      "Inativo",
      "Desativado",
      "Divergência",
      "Bloqueado",
      "Ausente",
      "ausente",
      "Urgente",
      "urgente",
      "Correção solicitada",
      "correcao_solicitada",
    ].includes(value)
  ) {
    return "danger";
  }
  return "neutral";
}

export function StatusBadge({
  value,
  tone,
  className,
}: {
  value: unknown;
  tone?: StatusTone;
  className?: string;
}) {
  const label = String(value ?? "—");
  const resolved = tone ?? resolveStatusTone(label);

  return (
    <span className={cn(styles.badge, styles[resolved], className)}>
      <span className={styles.dot} />
      {label}
    </span>
  );
}
