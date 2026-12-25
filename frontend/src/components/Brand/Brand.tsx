import { cn } from "@/lib/utils";
import styles from "./Brand.module.scss";

export function Brand({
  variant = "sidebar",
  collapsed = false,
}: {
  variant?: "sidebar" | "auth";
  collapsed?: boolean;
}) {
  const isAuth = variant === "auth";
  return (
    <div className={cn(styles.brand, collapsed && styles.collapsed)}>
      <span className={cn(styles.logoWrap, isAuth && styles.logoWrapAuth)}>
        <img
          src="/calazans-logo.png"
          alt="Logo Calazans Medicina e Diagnóstico"
          className={styles.logo}
        />
      </span>
      {!collapsed && (
        <div className={styles.text}>
          <strong className={cn(styles.title, isAuth && styles.titleAuth)}>CALAZANS</strong>
          <small className={cn(styles.subtitle, isAuth && styles.subtitleAuth)}>
            MEDICINA E DIAGNÓSTICO
          </small>
        </div>
      )}
    </div>
  );
}
