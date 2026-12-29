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
  headerClassName?: string | undefined;
  cellClassName?: string | undefined;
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

function DataTableRowInner<T extends { id: string }>({
  row,
  columns,
  hasActions,
  stickyActions,
  inline,
  menuActions,
}: {
  row: T;
  columns: DataColumn<T>[];
  hasActions: boolean;
  stickyActions: boolean;
  inline: ReactNode;
  menuActions?: ((row: T) => RowMenuAction<T>[]) | undefined;
}) {
  const items = menuActions ? menuActions(row) : [];

  return (
    <tr className={styles.row}>
      {columns.map((col) => (
        <td
          key={col.key}
          className={cn(styles.td, col.align === "right" && styles.alignRight, col.cellClassName)}
        >
          {col.render(row)}
        </td>
      ))}
      {hasActions && (
        <td
          className={cn(
            styles.td,
            styles.alignRight,
            stickyActions && styles.stickyActionsCell,
          )}
        >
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
}

const DataTableRow = memo(DataTableRowInner) as typeof DataTableRowInner;

function DataTableInner<T extends { id: string }>({
  rows,
  columns,
  loading = false,
  primaryAction,
  menuActions,
  empty,
  footer,
  tableClassName,
}: {
  rows: T[];
  columns: DataColumn<T>[];
  loading?: boolean;
  primaryAction?: (row: T) => ReactNode;
  menuActions?: (row: T) => RowMenuAction<T>[];
  empty: ReactNode;
  footer?: ReactNode;
  tableClassName?: string | undefined;
}) {
  if (loading) {
    return <LoadingSkeleton variant="table" />;
  }

  if (rows.length === 0) {
    return <>{empty}</>;
  }

  const hasActions = Boolean(primaryAction || menuActions);
  const inlineNodes = primaryAction ? rows.map((row) => primaryAction(row)) : [];
  const stickyActions = hasActions && inlineNodes.every((node) => !node);

  return (
    <div>
      <div className={styles.scrollWrap}>
        <table className={cn(styles.table, tableClassName)}>
          <thead>
            <tr className={styles.headRow}>
              {columns.map((col) => (
                <th
                  key={col.key}
                  className={cn(
                    styles.th,
                    col.align === "right" && styles.alignRight,
                    col.headerClassName,
                  )}
                >
                  {col.label}
                </th>
              ))}
              {hasActions && (
                <th
                  className={cn(
                    styles.th,
                    styles.alignRight,
                    stickyActions && styles.stickyActionsHead,
                  )}
                >
                  Ações
                </th>
              )}
            </tr>
          </thead>
          <tbody className={styles.body}>
            {rows.map((row, idx) => (
              <DataTableRow
                key={row.id}
                row={row}
                columns={columns}
                hasActions={hasActions}
                stickyActions={stickyActions}
                inline={inlineNodes[idx] ?? null}
                menuActions={menuActions}
              />
            ))}
          </tbody>
        </table>
      </div>
      {footer && <div className={styles.footer}>{footer}</div>}
    </div>
  );
}

export const DataTable = memo(DataTableInner) as typeof DataTableInner;
