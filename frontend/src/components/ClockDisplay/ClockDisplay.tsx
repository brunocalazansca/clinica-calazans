import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import styles from "./ClockDisplay.module.scss";

export function ClockDisplay({ centered = false }: { centered?: boolean }) {
  const [time, setTime] = useState("");
  useEffect(() => {
    const update = () =>
      setTime(new Date().toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo" }));
    update();
    const id = setInterval(update, 1000);
    return () => clearInterval(id);
  }, []);

  return (
    <div className={cn(styles.clock, centered && styles.centered)}>
      <strong className={styles.time}>{time || "—"}</strong>
      <small className={styles.date}>
        {new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" })}{" "}
        · Horário de Brasília
      </small>
    </div>
  );
}
