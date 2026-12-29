import { today } from "@/lib/clinic";
import { demoData } from "@/lib/clinic-demo";
import { formatDateBr } from "@/lib/date";
import type { QueueEntryItem } from "./queueService";
import type { ClinicalVisitItem } from "./visitsService";
import type { ClinicalProtocolItem } from "./protocolsService";
import type { ClinicalDocumentItem } from "./clinicalDocumentsService";
import type { DocumentReviewItem, RecordCorrectionItem } from "./reviewsService";

function createInitialStore() {
  const base = demoData();
  const patients = base.rows.patients;
  const doctors = base.rows.doctors;
  const p1 = patients[0];
  const p2 = patients[1] ?? p1;
  const p3 = patients[2] ?? p1;
  const d1 = doctors[0];
  const d2 = doctors[1] ?? d1;
  const d = today();
  const nowIso = new Date().toISOString();

  const queue: QueueEntryItem[] = [
    {
      id: "q-1",
      patient_id: p1?.id ?? "pat-1",
      patient_name: String(p1?.["full_name"] ?? "Maria Clara Oliveira"),
      patient_cpf: String(p1?.["cpf"] ?? "123.456.789-00"),
      doctor_id: d1?.id ?? "doc-1",
      doctor_name: String(d1?.["full_name"] ?? "Dr. Rafael Calazans"),
      doctor_specialty: String(d1?.["specialty"] ?? "Clínica Médica"),
      doctor_crm: String(d1?.["crm"] ?? "CRM-DF 14520"),
      appointment_id: null,
      exam_result_id: base.rows.exam_results[0]?.id ?? "ex-demo-1",
      exam_result: {
        id: base.rows.exam_results[0]?.id ?? "ex-demo-1",
        title: "Ultrassonografia Abdominal Total",
        category: "Ultrassonografia",
        status: "Em análise",
        has_file: false,
      },
      visit_id: null,
      service_type: "ultrassom",
      priority: "urgente",
      status: "aguardando",
      called_at: null,
      started_at: null,
      finished_at: null,
      notes: "Paciente em jejum de 8h para USG abdominal.",
      created_by: 1,
      created_by_name: "Recepção Calazans",
      created_at: nowIso,
    },
    {
      id: "q-2",
      patient_id: p2?.id ?? "pat-2",
      patient_name: String(p2?.["full_name"] ?? "José Roberto Mendes"),
      patient_cpf: String(p2?.["cpf"] ?? "234.567.890-11"),
      doctor_id: d2?.id ?? "doc-2",
      doctor_name: String(d2?.["full_name"] ?? "Dra. Helena Vasconcelos"),
      doctor_specialty: String(d2?.["specialty"] ?? "Gastroenterologia"),
      doctor_crm: String(d2?.["crm"] ?? "CRM-DF 19842"),
      appointment_id: null,
      visit_id: "vis-1",
      service_type: "consulta",
      priority: "prioritario",
      status: "em_atendimento",
      called_at: nowIso,
      started_at: nowIso,
      finished_at: null,
      notes: "Retorno com exames laboratoriais.",
      created_by: 1,
      created_by_name: "Recepção Calazans",
      created_at: nowIso,
    },
    {
      id: "q-3",
      patient_id: p3?.id ?? "pat-3",
      patient_name: String(p3?.["full_name"] ?? "Ana Beatriz Farias"),
      patient_cpf: String(p3?.["cpf"] ?? "345.678.901-22"),
      doctor_id: d1?.id ?? "doc-1",
      doctor_name: String(d1?.["full_name"] ?? "Dr. Rafael Calazans"),
      doctor_specialty: String(d1?.["specialty"] ?? "Clínica Médica"),
      doctor_crm: String(d1?.["crm"] ?? "CRM-DF 14520"),
      appointment_id: null,
      visit_id: "vis-2",
      service_type: "laboratorial",
      priority: "normal",
      status: "finalizado",
      called_at: nowIso,
      started_at: nowIso,
      finished_at: nowIso,
      notes: "Coleta concluída sem intercorrências.",
      created_by: 1,
      created_by_name: "Recepção Calazans",
      created_at: nowIso,
    },
  ];

  const protocols: ClinicalProtocolItem[] = [
    {
      id: "prot-1",
      title: "Consulta Clínica — Avaliação Inicial",
      category: "consulta",
      specialty: "Clínica Médica",
      content_template:
        "Queixa principal: [descrever]\nHistória da doença atual: Início, duração e fatores associados.\nExame físico: BEG, corado, hidratado, acianótico, anictérico. PA: ___x___ mmHg, FC: ___ bpm.\nConduta: Orientações gerais, solicitação de exames e retorno em 30 dias.",
      active: true,
      created_by: 1,
      created_by_name: "Dr. Rafael Calazans",
      created_at: nowIso,
      updated_at: nowIso,
    },
    {
      id: "prot-2",
      title: "Receituário — Tratamento Dispepsia / Gastrite",
      category: "receituario",
      specialty: "Gastroenterologia",
      content_template:
        "USO ORAL\n\n1. Pantoprazol 40 mg ---------------- 1 caixa\n   Tomar 1 comprimido em jejum, 30 minutos antes do café da manhã, por 28 dias.\n\n2. Domperidona 10 mg ---------------- 1 caixa\n   Tomar 1 comprimido 15 minutos antes do almoço e jantar, se plenitude ou náuseas.\n\nOrientações: Evitar café em excesso, frituras e deitar logo após as refeições.",
      active: true,
      created_by: 1,
      created_by_name: "Dra. Helena Vasconcelos",
      created_at: nowIso,
      updated_at: nowIso,
    },
    {
      id: "prot-3",
      title: "Laudo Padrão — Ultrassonografia de Abdome Total",
      category: "ultrassom",
      specialty: "Radiologia e Diagnóstico por Imagem",
      content_template:
        "ULTRASSONOGRAFIA DE ABDOME TOTAL\n\nFígado: Dimensões normais, contornos regulares e ecotextura homogênea.\nVesícula biliar: Normodistendida, paredes finas, sem cálculos no seu interior.\nPâncreas e baço: Aspecto ultrassonográfico preservado.\nRins: Tópicos, dimensões normais, relação córtico-medular preservada, sem dilatação pielocalicial.\n\nImpressão diagnóstica: Exame ultrassonográfico dentro dos limites da normalidade.",
      active: true,
      created_by: 1,
      created_by_name: "Dr. Rafael Calazans",
      created_at: nowIso,
      updated_at: nowIso,
    },
    {
      id: "prot-4",
      title: "Atestado Médico Padrão",
      category: "atestado",
      specialty: "Clínica Médica",
      content_template:
        "Atesto, para os devidos fins, que o(a) paciente acima identificado(a) compareceu a esta unidade para atendimento médico nesta data, necessitando de afastamento de suas atividades laborais por ___ dia(s) a partir de hoje.",
      active: true,
      created_by: 1,
      created_by_name: "Dr. Rafael Calazans",
      created_at: nowIso,
      updated_at: nowIso,
    },
  ];

  const visits: ClinicalVisitItem[] = [
    {
      id: "vis-1",
      patient_id: p2?.id ?? "pat-2",
      patient_name: String(p2?.["full_name"] ?? "José Roberto Mendes"),
      doctor_id: d2?.id ?? "doc-2",
      doctor_name: String(d2?.["full_name"] ?? "Dra. Helena Vasconcelos"),
      doctor_crm: String(d2?.["crm"] ?? "CRM-DF 19842"),
      queue_entry_id: "q-2",
      visit_date: d,
      chief_complaint: "Pirose e desconforto epigástrico pós-prandial",
      anamnesis: "Relata azia frequente há 3 semanas, pior após refeições noturnas. Nega perda ponderal ou disfagia.",
      physical_exam: "Abdome flácido, discreta dor à palpação epigástrica, sem sinais de irritação peritoneal.",
      diagnosis: "Doença do refluxo gastroesofágico (DRGE) / Dispepsia",
      conduct: "Prescrito IBP por 28 dias, medidas antirrefluxo e solicitação de endoscopia digestiva alta.",
      status: "rascunho",
      documents_count: 1,
      created_at: nowIso,
      updated_at: nowIso,
    },
    {
      id: "vis-2",
      patient_id: p1?.id ?? "pat-1",
      patient_name: String(p1?.["full_name"] ?? "Maria Clara Oliveira"),
      doctor_id: d1?.id ?? "doc-1",
      doctor_name: String(d1?.["full_name"] ?? "Dr. Rafael Calazans"),
      doctor_crm: String(d1?.["crm"] ?? "CRM-DF 14520"),
      queue_entry_id: null,
      visit_date: d,
      chief_complaint: "Avaliação preventiva anual",
      anamnesis: "Paciente assintomática, prática regular de atividade física.",
      physical_exam: "PA 118x74 mmHg, FC 68 bpm, ausculta cardiopulmonar sem alterações.",
      diagnosis: "Check-up preventivo sem alterações clínicas",
      conduct: "Solicitado hemograma completo, perfil lipídico e glicemia em jejum.",
      status: "finalizado",
      documents_count: 1,
      created_at: nowIso,
      updated_at: nowIso,
    },
  ];

  const documents: ClinicalDocumentItem[] = [
    {
      id: "doc-clin-1",
      visit_id: "vis-1",
      patient_id: p2?.id ?? "pat-2",
      patient_name: String(p2?.["full_name"] ?? "José Roberto Mendes"),
      doctor_id: d2?.id ?? "doc-2",
      doctor_name: String(d2?.["full_name"] ?? "Dra. Helena Vasconcelos"),
      doctor_crm: String(d2?.["crm"] ?? "CRM-DF 19842"),
      doctor_specialty: String(d2?.["specialty"] ?? "Gastroenterologia"),
      type: "receituario",
      title: "Receituário — Tratamento Dispepsia / Gastrite",
      content: protocols[1]!.content_template,
      pdf_settings: { paper: "a4", show_header: true, show_signature: true },
      issued_at: nowIso,
      created_by: 1,
      created_by_name: "Dra. Helena Vasconcelos",
      created_at: nowIso,
      updated_at: nowIso,
    },
  ];

  const reviews: DocumentReviewItem[] = [
    {
      id: "rev-1",
      reviewable_type: "visit",
      reviewable_id: "vis-2",
      reviewable_label: `Prontuário · ${formatDateBr(d)}`,
      reviewer_id: 1,
      reviewer_name: "Dr. Rafael Calazans",
      status: "pendente",
      comments: "Conferir inclusão de recomendação de retorno em 12 meses.",
      reviewed_at: null,
      created_at: nowIso,
    },
  ];

  const corrections: RecordCorrectionItem[] = [
    {
      id: "cor-1",
      correctable_type: "visit",
      correctable_id: "vis-2",
      correctable_label: `Prontuário · ${formatDateBr(d)}`,
      requested_by: 1,
      requested_by_name: "Dr. Rafael Calazans",
      reason: "Complementação do exame físico com valor da frequência cardíaca.",
      previous_snapshot: {
        diagnosis: "Check-up preventivo",
        physical_exam: "PA 118x74 mmHg, ausculta cardiopulmonar normal.",
        status: "finalizado",
      },
      new_snapshot: {
        diagnosis: "Check-up preventivo sem alterações clínicas",
        physical_exam: "PA 118x74 mmHg, FC 68 bpm, ausculta cardiopulmonar sem alterações.",
        status: "finalizado",
      },
      applied_by: 1,
      applied_by_name: "Dr. Rafael Calazans",
      applied_at: nowIso,
      created_at: nowIso,
    },
  ];

  return { queue, protocols, visits, documents, reviews, corrections };
}

export const clinicalDemoStore = createInitialStore();
