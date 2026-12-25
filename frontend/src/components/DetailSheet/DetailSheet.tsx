import type { ReactNode } from "react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/Sheet/Sheet";
import styles from "./DetailSheet.module.scss";

export function DetailSheet({
  open,
  onOpenChange,
  title,
  subtitle,
  items,
  footer,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  subtitle?: string;
  items: Array<{ label: string; value: ReactNode }>;
  footer?: ReactNode;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className={styles.content}>
        <SheetHeader className={styles.header}>
          <SheetTitle>{title}</SheetTitle>
          {subtitle && <SheetDescription>{subtitle}</SheetDescription>}
        </SheetHeader>
        <div className={styles.list}>
          {items.map((item) => (
            <div key={item.label} className={styles.item}>
              <span className={styles.itemLabel}>{item.label}</span>
              <div className={styles.itemValue}>{item.value}</div>
            </div>
          ))}
        </div>
        {footer && <div className={styles.footer}>{footer}</div>}
      </SheetContent>
    </Sheet>
  );
}
