import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import {
  Check,
  ClipboardCheck,
  GitCompareArrows,
  History,
  Loader2,
  MessageSquareWarning,
  Plus,
  Search,
  ShieldAlert,
} from "lucide-react";
import { toast } from "sonner";
import { ClinicLayout } from "@/components/ClinicLayout/ClinicLayout";
import { PageHeader } from "@/components/PageHeader/PageHeader";
import { DataTable, type DataColumn } from "@/components/DataTable/DataTable";
import { EmptyState } from "@/components/EmptyState/EmptyState";
import { LoadingSkeleton } from "@/components/LoadingSkeleton/LoadingSkeleton";
import { StatusBadge } from "@/components/StatusBadge/StatusBadge";
import { Button } from "@/components/Button/Button";
import { Input } from "@/components/Input/Input";
import { Label } from "@/components/Label/Label";
import { Textarea } from "@/components/Textarea/Textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/Select/Select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/Dialog/Dialog";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/Sheet/Sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/Tabs/Tabs";
import { PinConfirmDialog } from "@/components/PinConfirmDialog/PinConfirmDialog";
import { clinicHead } from "@/lib/clinic-head";
import { enforceModuleAccess, requireAuth, useClinic } from "@/lib/clinic-query";
import { formatDateBr, formatDateTimeBr, formatEmbeddedIsoDates } from "@/lib/date";
import { useDebounce } from "@/hooks/useDebounce";
import {
  reviewsService,
  type DocumentReviewItem,
  type RecordCorrectionItem,
} from "@/services/reviewsService";
import { visitsService } from "@/services/visitsService";
import { clinicalDocumentsService } from "@/services/clinicalDocumentsService";
import styles from "./Reviews.module.scss";

export const Route = createFileRoute("/revisoes")({
  beforeLoad: requireAuth,
  loader: ({ context }) => enforceModuleAccess(context.queryClient, "reviews"),
  head: () =>
    clinicHead(
      "Revisões e Correções",
      "Aprovação clínica e trilha de retificações auditadas (antes vs. depois).",
    ),
  pendingComponent: () => <LoadingSkeleton variant="page" />,
  component: ReviewsPage,
});

const REVIEW_STATUS_LABELS: Record<string, string> = {
  pendente: "Pendente",
  aprovado: "Aprovado",
  correcao_solicitada: "Correção solicitada",
};

const FIELD_LABELS: Record<string, string> = {
  chief_complaint: "Queixa Principal",
  anamnesis: "Anamnese",
  physical_exam: "Exame Físico",
  diagnosis: "Diagnóstico",
  conduct: "Conduta",
  status: "Status",
  title: "Título",
  content: "Conteúdo",
  type: "Tipo",
};

function ReviewsPage() {
  const clinic = useClinic();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search, 300);
  const [diffItem, setDiffItem] = useState<RecordCorrectionItem | null>(null);
  const [decisionTarget, setDecisionTarget] = useState<DocumentReviewItem | null>(null);
  const [decisionComment, setDecisionComment] = useState("");

  // Correction sheet state
  const [correctionSheetOpen, setCorrectionSheetOpen] = useState(false);
  const [targetType, setTargetType] = useState<"visit" | "document">("visit");
  const [targetId, setTargetId] = useState("");
  const [targetField, setTargetField] = useState("diagnosis");
  const [newValue, setNewValue] = useState("");
  const [reason, setReason] = useState("");
  const [pinConfirmOpen, setPinConfirmOpen] = useState(false);

  const reviewsQuery = useQuery({
    queryKey: ["clinical-reviews"],
    queryFn: () => reviewsService.listReviews(),
  });

  const correctionsQuery = useQuery({
    queryKey: ["clinical-corrections"],
    queryFn: () => reviewsService.listCorrections(),
  });

  const visitsQuery = useQuery({
    queryKey: ["clinical-visits"],
    enabled: correctionSheetOpen && targetType === "visit",
    queryFn: () => visitsService.list(),
  });

  const docsQuery = useQuery({
    queryKey: ["clinical-documents"],
    enabled: correctionSheetOpen && targetType === "document",
    queryFn: () => clinicalDocumentsService.list(),
  });

  const decideMutation = useMutation({
    mutationFn: ({
      id,
      status,
      comments,
    }: {
      id: string;
      status: "aprovado" | "correcao_solicitada";
      comments?: string;
    }) => reviewsService.decideReview(id, { status, ...(comments ? { comments } : {}) }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["clinical-reviews"] });
      toast.success("Revisão registrada com sucesso.");
      setDecisionTarget(null);
      setDecisionComment("");
    },
    onError: (err) => toast.error(err.message),
  });

  const createCorrectionMutation = useMutation({
    mutationFn: () =>
      reviewsService.createCorrection({
        correctable_type: targetType,
        correctable_id: targetId,
        reason: reason.trim(),
        changes: { [targetField]: newValue.trim() },
        apply_immediately: true,
      }),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: ["clinical-corrections"] });
      void queryClient.invalidateQueries({ queryKey: ["clinical-visits"] });
      void queryClient.invalidateQueries({ queryKey: ["clinical-documents"] });
      toast.success("Retificação aplicada e snapshots (antes/depois) registrados.");
      setCorrectionSheetOpen(false);
      setTargetId("");
      setNewValue("");
      setReason("");
      setDiffItem(created);
    },
    onError: (err) => toast.error(err.message),
  });

  const filteredReviews = useMemo(
    () =>
      (reviewsQuery.data ?? []).filter((r) => {
        if (!debouncedSearch) return true;
        const term = debouncedSearch.toLowerCase();
        return (
          String(r.reviewable_label ?? "")
            .toLowerCase()
            .includes(term) ||
          String(r.comments ?? "")
            .toLowerCase()
            .includes(term)
        );
      }),
    [reviewsQuery.data, debouncedSearch],
  );

  const filteredCorrections = useMemo(
    () =>
      (correctionsQuery.data ?? []).filter((c) => {
        if (!debouncedSearch) return true;
        const term = debouncedSearch.toLowerCase();
        return (
          String(c.correctable_label ?? "")
            .toLowerCase()
            .includes(term) || c.reason.toLowerCase().includes(term)
        );
      }),
    [correctionsQuery.data, debouncedSearch],
  );

  if (clinic.role === "paciente") {
    return (
      <ClinicLayout active="reviews" title="Revisões e Correções">
        <section className={styles.restrictedCard}>
          <EmptyState
            icon={ShieldAlert}
            title="Acesso restrito"
            description="Revisões e correções clínicas são restritas à equipe autorizada."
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

  const reviewColumns: DataColumn<DocumentReviewItem>[] = [
    {
      key: "reviewable_label",
      label: "Registro Clínico",
      render: (r) => formatEmbeddedIsoDates(r.reviewable_label ?? r.reviewable_id),
    },
    {
      key: "reviewable_type",
      label: "Origem",
      render: (r) => (r.reviewable_type === "visit" ? "Prontuário" : "Documento"),
    },
    {
      key: "comments",
      label: "Comentário",
      render: (r) => r.comments ?? "—",
    },
    {
      key: "status",
      label: "Status",
      render: (r) => <StatusBadge value={REVIEW_STATUS_LABELS[r.status] ?? r.status} />,
    },
  ];

  const correctionColumns: DataColumn<RecordCorrectionItem>[] = [
    {
      key: "correctable_label",
      label: "Registro Retificado",
      render: (c) => formatEmbeddedIsoDates(c.correctable_label ?? c.correctable_id),
    },
    {
      key: "correctable_type",
      label: "Tipo",
      render: (c) => (c.correctable_type === "visit" ? "Prontuário" : "Documento"),
    },
    {
      key: "reason",
      label: "Motivo da Retificação",
      render: (c) => c.reason,
    },
    {
      key: "applied_at",
      label: "Situação",
      render: (c) => (
        <StatusBadge value={c.applied_at ? "Aplicada" : "Pendente"} />
      ),
    },
  ];

  const diffKeys = diffItem
    ? Array.from(
        new Set([
          ...Object.keys(diffItem.previous_snapshot ?? {}),
          ...Object.keys(diffItem.new_snapshot ?? {}),
        ]),
      ).filter(
        (key) =>
          JSON.stringify(diffItem.previous_snapshot?.[key] ?? null) !==
          JSON.stringify(diffItem.new_snapshot?.[key] ?? null),
      )
    : [];

  return (
    <ClinicLayout active="reviews" title="Revisões e Correções">
      <motion.div
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18 }}
        className={styles.container}
      >
        <PageHeader
          title="Revisões e Correções"
          subtitle="Acompanhe revisões clínicas e audite alterações em prontuários e documentos finalizados"
          action={
            <Button onClick={() => setCorrectionSheetOpen(true)}>
              <Plus className="h-4 w-4" />
              Registrar correção auditada
            </Button>
          }
        />

        <Tabs defaultValue="reviews">
          <TabsList className={styles.tabsList}>
            <TabsTrigger value="reviews">
              Revisões Clínicas ({reviewsQuery.data?.length ?? 0})
            </TabsTrigger>
            <TabsTrigger value="corrections">
              Correções Auditadas ({correctionsQuery.data?.length ?? 0})
            </TabsTrigger>
          </TabsList>

          <TabsContent value="reviews">
            <section className={styles.panel}>
              <div className={styles.toolbar}>
                <div className={styles.searchWrap}>
                  <Search className={styles.searchIcon} />
                  <Input
                    placeholder="Buscar revisões por documento ou comentário…"
                    className={styles.searchInput}
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
              </div>

              <DataTable
                rows={filteredReviews}
                columns={reviewColumns}
                loading={reviewsQuery.isPending}
                primaryAction={(rev) =>
                  rev.status === "pendente" ? (
                    <Button
                      size="xs"
                      disabled={decideMutation.isPending}
                      onClick={() => decideMutation.mutate({ id: rev.id, status: "aprovado" })}
                    >
                      <Check className="h-3.5 w-3.5" />
                      Aprovar
                    </Button>
                  ) : null
                }
                menuActions={(rev) =>
                  rev.status === "pendente"
                    ? [
                        {
                          label: "Solicitar correção",
                          icon: MessageSquareWarning,
                          destructive: true,
                          onClick: () => {
                            setDecisionTarget(rev);
                            setDecisionComment(rev.comments ?? "");
                          },
                        },
                      ]
                    : []
                }
                empty={
                  <EmptyState
                    icon={ClipboardCheck}
                    title="Nenhuma revisão registrada"
                    description="As solicitações de revisão de prontuários e documentos aparecerão aqui."
                  />
                }
              />
            </section>
          </TabsContent>

          <TabsContent value="corrections">
            <section className={styles.panel}>
              <div className={styles.toolbar}>
                <div className={styles.searchWrap}>
                  <Search className={styles.searchIcon} />
                  <Input
                    placeholder="Buscar correções por motivo ou registro…"
                    className={styles.searchInput}
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
              </div>

              <DataTable
                rows={filteredCorrections}
                columns={correctionColumns}
                loading={correctionsQuery.isPending}
                primaryAction={(item) => (
                  <Button size="xs" variant="outline" onClick={() => setDiffItem(item)}>
                    <GitCompareArrows className="h-3.5 w-3.5" />
                    Comparar Antes / Depois
                  </Button>
                )}
                empty={
                  <EmptyState
                    icon={History}
                    title="Nenhuma correção auditada"
                    description="Todas as retificações em atendimentos e documentos finalizados ficam gravadas aqui."
                  />
                }
              />
            </section>
          </TabsContent>
        </Tabs>

        {/* Request Correction Feedback Dialog */}
        <Dialog open={Boolean(decisionTarget)} onOpenChange={(o) => !o && setDecisionTarget(null)}>
          <DialogContent>
            <DialogTitle>Solicitar correção clínica</DialogTitle>
            <DialogDescription>
              Descreva o ajuste necessário para que o médico realize a retificação auditada.
            </DialogDescription>
            <form
              className={styles.form}
              onSubmit={(e) => {
                e.preventDefault();
                if (!decisionTarget) return;
                decideMutation.mutate({
                  id: decisionTarget.id,
                  status: "correcao_solicitada",
                  comments: decisionComment.trim(),
                });
              }}
            >
              <div className={styles.field}>
                <Label htmlFor="review-comment">Observações da revisão</Label>
                <Textarea
                  id="review-comment"
                  rows={4}
                  required
                  placeholder="Explique o que precisa ser complementado ou corrigido…"
                  value={decisionComment}
                  onChange={(e) => setDecisionComment(e.target.value)}
                />
              </div>
              <div className={styles.formFooter}>
                <Button type="button" variant="outline" onClick={() => setDecisionTarget(null)}>
                  Cancelar
                </Button>
                <Button type="submit" disabled={decideMutation.isPending}>
                  {decideMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                  Confirmar solicitação
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>

        {/* Comparative Before vs After Diff Dialog */}
        <Dialog open={Boolean(diffItem)} onOpenChange={(o) => !o && setDiffItem(null)}>
          <DialogContent className={styles.diffDialog}>
            <DialogTitle>Comparativo da Retificação (Antes vs. Depois)</DialogTitle>
            <DialogDescription>
              {formatEmbeddedIsoDates(diffItem?.correctable_label ?? "Registro clínico")} · Auditoria imutável de snapshots
            </DialogDescription>

            {diffItem && (
              <>
                <div className={styles.diffMeta}>
                  <strong>Motivo:</strong> {diffItem.reason}
                  <br />
                  <strong>Responsável:</strong> {diffItem.applied_by_name ?? diffItem.requested_by_name ?? "Equipe"}{" "}
                  · {diffItem.applied_at ? formatDateTimeBr(diffItem.applied_at) : "Pendente"}
                </div>

                <div className={styles.diffList}>
                  {diffKeys.length === 0 ? (
                    <p className={styles.diffMeta}>Nenhuma diferença textual detectada entre snapshots.</p>
                  ) : (
                    diffKeys.map((key) => {
                      const fmtSnap = (val: unknown) => {
                        if (val === null || val === undefined || val === "") return "—";
                        if (key.endsWith("_date")) return formatDateBr(val);
                        return formatEmbeddedIsoDates(String(val));
                      };
                      return (
                        <div key={key} className={styles.diffFieldCard}>
                          <p className={styles.diffFieldLabel}>{FIELD_LABELS[key] ?? key}</p>
                          <div className={styles.diffColumns}>
                            <div className={styles.diffBefore}>
                              <span className={styles.diffBadgeLabel}>Antes</span>
                              {fmtSnap(diffItem.previous_snapshot?.[key])}
                            </div>
                            <div className={styles.diffAfter}>
                              <span className={styles.diffBadgeLabel}>Depois</span>
                              {fmtSnap(diffItem.new_snapshot?.[key])}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </>
            )}
          </DialogContent>
        </Dialog>

        {/* New Audited Correction Sheet */}
        <Sheet open={correctionSheetOpen} onOpenChange={setCorrectionSheetOpen}>
          <SheetContent>
            <SheetHeader>
              <SheetTitle>Nova Correção Auditada</SheetTitle>
              <SheetDescription>
                O estado anterior e o novo conteúdo serão registrados antes da atualização do
                registro finalizado.
              </SheetDescription>
            </SheetHeader>

            <form
              className={styles.form}
              onSubmit={(e) => {
                e.preventDefault();
                if (!targetId || !reason.trim() || !newValue.trim()) {
                  toast.error("Selecione o registro, informe o motivo e o novo conteúdo.");
                  return;
                }
                setPinConfirmOpen(true);
              }}
            >
              <div className={styles.field}>
                <Label>Tipo de registro</Label>
                <Select
                  value={targetType}
                  onValueChange={(v) => {
                    const next = v as "visit" | "document";
                    setTargetType(next);
                    setTargetId("");
                    setTargetField(next === "visit" ? "diagnosis" : "content");
                  }}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="visit">Prontuário / Atendimento</SelectItem>
                    <SelectItem value="document">Documento Clínico / Receituário</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className={styles.field}>
                <Label>Registro</Label>
                <Select value={targetId} onValueChange={setTargetId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Selecione o registro finalizado" />
                  </SelectTrigger>
                  <SelectContent>
                    {targetType === "visit"
                      ? (visitsQuery.data ?? []).map((v) => (
                          <SelectItem key={v.id} value={v.id}>
                            {formatDateBr(v.visit_date)} · {v.patient_name ?? "Paciente"}
                          </SelectItem>
                        ))
                      : (docsQuery.data ?? []).map((d) => (
                          <SelectItem key={d.id} value={d.id}>
                            {d.title} · {d.patient_name ?? "Paciente"}
                          </SelectItem>
                        ))}
                  </SelectContent>
                </Select>
              </div>

              <div className={styles.field}>
                <Label>Campo a retificar</Label>
                <Select value={targetField} onValueChange={setTargetField}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {targetType === "visit" ? (
                      <>
                        <SelectItem value="diagnosis">Diagnóstico</SelectItem>
                        <SelectItem value="conduct">Conduta</SelectItem>
                        <SelectItem value="anamnesis">Anamnese</SelectItem>
                        <SelectItem value="physical_exam">Exame Físico</SelectItem>
                      </>
                    ) : (
                      <>
                        <SelectItem value="content">Conteúdo</SelectItem>
                        <SelectItem value="title">Título</SelectItem>
                      </>
                    )}
                  </SelectContent>
                </Select>
              </div>

              <div className={styles.field}>
                <Label htmlFor="correction-new-value">Novo conteúdo</Label>
                <Textarea
                  id="correction-new-value"
                  rows={4}
                  required
                  placeholder="Informe o texto retificado…"
                  value={newValue}
                  onChange={(e) => setNewValue(e.target.value)}
                />
              </div>

              <div className={styles.field}>
                <Label htmlFor="correction-reason">Justificativa clínica (auditoria)</Label>
                <Textarea
                  id="correction-reason"
                  rows={3}
                  required
                  placeholder="Motivo obrigatório para o log de retificação…"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </div>

              <div className={styles.formFooter}>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setCorrectionSheetOpen(false)}
                >
                  Cancelar
                </Button>
                <Button type="submit" disabled={createCorrectionMutation.isPending}>
                  {createCorrectionMutation.isPending && (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  )}
                  Confirmar com PIN e Aplicar
                </Button>
              </div>
            </form>
          </SheetContent>
        </Sheet>

        <PinConfirmDialog
          open={pinConfirmOpen}
          onOpenChange={setPinConfirmOpen}
          mode="verify"
          title="Autorizar retificação auditada"
          description="Confirme seu PIN rápido para registrar o comparativo Antes/Depois e atualizar o registro."
          onVerified={() => createCorrectionMutation.mutate()}
        />
      </motion.div>
    </ClinicLayout>
  );
}
