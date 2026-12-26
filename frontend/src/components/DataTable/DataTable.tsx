import { memo, type ReactNode } from "react";
import { MoreHorizontal, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/Button/Button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/DropdownMenu/DropdownMenu";
import { LoadingSkeleton } from "@/components/LoadingSkeleton/LoadingSkeleton";
import styles from "./DataTable.module.scss";

export type DataColumn<T> = {
  key: string;
  label: string;
  align?: "left" | "right";
  render: (row: T) => ReactNode;
};

export type RowMenuAction<T> = {
  label: string;
  icon?: LucideIcon;
  onClick: (row: T) => void;
  destructive?: boolean;
  disabled?: boolean;
  separatorBefore?: boolean;
};

function DataTableInner<T extends { id: string }>({
  rows,
  columns,
  loading = false,
  primaryAction,
  menuActions,
  empty,
  footer,
}: {
  rows: T[];
  columns: DataColumn<T>[];
  loading?: boolean;
  primaryAction?: (row: T) => ReactNode;
  menuActions?: (row: T) => RowMenuAction<T>[];
  empty: ReactNode;
  footer?: ReactNode;
}) {
  if (loading) {
    return <LoadingSkeleton variant="table" />;
  }

  if (rows.length === 0) {
    return <>{empty}</>;
  }

  const hasActions = Boolean(primaryAction || menuActions);

  return (
    <div>
      <div className={styles.scrollWrap}>
        <table className={styles.table}>
          <thead>
            <tr className={styles.headRow}>
              {columns.map((col) => (
                <th
                  key={col.key}
                  className={cn(styles.th, col.align === "right" && styles.alignRight)}
                >
                  {col.label}
                </th>
              ))}
              {hasActions && <th className={cn(styles.th, styles.alignRight)}>Ações</th>}
            </tr>
          </thead>
          <tbody className={styles.body}>
            {rows.map((row) => {
              const items = menuActions ? menuActions(row) : [];
              const inline = primaryAction ? primaryAction(row) : null;
              return (
                <tr key={row.id} className={styles.row}>
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className={cn(styles.td, col.align === "right" && styles.alignRight)}
                    >
                      {col.render(row)}
                    </td>
                  ))}
                  {hasActions && (
                    <td className={cn(styles.td, styles.alignRight)}>
                      <div className={styles.actionsWrap}>
                        {inline}
                        {items.length > 0 && (
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                className={styles.menuTrigger}
                                aria-label="Mais ações"
                              >
                                <MoreHorizontal className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className={styles.menuContent}>
                              {items.map((item, idx) => {
                                const Icon = item.icon;
                                return (
                                  <div key={`${item.label}-${idx}`}>
                                    {item.separatorBefore && <DropdownMenuSeparator />}
                                    <DropdownMenuItem
                                      disabled={item.disabled}
                                      onClick={() => item.onClick(row)}
                                      className={cn(
                                        styles.menuItem,
                                        item.destructive && styles.menuItemDestructive,
                                      )}
                                    >
                                      {Icon && <Icon className="h-3.5 w-3.5" />}
                                      {item.label}
                                    </DropdownMenuItem>
                                  </div>
                                );
                              })}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {footer && <div className={styles.footer}>{footer}</div>}
    </div>
  );
}

export const DataTable = memo(DataTableInner) as typeof DataTableInner;
