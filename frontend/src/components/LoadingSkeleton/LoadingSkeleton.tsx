import { Skeleton } from "@/components/Skeleton/Skeleton";
import styles from "./LoadingSkeleton.module.scss";

export function LoadingSkeleton({
  variant = "table",
}: {
  variant?: "dashboard" | "table" | "cards" | "page";
}) {
  if (variant === "dashboard") {
    return (
      <div className={styles.stack}>
        <div className={styles.headerRow}>
          <div className={styles.titleBlock}>
            <Skeleton className="h-7 w-48" />
            <Skeleton className="h-4 w-72" />
          </div>
          <Skeleton className="h-9 w-40" />
        </div>
        <div className={styles.kpiGrid}>
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className={styles.card}>
              <div className={styles.headerRow}>
                <Skeleton className="h-4 w-28" />
                <Skeleton className="h-9 w-9" />
              </div>
              <Skeleton className="h-8 w-32" />
              <Skeleton className="h-3 w-40" />
            </div>
          ))}
        </div>
        <div className={styles.dashboardGrid}>
          <div className={styles.card}>
            <Skeleton className="h-5 w-44" />
            <Skeleton className="h-52 w-full" />
          </div>
          <div className={styles.card}>
            <Skeleton className="h-5 w-36" />
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (variant === "cards") {
    return (
      <div className={styles.cardsGrid}>
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className={styles.card}>
            <div className={styles.headerRow}>
              <Skeleton className="h-5 w-24 rounded-full" />
              <Skeleton className="h-4 w-20" />
            </div>
            <Skeleton className="h-5 w-52" />
            <Skeleton className="h-4 w-36" />
            <div className={styles.buttonRow}>
              <Skeleton className="h-9 w-32" />
              <Skeleton className="h-9 w-24" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (variant === "page") {
    return (
      <div className={styles.pageShell}>
        <div className={styles.pageInner}>
          <div className={styles.headerRow}>
            <div className={styles.titleBlock}>
              <Skeleton className="h-7 w-56" />
              <Skeleton className="h-4 w-80" />
            </div>
            <Skeleton className="h-9 w-36" />
          </div>
          <div className={styles.card}>
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-11 w-full" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.tableList}>
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className={styles.tableRow}>
          <div className={styles.rowLead}>
            <Skeleton className="h-8 w-8 rounded-full" />
            <div className={styles.rowLines}>
              <Skeleton className="h-4 w-44" />
              <Skeleton className="h-3 w-28" />
            </div>
          </div>
          <Skeleton className="h-5 w-24 rounded-full" />
          <Skeleton className="h-4 w-20" />
          <Skeleton className="h-8 w-8" />
        </div>
      ))}
    </div>
  );
}
