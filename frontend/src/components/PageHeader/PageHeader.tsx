import type { ReactNode } from "react";
import styles from "./PageHeader.module.scss";

export function PageHeader({
  title,
  subtitle,
  action,
  secondaryAction,
}: {
  title: string;
  subtitle: string;
  action?: ReactNode;
  secondaryAction?: ReactNode;
}) {
  return (
    <div className={styles.header}>
      <div className={styles.headingGroup}>
        <h1 className={styles.title}>{title}</h1>
        <p className={styles.subtitle}>{subtitle}</p>
      </div>
      {(action || secondaryAction) && (
        <div className={styles.actions}>
          {secondaryAction}
          {action}
        </div>
      )}
    </div>
  );
}
