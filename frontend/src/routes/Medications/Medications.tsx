import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowLeftRight,
  ArrowUpCircle,
  Eye,
  Info,
  Loader2,
  Package,
  Pencil,
  Pill,
  Plus,
  Save,
  Search,
  ShieldAlert,
  Trash2,
  Wallet,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { ClinicLayout } from "@/components/ClinicLayout/ClinicLayout";
import { PageHeader } from "@/components/PageHeader/PageHeader";
import { DataTable, type DataColumn, type RowMenuAction } from "@/components/DataTable/DataTable";
import { DetailSheet } from "@/components/DetailSheet/DetailSheet";
import { ConfirmDialog } from "@/components/ConfirmDialog/ConfirmDialog";
import { EmptyState } from "@/components/EmptyState/EmptyState";
import { LoadingSkeleton } from "@/components/LoadingSkeleton/LoadingSkeleton";
import { StatusBadge } from "@/components/StatusBadge/StatusBadge";
import { Button } from "@/components/Button/Button";
import { Input } from "@/components/Input/Input";
import { Label } from "@/components/Label/Label";
import { Switch } from "@/components/Switch/Switch";
import { Textarea } from "@/components/Textarea/Textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/Tabs/Tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/Select/Select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/Sheet/Sheet";
import { clinicHead } from "@/lib/clinic-head";
import { money } from "@/lib/clinic";
import {
  enforceModuleAccess,
  requireAuth,
  STATIC_CATALOG_STALE_TIME,
  useClinic,
  useLookupTable,
} from "@/lib/clinic-query";
import { useDebounce } from "@/hooks/useDebounce";
import { formatCurrencyInput, parseCurrencyInput } from "@/lib/masks";
import { cn } from "@/lib/utils";
import {
  medicationsService,
  type MedicationItem,
  type MedicationMovementItem,
  type MedicationMovementType,
} from "@/services/medicationsService";
import styles from "./Medications.module.scss";

export const Route = createFileRoute("/medications")({
  beforeLoad: requireAuth,
  loader: ({ context }) => enforceModuleAccess(context.queryClient, "medications"),
  head: () =>
    clinicHead(
      "Medicamentos/Materiais",
      "Controle de estoque, entradas, saídas e separação entre itens de venda e uso interno.",
    ),
  pendingComponent: () => <LoadingSkeleton variant="page" />,
  component: MedicationsPage,
});

const UNIT_OPTIONS = [
  { value: "frasco", label: "Frasco" },
  { value: "ampola", label: "Ampola" },
  { value: "comprimido", label: "Comprimido" },
  { value: "cápsula", label: "Cápsula" },
  { value: "caixa", label: "Caixa" },
  { value: "seringa", label: "Seringa" },
  { value: "bisnaga", label: "Bisnaga" },
  { value: "sachê", label: "Sachê" },
  { value: "unidade", label: "Unidade" },
];

function formatUnitLabel(unit: string): string {
  const match = UNIT_OPTIONS.find((u) => u.value.toLowerCase() === unit.toLowerCase());
  return match ? match.label : unit;
}

function currentDateTimeLocal(): string {
  const now = new Date();
  const offsetMs = now.getTimezoneOffset() * 60_000;
  return new Date(now.getTime() - offsetMs).toISOString().slice(0, 16);
}

function formatDateTimePtBr(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function stockStatusBadge(status: MedicationItem["stock_status"]) {
  if (status === "zerado") return <StatusBadge value="Zerado" tone="danger" />;
  if (status === "baixo") return <StatusBadge value="Baixo" tone="warning" />;
  return <StatusBadge value="Normal" tone="success" />;
}

function usageTypeBadge(isInternalUse: boolean) {
  return isInternalUse ? (
    <StatusBadge value="Uso Interno" tone="neutral" />
  ) : (
    <StatusBadge value="Venda" tone="info" />
  );
}

type UsageFilter = "all" | "sale" | "internal";

function MedicationsPage() {
  const clinic = useClinic();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<"stock" | "movements">("stock");
  const [usageFilter, setUsageFilter] = useState<UsageFilter>("all");

  const isInternalUseParam: boolean | undefined =
    usageFilter === "all" ? undefined : usageFilter === "internal";

  // Stock filters & pagination
  const [stockSearch, setStockSearch] = useState("");
  const debouncedStockSearch = useDebounce(stockSearch, 350);
  const [stockStatusFilter, setStockStatusFilter] = useState("todos");
  const [stockPage, setStockPage] = useState(1);

  // Movement history filters & pagination
  const [movMedicationFilter, setMovMedicationFilter] = useState("all");
  const [movTypeFilter, setMovTypeFilter] = useState("all");
  const [movStartDate, setMovStartDate] = useState("");
  const [movEndDate, setMovEndDate] = useState("");
  const [movPage, setMovPage] = useState(1);

  // Medication form sheet state
  const [medSheetOpen, setMedSheetOpen] = useState(false);
  const [editingMed, setEditingMed] = useState<MedicationItem | null>(null);
  const [medName, setMedName] = useState("");
  const [medUnit, setMedUnit] = useState("");
  const [medMinStock, setMedMinStock] = useState("5");
  const [medUnitPrice, setMedUnitPrice] = useState<number>(0);
  const [medDescription, setMedDescription] = useState("");
  const [medIsInternalUse, setMedIsInternalUse] = useState(false);

  // Movement form sheet state
  const [movSheetOpen, setMovSheetOpen] = useState(false);
  const [movMedicationId, setMovMedicationId] = useState("");
  const [movType, setMovType] = useState<MedicationMovementType>("entrada");
  const [movQuantity, setMovQuantity] = useState("1");
  const [movUnitPrice, setMovUnitPrice] = useState<number>(0);
  const [movDateTime, setMovDateTime] = useState(currentDateTimeLocal());
  const [movReason, setMovReason] = useState("");
  const [movBatch, setMovBatch] = useState("");
  const [movExpiration, setMovExpiration] = useState("");
  const [movPatientId, setMovPatientId] = useState("none");
  const [movPaymentMethod, setMovPaymentMethod] = useState<"Dinheiro" | "Cartão">("Dinheiro");

  // Detail sheets & delete confirm
  const [detailMed, setDetailMed] = useState<MedicationItem | null>(null);
  const [detailMovement, setDetailMovement] = useState<MedicationMovementItem | null>(null);
  const [deletingMed, setDeletingMed] = useState<MedicationItem | null>(null);

  const patients = useLookupTable("patients", movSheetOpen && movType === "saida");

  const summaryQuery = useQuery({
    queryKey: ["medications", "summary", { is_internal_use: isInternalUseParam ?? "all" }],
    enabled: clinic.role !== "paciente",
    queryFn: () =>
      medicationsService.getMedicationSummary(
        isInternalUseParam !== undefined ? { is_internal_use: isInternalUseParam } : undefined,
      ),
  });

  const stockQuery = useQuery({
    queryKey: [
      "medications",
      "list",
      {
        q: debouncedStockSearch,
        stock_status: stockStatusFilter,
        is_internal_use: isInternalUseParam ?? "all",
        page: stockPage,
      },
    ],
    enabled: clinic.role !== "paciente",
    placeholderData: keepPreviousData,
    queryFn: () =>
      medicationsService.getMedications({
        q: debouncedStockSearch,
        stock_status: stockStatusFilter,
        is_internal_use: isInternalUseParam,
        page: stockPage,
        per_page: 25,
      }),
  });

  const allMedicationsQuery = useQuery({
    queryKey: ["medications", "catalog-options"],
    enabled: clinic.role !== "paciente" && (movSheetOpen || activeTab === "movements"),
    staleTime: STATIC_CATALOG_STALE_TIME,
    queryFn: () => medicationsService.getMedications({ page: 1, per_page: 100 }),
  });

  const movementsQuery = useQuery({
    queryKey: [
      "medications",
      "movements",
      {
        medication_id: movMedicationFilter,
        type: movTypeFilter,
        is_internal_use: isInternalUseParam ?? "all",
        start_date: movStartDate,
        end_date: movEndDate,
        page: movPage,
      },
    ],
    enabled: clinic.role !== "paciente" && activeTab === "movements",
    placeholderData: keepPreviousData,
    queryFn: () =>
      medicationsService.getMedicationMovements({
        medication_id: movMedicationFilter,
        type: movTypeFilter,
        is_internal_use: isInternalUseParam,
        start_date: movStartDate,
        end_date: movEndDate,
        page: movPage,
        per_page: 25,
      }),
  });

  const medicationOptions = allMedicationsQuery.data?.items ?? stockQuery.data?.items ?? [];

  const selectedMovementMed = useMemo(
    () => medicationOptions.find((m) => m.id === movMedicationId) ?? null,
    [medicationOptions, movMedicationId],
  );

  const parsedQty = Math.max(0, Number.parseInt(movQuantity, 10) || 0);
  const calculatedTotal = Number((parsedQty * (Number(movUnitPrice) || 0)).toFixed(2));
  const insufficientStock =
    movType === "saida" &&
    selectedMovementMed !== null &&
    parsedQty > selectedMovementMed.current_stock;

  function invalidateAll(includeFinance = false) {
    void queryClient.invalidateQueries({ queryKey: ["medications", "list"] });
    void queryClient.invalidateQueries({ queryKey: ["medications", "summary"] });
    void queryClient.invalidateQueries({ queryKey: ["medications", "movements"] });
    void queryClient.invalidateQueries({ queryKey: ["medications", "catalog-options"] });
    if (includeFinance) {
      void queryClient.invalidateQueries({ queryKey: ["records", "financial_transactions"] });
      void queryClient.invalidateQueries({ queryKey: ["metrics", "finance"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    }
  }

  function openNewMedication() {
    setEditingMed(null);
    setMedName("");
    setMedUnit("");
    setMedMinStock("5");
    setMedUnitPrice(0);
    setMedDescription("");
    setMedIsInternalUse(false);
    setMedSheetOpen(true);
  }

  function openEditMedication(med: MedicationItem) {
    setEditingMed(med);
    setMedName(med.name);
    setMedUnit(med.unit);
    setMedMinStock(String(med.min_stock));
    setMedUnitPrice(med.unit_price);
    setMedDescription(med.description ?? "");
    setMedIsInternalUse(Boolean(med.is_internal_use));
    setMedSheetOpen(true);
  }

  function openMovementSheet(presetMed?: MedicationItem, presetType: MedicationMovementType = "entrada") {
    const target = presetMed ?? medicationOptions[0] ?? null;
    setMovMedicationId(target?.id ?? "");
    setMovType(presetType);
    setMovQuantity("1");
    setMovUnitPrice(target && !target.is_internal_use ? target.unit_price : 0);
    setMovDateTime(currentDateTimeLocal());
    setMovReason("");
    setMovBatch("");
    setMovExpiration("");
    setMovPatientId("none");
    setMovPaymentMethod("Dinheiro");
    setMovSheetOpen(true);
  }

  const saveMedMutation = useMutation({
    mutationFn: () => {
      const payload = {
        name: medName.trim(),
        unit: medUnit.trim(),
        min_stock: Math.max(0, Number.parseInt(medMinStock, 10) || 0),
        unit_price: medIsInternalUse ? 0 : Number(medUnitPrice) || 0,
        description: medDescription.trim() || null,
        is_internal_use: medIsInternalUse,
      };
      return editingMed
        ? medicationsService.updateMedication(editingMed.id, payload)
        : medicationsService.createMedication(payload);
    },
    onSuccess: () => {
      invalidateAll();
      setMedSheetOpen(false);
      toast.success(
        editingMed ? "Medicamento atualizado com sucesso." : "Medicamento cadastrado com sucesso.",
      );
    },
    onError: (err) => toast.error(err.message),
  });

  const deleteMedMutation = useMutation({
    mutationFn: (id: string) => medicationsService.deleteMedication(id),
    onSuccess: (res) => {
      invalidateAll();
      setDeletingMed(null);
      toast.success(
        res.deactivated
          ? "Medicamento desativado preservando o histórico de movimentações."
          : "Medicamento excluído com sucesso.",
      );
    },
    onError: (err) => toast.error(err.message),
  });

  const registerMovementMutation = useMutation({
    mutationFn: () => {
      const patient =
        movType === "saida" && movPatientId !== "none"
          ? patients.find((p) => p.id === movPatientId)
          : undefined;
      return medicationsService.registerMovement({
        medication_id: movMedicationId,
        type: movType,
        quantity: parsedQty,
        unit_price: selectedMovementMed?.is_internal_use ? 0 : Number(movUnitPrice) || 0,
        movement_at: movDateTime ? movDateTime.replace("T", " ") + ":00" : null,
        reason: movReason.trim() || null,
        batch_number: movType === "entrada" ? movBatch.trim() || null : null,
        expiration_date: movType === "entrada" ? movExpiration || null : null,
        patient_id: movType === "saida" && movPatientId !== "none" ? movPatientId : null,
        patient_name: patient ? String(patient["full_name"]) : null,
        payment_method:
          movType === "saida" && !selectedMovementMed?.is_internal_use
            ? movPaymentMethod
            : null,
      });
    },
    onSuccess: (created) => {
      const recordedInFinance = created.type === "saida" && !created.is_internal_use;
      invalidateAll(recordedInFinance);
      setMovSheetOpen(false);
      toast.success(
        created.type === "entrada"
          ? `Entrada de ${created.quantity} ${created.medication_unit ?? "un."} registrada!`
          : recordedInFinance
            ? `Venda registrada (${money(created.total_price)}) e lançada no Caixa e Financeiro!`
            : `Saída de ${created.quantity} ${created.medication_unit ?? "un."} registrada!`,
      );
    },
    onError: (err) => toast.error(err.message),
  });

  if (clinic.role === "paciente") {
    return (
      <ClinicLayout active="medications" title="Medicamentos/Materiais">
        <section className={styles.restrictedCard}>
          <EmptyState
            icon={ShieldAlert}
            title="Acesso restrito"
            description="O controle de medicamentos e materiais é restrito à equipe da clínica."
            action={
              <Button asChild>
                <Link to="/">Voltar à minha área</Link>
              </Button>
            }
          />
        </section>
      </ClinicLayout>
    );
  }

  const summary = summaryQuery.data;
  const criticalCount = summary?.critical_stock_count ?? 0;
  const zeroCount = summary?.zero_stock_count ?? 0;

  const stockColumns: DataColumn<MedicationItem>[] = [
    {
      key: "name",
      label: "Item",
      render: (r) => (
        <div>
          <strong className={styles.cellPrimary}>{r.name}</strong>
          {r.description && <span className={styles.cellSub}>{r.description}</span>}
        </div>
      ),
    },
    {
      key: "is_internal_use",
      label: "Destinação",
      render: (r) => usageTypeBadge(r.is_internal_use),
    },
    {
      key: "unit",
      label: "Unidade",
      render: (r) => formatUnitLabel(r.unit),
    },
    {
      key: "current_stock",
      label: "Estoque Atual",
      render: (r) => (
        <div>
          <span className={styles.stockNum}>{r.current_stock}</span>
          <span className={styles.cellSub}>mín. {r.min_stock}</span>
        </div>
      ),
    },
    {
      key: "unit_price",
      label: "Preço Unitário",
      align: "right",
      render: (r) => (
        <span className={styles.priceMain}>
          {r.is_internal_use ? "—" : money(r.unit_price)}
        </span>
      ),
    },
    {
      key: "stock_status",
      label: "Status",
      render: (r) => stockStatusBadge(r.stock_status),
    },
  ];

  const movementColumns: DataColumn<MedicationMovementItem>[] = [
    {
      key: "movement_at",
      label: "Data e Hora",
      render: (r) => formatDateTimePtBr(r.movement_at),
    },
    {
      key: "medication_name",
      label: "Item",
      render: (r) => (
        <div>
          <strong className={styles.cellPrimary}>{r.medication_name ?? "—"}</strong>
          {r.reason && <span className={styles.cellSub}>{r.reason}</span>}
        </div>
      ),
    },
    {
      key: "is_internal_use",
      label: "Destinação",
      render: (r) => usageTypeBadge(r.is_internal_use),
    },
    {
      key: "type",
      label: "Tipo",
      render: (r) =>
        r.type === "entrada" ? (
          <StatusBadge value="Entrada" tone="success" />
        ) : (
          <StatusBadge value="Saída" tone="danger" />
        ),
    },
    {
      key: "quantity",
      label: "Quantidade",
      render: (r) => (
        <span className={r.type === "entrada" ? styles.qtyIn : styles.qtyOut}>
          {r.type === "entrada" ? "+" : "-"}
          {r.quantity} {r.medication_unit ?? "un."}
        </span>
      ),
    },
    {
      key: "total_price",
      label: "Preço Unit. / Total",
      align: "right",
      render: (r) =>
        r.is_internal_use ? (
          <span className={styles.priceMain}>—</span>
        ) : (
          <div>
            <span className={styles.priceMain}>{money(r.total_price)}</span>
            <span className={styles.cellSub}>{money(r.unit_price)} / un.</span>
          </div>
        ),
    },
    {
      key: "user_name",
      label: "Responsável",
      render: (r) => r.user_name ?? "—",
    },
  ];

  const hasMovementFilters =
    movMedicationFilter !== "all" || movTypeFilter !== "all" || Boolean(movStartDate) || Boolean(movEndDate);

  return (
    <ClinicLayout active="medications" title="Medicamentos/Materiais">
      <motion.div
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18 }}
        className={styles.container}
      >
        <PageHeader
          title="Medicamentos/Materiais"
          subtitle="Controle de estoque, entradas, saídas e separação entre itens de venda e uso interno."
          secondaryAction={
            <Button variant="outline" onClick={openNewMedication}>
              <Plus className="h-4 w-4" />
              Novo Item
            </Button>
          }
          action={
            <Button onClick={() => openMovementSheet(undefined, "entrada")}>
              <ArrowLeftRight className="h-4 w-4" />
              Registrar Movimentação
            </Button>
          }
        />

        {/* Top 4 KPI Cards */}
        {summaryQuery.isPending ? (
          <LoadingSkeleton variant="cards" />
        ) : (
          <section className={styles.kpiGrid} aria-label="Indicadores de medicamentos e materiais">
            <article className={styles.kpiCard}>
              <div className={styles.kpiTop}>
                <span className={styles.kpiLabel}>
                  {usageFilter === "sale"
                    ? "Itens para Venda"
                    : usageFilter === "internal"
                      ? "Itens de Uso Interno"
                      : "Total de Itens"}
                </span>
                <Pill className={styles.kpiIcon} />
              </div>
              <strong className={styles.kpiValue}>{summary?.total_medications ?? 0}</strong>
              <span className={styles.kpiSub}>
                {usageFilter === "all"
                  ? `${summary?.sale_items_count ?? 0} venda · ${summary?.internal_use_items_count ?? 0} uso interno`
                  : "Itens ativos no estoque"}
              </span>
            </article>

            <article
              className={cn(
                styles.kpiCard,
                zeroCount > 0
                  ? styles.kpiCardDanger
                  : criticalCount > 0 && styles.kpiCardWarn,
              )}
            >
              <div className={styles.kpiTop}>
                <span className={styles.kpiLabel}>Estoque Baixo / Crítico</span>
                <AlertTriangle
                  className={cn(
                    styles.kpiIcon,
                    zeroCount > 0
                      ? styles.kpiIconDanger
                      : criticalCount > 0 && styles.kpiIconWarn,
                  )}
                />
              </div>
              <strong
                className={cn(
                  styles.kpiValue,
                  zeroCount > 0
                    ? styles.kpiValueDanger
                    : criticalCount > 0 && styles.kpiValueWarn,
                )}
              >
                {criticalCount}
              </strong>
              <span className={styles.kpiSub}>
                {summary?.low_stock_count ?? 0} baixo · {zeroCount} zerado
              </span>
            </article>

            <article className={styles.kpiCard}>
              <div className={styles.kpiTop}>
                <span className={styles.kpiLabel}>
                  {usageFilter === "internal"
                    ? "Valor em Estoque"
                    : "Valor em Estoque (Venda)"}
                </span>
                <Wallet className={styles.kpiIcon} />
              </div>
              <strong className={styles.kpiValue}>
                {usageFilter === "internal"
                  ? "—"
                  : money(summary?.sale_stock_value ?? 0)}
              </strong>
              <span className={styles.kpiSub}>
                {usageFilter === "internal"
                  ? "Itens de uso interno não possuem preço"
                  : usageFilter === "all"
                    ? "Apenas itens destinados à venda"
                    : `Entradas mês: ${money(summary?.monthly_entries_value ?? 0)}`}
              </span>
            </article>

            <article className={styles.kpiCard}>
              <div className={styles.kpiTop}>
                <span className={styles.kpiLabel}>Movimentações Hoje</span>
                <Package className={styles.kpiIcon} />
              </div>
              <strong className={styles.kpiValue}>{summary?.movements_today_count ?? 0}</strong>
              <span className={styles.kpiSub}>
                Mês: +{summary?.monthly_entries_quantity ?? 0} / -{summary?.monthly_exits_quantity ?? 0}
              </span>
            </article>
          </section>
        )}

        {/* Internal Tabs + Usage Type Segmented Filter */}
        <Tabs
          value={activeTab}
          onValueChange={(v) => setActiveTab(v as "stock" | "movements")}
        >
          <div className={styles.tabsHeader}>
            <TabsList className={styles.tabsList}>
              <TabsTrigger value="stock">Estoque Atual</TabsTrigger>
              <TabsTrigger value="movements">Histórico de Entradas e Saídas</TabsTrigger>
            </TabsList>

            <div
              className={styles.usageSegmented}
              role="group"
              aria-label="Filtrar por destinação do item"
            >
              {(
                [
                  { id: "all", label: "Todos" },
                  { id: "sale", label: "Para Venda" },
                  { id: "internal", label: "Uso Interno" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={usageFilter === opt.id}
                  className={cn(
                    styles.usagePill,
                    usageFilter === opt.id && styles.usagePillActive,
                  )}
                  onClick={() => {
                    setUsageFilter(opt.id);
                    setStockPage(1);
                    setMovPage(1);
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Tab 1: Current Stock */}
          <TabsContent value="stock">
            <section className={styles.tablePanel}>
              <div className={styles.toolbar}>
                <div className={styles.searchWrap}>
                  <Search className={styles.searchIcon} />
                  <Input
                    aria-label="Buscar medicamentos"
                    placeholder="Buscar por nome, unidade ou descrição…"
                    className={styles.searchInput}
                    value={stockSearch}
                    onChange={(e) => {
                      setStockSearch(e.target.value);
                      setStockPage(1);
                    }}
                  />
                </div>

                <Select
                  value={stockStatusFilter}
                  onValueChange={(v) => {
                    setStockStatusFilter(v);
                    setStockPage(1);
                  }}
                >
                  <SelectTrigger aria-label="Filtrar por status de estoque" className={styles.filterSelect}>
                    <SelectValue placeholder="Status do estoque" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="todos">Todos os status</SelectItem>
                    <SelectItem value="baixo">Estoque Baixo</SelectItem>
                    <SelectItem value="zerado">Zerado</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <DataTable
                rows={stockQuery.data?.items ?? []}
                columns={stockColumns}
                loading={stockQuery.isPending}
                primaryAction={(med) => (
                  <div className={styles.quickActions}>
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={() => openMovementSheet(med, "entrada")}
                    >
                      <ArrowUpCircle className="h-3.5 w-3.5 text-emerald-600" />
                      Entrada
                    </Button>
                    <Button
                      size="xs"
                      variant="outline"
                      disabled={med.current_stock <= 0}
                      onClick={() => openMovementSheet(med, "saida")}
                    >
                      <ArrowDownCircle className="h-3.5 w-3.5 text-rose-600" />
                      Saída
                    </Button>
                  </div>
                )}
                menuActions={(med) => {
                  const actions: RowMenuAction<MedicationItem>[] = [
                    {
                      label: "Ver detalhes",
                      icon: Eye,
                      onClick: () => setDetailMed(med),
                    },
                    {
                      label: "Editar medicamento",
                      icon: Pencil,
                      onClick: () => openEditMedication(med),
                    },
                    {
                      label: "Excluir / desativar",
                      icon: Trash2,
                      destructive: true,
                      separatorBefore: true,
                      onClick: () => setDeletingMed(med),
                    },
                  ];
                  return actions;
                }}
                empty={
                  <EmptyState
                    icon={Pill}
                    title="Nenhum medicamento cadastrado"
                    description="Cadastre o primeiro medicamento para controlar entradas, saídas e estoque mínimo."
                    action={
                      <Button size="sm" onClick={openNewMedication}>
                        <Plus className="h-4 w-4" />
                        Novo Medicamento
                      </Button>
                    }
                  />
                }
                footer={
                  <>
                    <span>
                      {stockQuery.data?.meta.total ?? 0} medicamento(s) · Página{" "}
                      {stockQuery.data?.meta.current_page ?? 1}
                    </span>
                    <div className={styles.pagination}>
                      <Button
                        variant="outline"
                        size="xs"
                        disabled={stockPage <= 1}
                        onClick={() => setStockPage((p) => Math.max(1, p - 1))}
                      >
                        Anterior
                      </Button>
                      <Button
                        variant="outline"
                        size="xs"
                        disabled={stockPage >= (stockQuery.data?.meta.last_page ?? 1)}
                        onClick={() => setStockPage((p) => p + 1)}
                      >
                        Próxima
                      </Button>
                    </div>
                  </>
                }
              />
            </section>
          </TabsContent>

          {/* Tab 2: Movement History */}
          <TabsContent value="movements">
            <section className={styles.tablePanel}>
              <div className={styles.toolbar}>
                <Select
                  value={movMedicationFilter}
                  onValueChange={(v) => {
                    setMovMedicationFilter(v);
                    setMovPage(1);
                  }}
                >
                  <SelectTrigger aria-label="Filtrar por medicamento" className={styles.filterSelectWide}>
                    <SelectValue placeholder="Medicamento" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todos os medicamentos</SelectItem>
                    {medicationOptions.map((m) => (
                      <SelectItem key={m.id} value={m.id}>
                        {m.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Select
                  value={movTypeFilter}
                  onValueChange={(v) => {
                    setMovTypeFilter(v);
                    setMovPage(1);
                  }}
                >
                  <SelectTrigger aria-label="Filtrar por tipo" className={styles.filterSelect}>
                    <SelectValue placeholder="Tipo" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todos os tipos</SelectItem>
                    <SelectItem value="entrada">Entrada</SelectItem>
                    <SelectItem value="saida">Saída</SelectItem>
                  </SelectContent>
                </Select>

                <Input
                  type="date"
                  aria-label="Data inicial"
                  className={styles.dateInput}
                  value={movStartDate}
                  onChange={(e) => {
                    setMovStartDate(e.target.value);
                    setMovPage(1);
                  }}
                />

                <Input
                  type="date"
                  aria-label="Data final"
                  className={styles.dateInput}
                  value={movEndDate}
                  onChange={(e) => {
                    setMovEndDate(e.target.value);
                    setMovPage(1);
                  }}
                />

                {hasMovementFilters && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setMovMedicationFilter("all");
                      setMovTypeFilter("all");
                      setMovStartDate("");
                      setMovEndDate("");
                      setMovPage(1);
                    }}
                  >
                    <X className="h-3.5 w-3.5" />
                    Limpar
                  </Button>
                )}
              </div>

              <DataTable
                rows={movementsQuery.data?.items ?? []}
                columns={movementColumns}
                loading={movementsQuery.isPending}
                menuActions={(mv) => [
                  {
                    label: "Ver detalhes",
                    icon: Eye,
                    onClick: () => setDetailMovement(mv),
                  },
                ]}
                empty={
                  <EmptyState
                    icon={ArrowLeftRight}
                    title="Nenhuma movimentação registrada"
                    description="Registre entradas de compra ou saídas de uso clínico para acompanhar o histórico."
                    action={
                      <Button size="sm" onClick={() => openMovementSheet(undefined, "entrada")}>
                        <Plus className="h-4 w-4" />
                        Registrar Movimentação
                      </Button>
                    }
                  />
                }
                footer={
                  <>
                    <span>
                      {movementsQuery.data?.meta.total ?? 0} movimentação(ões) · Página{" "}
                      {movementsQuery.data?.meta.current_page ?? 1}
                    </span>
                    <div className={styles.pagination}>
                      <Button
                        variant="outline"
                        size="xs"
                        disabled={movPage <= 1}
                        onClick={() => setMovPage((p) => Math.max(1, p - 1))}
                      >
                        Anterior
                      </Button>
                      <Button
                        variant="outline"
                        size="xs"
                        disabled={movPage >= (movementsQuery.data?.meta.last_page ?? 1)}
                        onClick={() => setMovPage((p) => p + 1)}
                      >
                        Próxima
                      </Button>
                    </div>
                  </>
                }
              />
            </section>
          </TabsContent>
        </Tabs>

        {/* Sheet: New / Edit Medication */}
        <Sheet open={medSheetOpen} onOpenChange={setMedSheetOpen}>
          <SheetContent className={styles.sheetContent}>
            <SheetHeader className={styles.sheetHeader}>
              <SheetTitle>
                {editingMed ? "Editar Medicamento / Material" : "Novo Medicamento / Material"}
              </SheetTitle>
              <SheetDescription>
                Informe os dados básicos, estoque mínimo para alerta, preço unitário e destinação do item.
              </SheetDescription>
            </SheetHeader>

            <form
              className={styles.form}
              onSubmit={(e) => {
                e.preventDefault();
                if (!medName.trim() || !medUnit.trim()) {
                  toast.error("Informe o nome e a unidade do item.");
                  return;
                }
                if (!medIsInternalUse && (!medUnitPrice || medUnitPrice <= 0)) {
                  toast.error("Informe o preço unitário para itens destinados à venda.");
                  return;
                }
                saveMedMutation.mutate();
              }}
            >
              <div className={styles.formBody}>
                <div className={styles.field}>
                  <Label htmlFor="med-name">Nome do medicamento ou material *</Label>
                  <Input
                    id="med-name"
                    placeholder="Ex.: Dipirona Sódica 500mg/mL ou Luva Nitrílica M"
                    required
                    value={medName}
                    onChange={(e) => setMedName(e.target.value)}
                  />
                </div>

                <div className={styles.twoCols}>
                  <div className={styles.field}>
                    <Label htmlFor="med-unit">Unidade *</Label>
                    <Select value={medUnit} onValueChange={setMedUnit}>
                      <SelectTrigger id="med-unit">
                        <SelectValue placeholder="Selecione" />
                      </SelectTrigger>
                      <SelectContent>
                        {UNIT_OPTIONS.map((u) => (
                          <SelectItem key={u.value} value={u.value}>
                            {u.label}
                          </SelectItem>
                        ))}
                        {medUnit &&
                          !UNIT_OPTIONS.some((u) => u.value === medUnit) && (
                            <SelectItem value={medUnit}>{medUnit}</SelectItem>
                          )}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className={styles.field}>
                    <Label htmlFor="med-min-stock">Estoque mínimo *</Label>
                    <Input
                      id="med-min-stock"
                      type="number"
                      min={0}
                      required
                      value={medMinStock}
                      onChange={(e) => setMedMinStock(e.target.value)}
                    />
                  </div>
                </div>

                {!medIsInternalUse && (
                  <div className={styles.field}>
                    <Label htmlFor="med-price">Preço unitário padrão *</Label>
                    <div className={styles.currencyWrap}>
                      <span className={styles.currencyPrefix}>R$</span>
                      <Input
                        id="med-price"
                        inputMode="numeric"
                        placeholder="0,00"
                        required
                        className={styles.currencyInput}
                        value={formatCurrencyInput(medUnitPrice)}
                        onChange={(e) => setMedUnitPrice(parseCurrencyInput(e.target.value))}
                      />
                    </div>
                  </div>
                )}

                <div className={styles.switchCard}>
                  <Label htmlFor="med-internal-use" className={styles.switchLabel}>
                    Uso Interno
                  </Label>
                  <Switch
                    id="med-internal-use"
                    checked={medIsInternalUse}
                    onCheckedChange={setMedIsInternalUse}
                    aria-label="Uso Interno"
                  />
                </div>

                <div className={styles.field}>
                  <Label htmlFor="med-description">Descrição / Observações</Label>
                  <Textarea
                    id="med-description"
                    rows={3}
                    placeholder="Apresentação, concentração ou indicação de uso na clínica…"
                    value={medDescription}
                    onChange={(e) => setMedDescription(e.target.value)}
                  />
                </div>
              </div>

              <div className={styles.formFooter}>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setMedSheetOpen(false)}
                  disabled={saveMedMutation.isPending}
                >
                  Cancelar
                </Button>
                <Button type="submit" disabled={saveMedMutation.isPending}>
                  {saveMedMutation.isPending ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Salvando…
                    </>
                  ) : (
                    <>
                      <Save className="h-4 w-4" />
                      Salvar medicamento
                    </>
                  )}
                </Button>
              </div>
            </form>
          </SheetContent>
        </Sheet>

        {/* Sheet: Register Entry / Exit Movement */}
        <Sheet open={movSheetOpen} onOpenChange={setMovSheetOpen}>
          <SheetContent className={styles.sheetContent}>
            <SheetHeader className={styles.sheetHeader}>
              <SheetTitle>Registrar Movimentação</SheetTitle>
              <SheetDescription>
                Registre a entrada ou saída com data, hora e preço unitário. O estoque é atualizado
                automaticamente.
              </SheetDescription>
            </SheetHeader>

            <form
              className={styles.form}
              onSubmit={(e) => {
                e.preventDefault();
                if (!movMedicationId) {
                  toast.error("Selecione o medicamento.");
                  return;
                }
                if (parsedQty < 1) {
                  toast.error("Informe uma quantidade válida (mínimo 1).");
                  return;
                }
                if (insufficientStock) {
                  toast.error("Estoque insuficiente para esta saída.");
                  return;
                }
                registerMovementMutation.mutate();
              }}
            >
              <div className={styles.formBody}>
                <div className={styles.field}>
                  <Label>Tipo de movimentação *</Label>
                  <div className={styles.typeToggle} role="radiogroup" aria-label="Tipo">
                    <button
                      type="button"
                      role="radio"
                      aria-checked={movType === "entrada"}
                      className={cn(
                        styles.typeBtn,
                        movType === "entrada" && styles.typeBtnEntryActive,
                      )}
                      onClick={() => setMovType("entrada")}
                    >
                      <ArrowUpCircle className="h-4 w-4" />
                      Entrada
                    </button>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={movType === "saida"}
                      className={cn(
                        styles.typeBtn,
                        movType === "saida" && styles.typeBtnExitActive,
                      )}
                      onClick={() => setMovType("saida")}
                    >
                      <ArrowDownCircle className="h-4 w-4" />
                      Saída
                    </button>
                  </div>
                </div>

                <div className={styles.field}>
                  <Label>Medicamento / Material *</Label>
                  <Select
                    value={movMedicationId}
                    onValueChange={(nextId) => {
                      setMovMedicationId(nextId);
                      const picked = medicationOptions.find((m) => m.id === nextId);
                      if (picked) {
                        setMovUnitPrice(picked.is_internal_use ? 0 : picked.unit_price);
                      }
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Selecione o item" />
                    </SelectTrigger>
                    <SelectContent>
                      {medicationOptions.map((m) => (
                        <SelectItem key={m.id} value={m.id}>
                          {m.name} ({m.is_internal_use ? "Uso Interno" : "Venda"}) · Estoque:{" "}
                          {m.current_stock} {m.unit}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {selectedMovementMed?.is_internal_use ? (
                  <div role="status" className={styles.internalUseNotice}>
                    <Info className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>
                      Item de uso interno — esta movimentação não será contabilizada no caixa.
                    </span>
                  </div>
                ) : (
                  movType === "saida" &&
                  selectedMovementMed && (
                    <div role="status" className={styles.saleFinanceNotice}>
                      <Wallet className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>
                        Item para venda — esta saída será lançada automaticamente no{" "}
                        <strong>Caixa e Financeiro</strong>.
                      </span>
                    </div>
                  )
                )}

                {selectedMovementMed?.is_internal_use ? (
                  <div className={styles.field}>
                    <Label htmlFor="mov-qty">
                      Quantidade ({selectedMovementMed.unit}) *
                    </Label>
                    <Input
                      id="mov-qty"
                      type="number"
                      min={1}
                      required
                      value={movQuantity}
                      onChange={(e) => setMovQuantity(e.target.value)}
                    />
                  </div>
                ) : (
                  <>
                    <div className={styles.twoCols}>
                      <div className={styles.field}>
                        <Label htmlFor="mov-qty">
                          Quantidade ({selectedMovementMed?.unit ?? "un."}) *
                        </Label>
                        <Input
                          id="mov-qty"
                          type="number"
                          min={1}
                          required
                          value={movQuantity}
                          onChange={(e) => setMovQuantity(e.target.value)}
                        />
                      </div>

                      <div className={styles.field}>
                        <Label htmlFor="mov-price">Preço unitário *</Label>
                        <div className={styles.currencyWrap}>
                          <span className={styles.currencyPrefix}>R$</span>
                          <Input
                            id="mov-price"
                            inputMode="numeric"
                            placeholder="0,00"
                            required
                            className={styles.currencyInput}
                            value={formatCurrencyInput(movUnitPrice)}
                            onChange={(e) => setMovUnitPrice(parseCurrencyInput(e.target.value))}
                          />
                        </div>
                      </div>
                    </div>

                    {/* Real-time calculated total */}
                    <div className={styles.totalSummaryBox}>
                      <div className={styles.totalSummaryLabel}>
                        <strong>Valor total calculado</strong>
                        <span>
                          {parsedQty} × {money(movUnitPrice)}
                          {selectedMovementMed
                            ? ` · Saldo atual: ${selectedMovementMed.current_stock} ${selectedMovementMed.unit}`
                            : ""}
                        </span>
                      </div>
                      <strong className={styles.totalSummaryValue}>{money(calculatedTotal)}</strong>
                    </div>
                  </>
                )}

                {/* Proactive stock validation alert BEFORE submitting */}
                {insufficientStock && selectedMovementMed && (
                  <div role="alert" className={styles.stockWarning}>
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>
                      <strong>Estoque insuficiente para esta saída.</strong> Saldo disponível de{" "}
                      <strong>
                        {selectedMovementMed.current_stock} {selectedMovementMed.unit}
                      </strong>{" "}
                      para {selectedMovementMed.name}.
                    </span>
                  </div>
                )}

                <div className={styles.field}>
                  <Label htmlFor="mov-datetime">Data e Hora *</Label>
                  <Input
                    id="mov-datetime"
                    type="datetime-local"
                    required
                    value={movDateTime}
                    onChange={(e) => setMovDateTime(e.target.value)}
                  />
                </div>

                {movType === "entrada" ? (
                  <div className={styles.twoCols}>
                    <div className={styles.field}>
                      <Label htmlFor="mov-batch">Lote (opcional)</Label>
                      <Input
                        id="mov-batch"
                        placeholder="Ex.: LOTE-2026-A"
                        value={movBatch}
                        onChange={(e) => setMovBatch(e.target.value)}
                      />
                    </div>
                    <div className={styles.field}>
                      <Label htmlFor="mov-exp">Validade (opcional)</Label>
                      <Input
                        id="mov-exp"
                        type="date"
                        value={movExpiration}
                        onChange={(e) => setMovExpiration(e.target.value)}
                      />
                    </div>
                  </div>
                ) : (
                  <>
                    {!selectedMovementMed?.is_internal_use && (
                      <div className={styles.field}>
                        <Label htmlFor="mov-payment">Forma de pagamento *</Label>
                        <Select
                          value={movPaymentMethod}
                          onValueChange={(v) => setMovPaymentMethod(v as "Dinheiro" | "Cartão")}
                        >
                          <SelectTrigger id="mov-payment">
                            <SelectValue placeholder="Selecione a forma de pagamento" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="Dinheiro">Dinheiro ou PIX</SelectItem>
                            <SelectItem value="Cartão">Cartão</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    )}

                    <div className={styles.field}>
                      <Label>Paciente vinculado (opcional)</Label>
                      <Select value={movPatientId} onValueChange={setMovPatientId}>
                        <SelectTrigger>
                          <SelectValue placeholder="Sem vínculo com paciente" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Sem vínculo com paciente</SelectItem>
                          {patients.map((p) => (
                            <SelectItem key={p.id} value={p.id}>
                              {String(p["full_name"])}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </>
                )}

                <div className={styles.field}>
                  <Label htmlFor="mov-reason">Motivo / Observação</Label>
                  <Input
                    id="mov-reason"
                    placeholder={
                      movType === "entrada"
                        ? "Ex.: Compra fornecedor, reposição de estoque…"
                        : "Ex.: Uso em ultrassonografia, procedimento clínico, descarte…"
                    }
                    value={movReason}
                    onChange={(e) => setMovReason(e.target.value)}
                  />
                </div>
              </div>

              <div className={styles.formFooter}>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setMovSheetOpen(false)}
                  disabled={registerMovementMutation.isPending}
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  disabled={
                    registerMovementMutation.isPending ||
                    insufficientStock ||
                    !movMedicationId ||
                    parsedQty < 1
                  }
                >
                  {registerMovementMutation.isPending ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Registrando…
                    </>
                  ) : movType === "entrada" ? (
                    <>
                      <ArrowUpCircle className="h-4 w-4" />
                      Confirmar Entrada
                    </>
                  ) : (
                    <>
                      <ArrowDownCircle className="h-4 w-4" />
                      Confirmar Saída
                    </>
                  )}
                </Button>
              </div>
            </form>
          </SheetContent>
        </Sheet>

        {/* Medication Detail Sheet */}
        <DetailSheet
          open={Boolean(detailMed)}
          onOpenChange={(open) => !open && setDetailMed(null)}
          title={detailMed?.name ?? "Medicamento"}
          subtitle="Detalhes do item em estoque"
          items={
            detailMed
              ? [
                  { label: "Item", value: detailMed.name },
                  { label: "Destinação", value: usageTypeBadge(detailMed.is_internal_use) },
                  { label: "Unidade", value: formatUnitLabel(detailMed.unit) },
                  { label: "Estoque atual", value: `${detailMed.current_stock} ${detailMed.unit}` },
                  { label: "Estoque mínimo", value: `${detailMed.min_stock} ${detailMed.unit}` },
                  ...(!detailMed.is_internal_use
                    ? [
                        { label: "Preço unitário", value: money(detailMed.unit_price) },
                        { label: "Valor total em estoque", value: money(detailMed.stock_value) },
                      ]
                    : []),
                  { label: "Status", value: stockStatusBadge(detailMed.stock_status) },
                  { label: "Descrição", value: detailMed.description ?? "Sem descrição" },
                ]
              : []
          }
          footer={
            detailMed ? (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    const target = detailMed;
                    setDetailMed(null);
                    openMovementSheet(target, "entrada");
                  }}
                >
                  <ArrowUpCircle className="h-3.5 w-3.5" />
                  Entrada
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    const target = detailMed;
                    setDetailMed(null);
                    openEditMedication(target);
                  }}
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Editar
                </Button>
              </>
            ) : undefined
          }
        />

        {/* Movement Detail Sheet */}
        <DetailSheet
          open={Boolean(detailMovement)}
          onOpenChange={(open) => !open && setDetailMovement(null)}
          title={detailMovement?.medication_name ?? "Movimentação"}
          subtitle="Detalhes completos da movimentação registrada"
          items={
            detailMovement
              ? [
                  { label: "Data e Hora", value: formatDateTimePtBr(detailMovement.movement_at) },
                  { label: "Destinação", value: usageTypeBadge(detailMovement.is_internal_use) },
                  {
                    label: "Tipo",
                    value:
                      detailMovement.type === "entrada" ? (
                        <StatusBadge value="Entrada" tone="success" />
                      ) : (
                        <StatusBadge value="Saída" tone="danger" />
                      ),
                  },
                  {
                    label: "Quantidade",
                    value: `${detailMovement.quantity} ${detailMovement.medication_unit ?? "un."}`,
                  },
                  ...(!detailMovement.is_internal_use
                    ? [
                        { label: "Preço unitário", value: money(detailMovement.unit_price) },
                        { label: "Valor total", value: money(detailMovement.total_price) },
                        ...(detailMovement.payment_method
                          ? [
                              {
                                label: "Pagamento (Financeiro)",
                                value:
                                  detailMovement.payment_method === "Dinheiro"
                                    ? "Dinheiro ou PIX"
                                    : detailMovement.payment_method,
                              },
                            ]
                          : []),
                      ]
                    : []),
                  { label: "Responsável", value: detailMovement.user_name ?? "—" },
                  { label: "Lote", value: detailMovement.batch_number ?? "—" },
                  { label: "Validade", value: detailMovement.expiration_date ?? "—" },
                  { label: "Paciente vinculado", value: detailMovement.patient_name ?? "—" },
                  { label: "Motivo / Observação", value: detailMovement.reason ?? "Sem observações" },
                ]
              : []
          }
        />

        {/* Delete / Deactivate Confirmation */}
        <ConfirmDialog
          open={Boolean(deletingMed)}
          onOpenChange={(open) => !open && setDeletingMed(null)}
          title="Remover medicamento?"
          description={`Você está removendo "${deletingMed?.name ?? ""}". Caso já existam movimentações vinculadas, o medicamento será desativado para preservar o histórico.`}
          confirmLabel="Confirmar remoção"
          destructive
          loading={deleteMedMutation.isPending}
          onConfirm={() => {
            if (deletingMed) deleteMedMutation.mutate(deletingMed.id);
          }}
        />
      </motion.div>
    </ClinicLayout>
  );
}
