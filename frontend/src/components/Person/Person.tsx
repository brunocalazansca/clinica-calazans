import { cn } from "@/lib/utils";
import styles from "./Person.module.scss";

export function Person({
  name,
  sub,
  fullName,
  title,
  className,
}: {
  name: unknown;
  sub?: unknown;
  fullName?: string | undefined;
  title?: string | undefined;
  className?: string | undefined;
}) {
  const display = String(name ?? "—");
  const initialsSource = (fullName ?? display).trim();
  const initials = initialsSource
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((v) => v[0])
    .join("")
    .toUpperCase();

  return (
    <div className={cn(styles.person, className)} title={title}>
      <span className={styles.avatar}>{initials || "—"}</span>
      <div className={styles.info}>
        <strong className={styles.name}>{display}</strong>
        {Boolean(sub) && <small className={styles.sub}>{String(sub)}</small>}
      </div>
    </div>
  );
}
