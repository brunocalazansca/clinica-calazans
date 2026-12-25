import styles from "./Person.module.scss";

export function Person({ name, sub }: { name: unknown; sub?: unknown }) {
  const display = String(name ?? "—");
  const initials = display
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((v) => v[0])
    .join("")
    .toUpperCase();

  return (
    <div className={styles.person}>
      <span className={styles.avatar}>{initials || "—"}</span>
      <div className={styles.info}>
        <strong className={styles.name}>{display}</strong>
        {Boolean(sub) && <small className={styles.sub}>{String(sub)}</small>}
      </div>
    </div>
  );
}
