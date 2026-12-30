import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Check,
  CheckCircle2,
  ChevronDown,
  Clock3,
  FileCheck2,
  FileUp,
  Loader2,
  MoreHorizontal,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/Button/Button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/DropdownMenu/DropdownMenu";
import { EmptyState } from "@/components/EmptyState/EmptyState";
import { Input } from "@/components/Input/Input";
import { LoadingSkeleton } from "@/components/LoadingSkeleton/LoadingSkeleton";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/Popover/Popover";
import { StatusBadge } from "@/components/StatusBadge/StatusBadge";
import { uploadExamResultFile } from "@/lib/api";
import type { ClinicData, Row } from "@/lib/clinic";
import { invalidateClinicTable, resolveName, useClinic } from "@/lib/clinic-query";
import { formatDateBr } from "@/lib/date";
import { cn } from "@/lib/utils";
import styles from "./ExamPendingReleasePanel.module.scss";

const ALLOWED_TYPES = ["application/pdf", "image/jpeg", "image/png"];
const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function ExamPendingReleasePanel({
  pendingRows,
  loading,
  initialPatientId,
  onDeleteExam,
}: {
  pendingRows: Row[];
  loading: boolean;
  initialPatientId?: string | null;
  onDeleteExam?: ((exam: Row) => void) | undefined;
}) {
  const data = useClinic();
  const query = useQueryClient();

  const [selectOpen, setSelectOpen] = useState(false);
  const [patientSearch, setPatientSearch] = useState("");
  const [selectedPatientId, setSelectedPatientId] = useState<string>(initialPatientId ?? "");
  const [filesByExam, setFilesByExam] = useState<Record<string, File>>({});
  const [draggingExamId, setDraggingExamId] = useState<string | null>(null);
  const [releasingId, setReleasingId] = useState<string | null>(null);
  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  useEffect(() => {
    if (initialPatientId) {
      setSelectedPatientId(initialPatientId);
    }
  }, [initialPatientId]);

  // Group all attachable exams (Em análise + Realizado) by patient for the searchable select
  const pendingPatients = useMemo(() => {
    const map = new Map<
      string,
      { id: string; name: string; cpf: string; count: number; labCount: number }
    >();

    for (const exam of pendingRows) {
      const pid = String(exam["patient_id"] ?? "");
      if (!pid) continue;
      const isLab = String(exam["category"] ?? "") === "Laboratorial";
      const existing = map.get(pid);
      if (existing) {
        existing.count += 1;
        if (isLab) existing.labCount += 1;
      } else {
        const patientName = String(
          exam["patient_name"] ?? resolveName(data, "patients", pid),
        );
        const patientCpf = String(exam["patient_cpf"] ?? "");
        map.set(pid, {
          id: pid,
          name: patientName,
          cpf: patientCpf,
          count: 1,
          labCount: isLab ? 1 : 0,
        });
      }
    }

    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  }, [pendingRows, data]);

  // Group ONLY laboratorial exams waiting for result delivery
  const labWaitingSummary = useMemo(() => {
    const map = new Map<string, { id: string; name: string; count: number }>();
    let examCount = 0;

    for (const exam of pendingRows) {
      if (String(exam["category"] ?? "") !== "Laboratorial") continue;
      const pid = String(exam["patient_id"] ?? "");
      if (!pid) continue;
      examCount += 1;
      const existing = map.get(pid);
      if (existing) {
        existing.count += 1;
      } else {
        const patientName = String(
          exam["patient_name"] ?? resolveName(data, "patients", pid),
        );
        map.set(pid, { id: pid, name: patientName, count: 1 });
      }
    }

    return {
      patients: Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
      examCount,
    };
  }, [pendingRows, data]);

  const filteredPatients = useMemo(() => {
    const term = patientSearch.trim().toLowerCase();
    if (!term) return pendingPatients;
    return pendingPatients.filter(
      (p) =>
        p.name.toLowerCase().includes(term) ||
        p.cpf.toLowerCase().includes(term),
    );
  }, [pendingPatients, patientSearch]);

  // Clear selection if previously selected patient no longer has exams to attach
  useEffect(() => {
    if (!selectedPatientId) return;
    const stillExists = pendingPatients.some((p) => p.id === selectedPatientId);
    if (!stillExists) {
      setSelectedPatientId("");
    }
  }, [pendingPatients, selectedPatientId]);

  const selectedPatient = pendingPatients.find((p) => p.id === selectedPatientId) ?? null;

  const patientPendingExams = useMemo(
    () =>
      selectedPatientId
        ? pendingRows.filter((r) => String(r["patient_id"] ?? "") === selectedPatientId)
        : [],
    [pendingRows, selectedPatientId],
  );

  function handleSelectPatient(patientId: string) {
    setSelectedPatientId(patientId);
    setSelectOpen(false);
    setPatientSearch("");
  }

  function pickFile(examId: string, file: File | null) {
    if (!file) return;
    if (!ALLOWED_TYPES.includes(file.type)) {
      toast.error("Formato inválido. Selecione um arquivo PDF, JPG ou PNG.");
      return;
    }
    if (file.size > MAX_FILE_SIZE_BYTES) {
      toast.error("O arquivo excede o limite de 10 MB.");
      return;
    }
    setFilesByExam((prev) => ({ ...prev, [examId]: file }));
  }

  function clearFile(examId: string) {
    setFilesByExam((prev) => {
      const next = { ...prev };
      delete next[examId];
      return next;
    });
    const input = inputRefs.current[examId];
    if (input) input.value = "";
  }

  async function handleRelease(exam: Row) {
    const file = filesByExam[exam.id];
    if (!file) {
      toast.error("Selecione o arquivo do laudo (PDF, JPG ou PNG) antes de liberar.");
      return;
    }

    setReleasingId(exam.id);
    try {
      if (data.demo) {
        const isLab = exam["category"] === "Laboratorial";
        const nowIso = new Date().toISOString();
        query.setQueryData<ClinicData>(["clinic"], (old) =>
          old
            ? {
                ...old,
                rows: {
                  ...old.rows,
                  exam_results: old.rows.exam_results.map((r) =>
                    r.id === exam.id
                      ? {
                          ...r,
                          status: isLab ? "Entregue" : "Disponível",
                          has_file: true,
                          file_name: file.name,
                          file_path: `demo/${file.name}`,
                          released_at: nowIso,
                          ...(isLab ? { delivered_at: nowIso } : {}),
                        }
                      : r,
                  ),
                },
              }
            : old,
        );
      } else {
        await uploadExamResultFile(exam.id, file);
        invalidateClinicTable(query, "exam_results");
        void query.invalidateQueries({ queryKey: ["clinical-queue"] });
        void query.invalidateQueries({ queryKey: ["queue"] });
        void query.invalidateQueries({ queryKey: ["dashboard"] });
      }

      clearFile(exam.id);
      toast.success(
        `Resultado de "${String(exam["title"])}" liberado no Portal do Paciente!`,
      );
    } catch (e) {
      toast.error(
        e instanceof Error ? e.message : "Não foi possível enviar e liberar o laudo.",
      );
    } finally {
      setReleasingId(null);
    }
  }

  if (loading) {
    return <LoadingSkeleton variant="cards" />;
  }

  if (pendingRows.length === 0) {
    return (
      <section className={styles.emptyCard}>
        <EmptyState
          icon={CheckCircle2}
          title="Nenhum laudo pendente"
          description="Todos os exames solicitados já tiveram seus resultados anexados e liberados para os pacientes."
        />
      </section>
    );
  }

  return (
    <div className={styles.wrapper}>
      {/* Single informational box strictly for pending laboratorial results */}
      {labWaitingSummary.patients.length > 0 && (
        <section className={styles.labInfoBox} aria-label="Pacientes aguardando entrega dos resultados">
          <div className={styles.labInfoHeader}>
            <div className={styles.labInfoTitleGroup}>
              <span className={styles.labInfoIcon} aria-hidden="true">
                <Clock3 className="h-4 w-4" />
              </span>
              <strong className={styles.labInfoTitle}>
                Pacientes aguardando entrega dos resultados
              </strong>
            </div>
            <span className={styles.labInfoBadge}>
              {labWaitingSummary.patients.length}{" "}
              {labWaitingSummary.patients.length === 1 ? "paciente" : "pacientes"} ·{" "}
              {labWaitingSummary.examCount}{" "}
              {labWaitingSummary.examCount === 1 ? "exame" : "exames"}
            </span>
          </div>
          <div className={styles.labInfoPatients}>
            {labWaitingSummary.patients.map((patient) => (
              <button
                key={patient.id}
                type="button"
                className={cn(
                  styles.labPatientPill,
                  patient.id === selectedPatientId && styles.labPatientPillActive,
                )}
                onClick={() => handleSelectPatient(patient.id)}
              >
                <span>{patient.name}</span>
                <span className={styles.labPatientCount}>{patient.count}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Patient Selector Card */}
      <section className={styles.selectorCard}>
        <p className={styles.selectorTitle}>Selecione o paciente para anexar o seu resultado.</p>

        <Popover
          open={selectOpen}
          onOpenChange={(open) => {
            setSelectOpen(open);
            if (!open) setPatientSearch("");
          }}
        >
          <PopoverTrigger asChild>
            <button
              type="button"
              role="combobox"
              aria-expanded={selectOpen}
              aria-label="Selecionar paciente"
              className={styles.selectTrigger}
            >
              {selectedPatient ? (
                <span className={styles.selectValue}>
                  <span className={styles.selectValueName}>{selectedPatient.name}</span>
                  {selectedPatient.labCount > 0 && (
                    <span className={styles.chipCount}>{selectedPatient.labCount}</span>
                  )}
                </span>
              ) : (
                <span className={styles.selectPlaceholder}>Selecionar paciente</span>
              )}
              <ChevronDown className={styles.selectChevron} aria-hidden="true" />
            </button>
          </PopoverTrigger>
          <PopoverContent align="start" sideOffset={6} className={styles.selectPopover}>
            <div className={styles.popoverSearchWrap}>
              <Search className={styles.popoverSearchIcon} aria-hidden="true" />
              <Input
                autoFocus
                aria-label="Pesquisar nome do paciente"
                placeholder="Pesquisar nome do paciente…"
                className={styles.popoverSearchInput}
                value={patientSearch}
                onChange={(e) => setPatientSearch(e.target.value)}
              />
            </div>
            <div className={styles.optionList} role="listbox" aria-label="Lista de pacientes">
              {filteredPatients.length === 0 ? (
                <p className={styles.optionEmpty}>
                  Nenhum paciente encontrado para “{patientSearch}”.
                </p>
              ) : (
                filteredPatients.map((patient) => {
                  const active = patient.id === selectedPatientId;
                  return (
                    <button
                      key={patient.id}
                      type="button"
                      role="option"
                      aria-selected={active}
                      className={cn(styles.optionItem, active && styles.optionItemActive)}
                      onClick={() => handleSelectPatient(patient.id)}
                    >
                      <span className={styles.optionCheck}>
                        {active && <Check className="h-3.5 w-3.5" />}
                      </span>
                      <span className={styles.optionName}>{patient.name}</span>
                      {patient.labCount > 0 && (
                        <span className={styles.chipCount}>{patient.labCount}</span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </PopoverContent>
        </Popover>
      </section>

      {/* Selected Patient's Pending Exams */}
      {selectedPatient && (
        <section className={styles.cardsList}>
          <div className={styles.listHeader}>
            <h3 className={styles.listTitle}>
              Exames para anexar resultado · {selectedPatient.name}
            </h3>
            <span className={styles.listMeta}>
              {patientPendingExams.length} exame(s) sem arquivo anexado
            </span>
          </div>

          {patientPendingExams.map((exam) => {
            const selectedFile = filesByExam[exam.id] ?? null;
            const isDragging = draggingExamId === exam.id;
            const isReleasing = releasingId === exam.id;
            const doctorName = exam["doctor_name"]
              ? String(exam["doctor_name"])
              : exam["doctor_id"]
                ? resolveName(data, "doctors", exam["doctor_id"])
                : null;

            return (
              <article key={exam.id} className={styles.pendingCard}>
                <div className={styles.cardTop}>
                  <div className={styles.examInfo}>
                    <div className={styles.examBadges}>
                      <StatusBadge value={String(exam["status"] ?? "Em análise")} />
                      <StatusBadge value={String(exam["category"] ?? "Exame")} tone="info" />
                    </div>
                    <h4 className={styles.examTitle}>{String(exam["title"])}</h4>
                    <p className={styles.examMeta}>
                      {doctorName ? `Solicitante: ${doctorName}` : "Sem médico solicitante vinculado"}
                    </p>
                    {exam["notes"] && (
                      <p className={styles.examNotes}>Obs.: {String(exam["notes"])}</p>
                    )}
                  </div>
                  <div className={styles.cardTopRight}>
                    <span className={styles.examDate}>{formatDateBr(exam["exam_date"])}</span>
                    {onDeleteExam && (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            aria-label="Mais ações"
                          >
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem
                            className={styles.menuItemDestructive}
                            onClick={() => onDeleteExam(exam)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Excluir exame
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </div>
                </div>

                <div className={styles.uploadRow}>
                  <div
                    role="button"
                    tabIndex={0}
                    className={cn(
                      styles.dropzone,
                      isDragging && styles.dropzoneDragging,
                      selectedFile && styles.dropzoneSelected,
                    )}
                    onClick={() => inputRefs.current[exam.id]?.click()}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        inputRefs.current[exam.id]?.click();
                      }
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDraggingExamId(exam.id);
                    }}
                    onDragLeave={() => setDraggingExamId(null)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDraggingExamId(null);
                      const dropped = e.dataTransfer.files?.[0] ?? null;
                      pickFile(exam.id, dropped);
                    }}
                  >
                    <input
                      ref={(el) => {
                        inputRefs.current[exam.id] = el;
                      }}
                      type="file"
                      accept="application/pdf,image/jpeg,image/png"
                      className={styles.hiddenInput}
                      onChange={(e) => pickFile(exam.id, e.target.files?.[0] ?? null)}
                    />
                    <div className={styles.dropzoneContent}>
                      {selectedFile ? (
                        <FileCheck2 className="h-5 w-5 shrink-0 text-primary" />
                      ) : (
                        <FileUp className="h-5 w-5 shrink-0 text-muted-foreground" />
                      )}
                      <div className={styles.dropzoneText}>
                        <span className={styles.dropzoneTitle}>
                          {selectedFile
                            ? selectedFile.name
                            : "Arraste o laudo aqui ou clique para selecionar"}
                        </span>
                        <span className={styles.dropzoneHint}>
                          {selectedFile
                            ? `${formatFileSize(selectedFile.size)} · Pronto para liberar`
                            : "PDF, JPG ou PNG · até 10 MB"}
                        </span>
                      </div>
                    </div>

                    {selectedFile && (
                      <button
                        type="button"
                        aria-label="Remover arquivo selecionado"
                        className={styles.clearFileBtn}
                        onClick={(e) => {
                          e.stopPropagation();
                          clearFile(exam.id);
                        }}
                      >
                        <X className="h-4 w-4" />
                      </button>
                    )}
                  </div>

                  <Button
                    type="button"
                    className={styles.releaseBtn}
                    disabled={!selectedFile || Boolean(releasingId)}
                    onClick={() => {
                      void handleRelease(exam);
                    }}
                  >
                    {isReleasing ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Enviando…
                      </>
                    ) : (
                      <>
                        <Upload className="h-4 w-4" />
                        Liberar Resultado
                      </>
                    )}
                  </Button>
                </div>
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
}
