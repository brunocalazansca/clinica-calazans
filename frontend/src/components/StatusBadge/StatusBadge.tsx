import { cn } from "@/lib/utils";
import styles from "./StatusBadge.module.scss";

export type StatusTone = "success" | "warning" | "info" | "danger" | "neutral";

function resolveStatusTone(value: string): StatusTone {
  if (
    ["Disponível", "Confirmado", "Aprovado", "Concluído", "Ativo", "Descontado na Folha"].includes(
      value,
    )
  ) {
    return "success";
  }
  if (["Pendente", "Em análise", "Solicitado"].includes(value)) {
    return "warning";
  }
  if (["Entregue", "Em atendimento"].includes(value)) {
    return "info";
  }
  if (["Recusado", "Cancelado", "Inativo", "Divergência", "Bloqueado"].includes(value)) {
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
