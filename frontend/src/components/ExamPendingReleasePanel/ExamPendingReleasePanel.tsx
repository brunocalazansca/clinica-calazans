import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  FileCheck2,
  FileUp,
  Loader2,
  Search,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/Button/Button";
import { EmptyState } from "@/components/EmptyState/EmptyState";
import { Input } from "@/components/Input/Input";
import { LoadingSkeleton } from "@/components/LoadingSkeleton/LoadingSkeleton";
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
}: {
  pendingRows: Row[];
  loading: boolean;
  initialPatientId?: string | null;
}) {
  const data = useClinic();
  const query = useQueryClient();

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

  // Group pending exams by patient for quick selection
  const pendingPatients = useMemo(() => {
    const map = new Map<
      string,
      { id: string; name: string; cpf: string; count: number }
    >();

    for (const exam of pendingRows) {
      const pid = String(exam["patient_id"] ?? "");
      if (!pid) continue;
      const existing = map.get(pid);
      if (existing) {
        existing.count += 1;
      } else {
        const patientName = String(
          exam["patient_name"] ?? resolveName(data, "patients", pid),
        );
        const patientCpf = String(exam["patient_cpf"] ?? "");
        map.set(pid, { id: pid, name: patientName, cpf: patientCpf, count: 1 });
      }
    }

    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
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

  // Auto-select first matching patient when none selected or previous patient has no more pending exams
  useEffect(() => {
    if (filteredPatients.length === 0) {
      setSelectedPatientId("");
      return;
    }
    const stillExists = filteredPatients.some((p) => p.id === selectedPatientId);
    if (!stillExists) {
      setSelectedPatientId(filteredPatients[0]!.id);
    }
  }, [filteredPatients, selectedPatientId]);

  const selectedPatient = pendingPatients.find((p) => p.id === selectedPatientId) ?? null;

  const patientPendingExams = useMemo(
    () =>
      selectedPatientId
        ? pendingRows.filter((r) => String(r["patient_id"] ?? "") === selectedPatientId)
        : [],
    [pendingRows, selectedPatientId],
  );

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
      {/* Patient Selector Card */}
      <section className={styles.selectorCard}>
        <div className={styles.selectorHeader}>
          <div>
            <h2 className={styles.selectorTitle}>Pacientes com exames para lançar resultado</h2>
            <p className={styles.selectorSub}>
              Selecione um paciente para anexar e liberar os laudos pendentes ou realizados (
              {pendingRows.length} no total).
            </p>
          </div>
          <div className={styles.searchWrap}>
            <Search className={styles.searchIcon} />
            <Input
              aria-label="Buscar paciente com exames pendentes"
              placeholder="Buscar paciente por nome ou CPF…"
              className={styles.searchInput}
              value={patientSearch}
              onChange={(e) => setPatientSearch(e.target.value)}
            />
          </div>
        </div>

        {filteredPatients.length === 0 ? (
          <p className={styles.listMeta}>
            Nenhum paciente com exames pendentes encontrado para “{patientSearch}”.
          </p>
        ) : (
          <div className={styles.patientGrid} role="listbox" aria-label="Pacientes pendentes">
            {filteredPatients.map((patient) => {
              const active = patient.id === selectedPatientId;
              return (
                <button
                  key={patient.id}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => setSelectedPatientId(patient.id)}
                  className={cn(styles.patientChip, active && styles.patientChipActive)}
                >
                  <span>{patient.name}</span>
                  <span className={styles.chipCount}>{patient.count}</span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Selected Patient's Pending Exams */}
      {selectedPatient && (
        <section className={styles.cardsList}>
          <div className={styles.listHeader}>
            <h3 className={styles.listTitle}>
              Exames para lançar resultado · {selectedPatient.name}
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
                  <span className={styles.examDate}>{formatDateBr(exam["exam_date"])}</span>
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
