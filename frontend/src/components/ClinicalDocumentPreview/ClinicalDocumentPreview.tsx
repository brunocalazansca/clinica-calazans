import { useState } from "react";
import {
  CLINIC_IDENTITY,
  DOC_TYPE_LABELS,
  formatDoctorCrm,
  numberToPortugueseWords,
  parseDateParts,
  resolveDocumentTemplate,
  type ClinicalDocumentPdfSettings,
  type ClinicalDocumentType,
  type ClinicIdentityConfig,
} from "@/lib/clinic-identity";
import { cn } from "@/lib/utils";
import styles from "./ClinicalDocumentPreview.module.scss";

export interface ClinicalDocumentPreviewProps {
  type: ClinicalDocumentType | "";
  title?: string;
  content: string;
  patientName?: string | null;
  patientCpf?: string | null;
  doctorName?: string | null;
  doctorCrm?: string | null;
  doctorSpecialty?: string | null;
  issuedAt?: string | null;
  pdfSettings?: ClinicalDocumentPdfSettings | null;
  clinic?: Partial<ClinicIdentityConfig> | null;
  sticky?: boolean;
}

function extractExtraNotes(content?: string): string {
  const trimmed = String(content ?? "").trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("Atesto para os devidos fins")) {
    const parts = trimmed.split(/\n\n+/);
    return parts.slice(1).join("\n\n").trim();
  }
  return trimmed;
}

export function ClinicalDocumentPreview({
  type,
  title,
  content,
  patientName,
  patientCpf,
  doctorName,
  doctorCrm,
  doctorSpecialty,
  issuedAt,
  pdfSettings,
  clinic: clinicOverride,
  sticky = true,
}: ClinicalDocumentPreviewProps) {
  const [previewVia, setPreviewVia] = useState<"1" | "2">("1");

  const clinic: ClinicIdentityConfig = {
    ...CLINIC_IDENTITY,
    ...(clinicOverride ?? {}),
  };

  const settings = pdfSettings ?? {};
  const template = resolveDocumentTemplate(type || "receituario", settings);
  const issueParts = parseDateParts(issuedAt);
  const crmText = formatDoctorCrm(doctorCrm);
  const doctorCreds = [crmText, (doctorSpecialty ?? "").trim()].filter(Boolean).join(" · ");
  const safePatient = (patientName ?? "").trim();
  const safeDoctor = (doctorName ?? "").trim() || "Médico Responsável";

  // MODELO 2 — Receituário de Controle Especial
  if (template === "receituario_controle_especial") {
    const includeSecondVia = settings.include_second_via !== false;
    const viaLabel =
      includeSecondVia && previewVia === "2" ? "2ª VIA - PACIENTE" : "1ª VIA - FARMÁCIA";
    const buyer = settings.buyer_info ?? {};
    const prescLines = (content || "").split("\n");
    const ruledCount = Math.max(10, prescLines.length);

    return (
      <aside className={cn(styles.wrapper, sticky && styles.sticky)}>
        {includeSecondVia && (
          <div className={styles.viaSwitcherBar}>
            <span className={styles.viaSwitcherHint}>
              PDF com 2 vias ({settings.second_via_layout === "side_by_side" ? "lado a lado" : "2 páginas"})
            </span>
            <div className={styles.viaTabs} role="tablist" aria-label="Visualizar via">
              <button
                type="button"
                role="tab"
                aria-selected={previewVia === "1"}
                className={cn(styles.viaTab, previewVia === "1" && styles.viaTabActive)}
                onClick={() => setPreviewVia("1")}
              >
                1ª Via (Farmácia)
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={previewVia === "2"}
                className={cn(styles.viaTab, previewVia === "2" && styles.viaTabActive)}
                onClick={() => setPreviewVia("2")}
              >
                2ª Via (Paciente)
              </button>
            </div>
          </div>
        )}

        <div className={styles.paper}>
          {/* 2-Column Header */}
          <div className={styles.ceHeader}>
            <div className={styles.brandBlock}>
              <img src={clinic.logoUrl} alt={clinic.name} className={styles.logo} />
              <div>
                <p className={styles.clinicName}>{clinic.name}</p>
                <p className={styles.clinicSub}>{clinic.subtitle}</p>
              </div>
            </div>
            <div className={styles.ceClinicMeta}>
              <p>
                <strong>Fones:</strong> {clinic.phones}
              </p>
              <p>
                <strong>End.:</strong> {clinic.address}
              </p>
            </div>
          </div>

          <div className={styles.ceBody}>
            <div className={styles.ceViaLabel}>{viaLabel}</div>
            <h3 className={styles.ceTitle}>RECEITUÁRIO DE CONTROLE ESPECIAL</h3>

            <div className={styles.inlineLine}>
              <span className={styles.inlineLabel}>Paciente:</span>
              <span className={styles.inlineValue}>{safePatient}</span>
            </div>
            <div className={styles.inlineLine}>
              <span className={styles.inlineLabel}>Endereço:</span>
              <span className={styles.inlineValue}>{settings.patient_address ?? ""}</span>
            </div>

            <div className={styles.cePrescBlock}>
              <div className={styles.inlineLine}>
                <span className={styles.inlineLabel}>Prescrição:</span>
                <span className={styles.inlineValue}>{prescLines[0] ?? ""}</span>
              </div>
              {Array.from({ length: ruledCount - 1 }, (_, i) => (
                <div key={i} className={styles.ruledLine}>
                  {prescLines[i + 1] ?? ""}
                </div>
              ))}
            </div>

            {/* Signature row: Date left, Doctor Signature right */}
            <div className={styles.ceSigRow}>
              <div className={styles.dateRow}>
                <span>Data:</span>
                <span className={styles.dateSeg}>{issueParts.day}</span>
                <span>/</span>
                <span className={styles.dateSeg}>{issueParts.month}</span>
                <span>/</span>
                <span className={styles.dateSegYear}>{issueParts.year}</span>
              </div>
              <div className={styles.sigBlockRight}>
                <span className={styles.sigLine} />
                <span className={styles.sigCaption}>Assinatura e Carimbo do Médico</span>
                <strong className={styles.sigDoctor}>{safeDoctor}</strong>
                {doctorCreds && <span className={styles.sigCreds}>{doctorCreds}</span>}
              </div>
            </div>

            {/* Bottom 2-column box: Comprador + Fornecedor */}
            <div className={styles.ceBottomGrid}>
              <div className={styles.ceBox}>
                <h4 className={styles.ceBoxTitle}>Identificação do Comprador</h4>
                <div className={styles.ceSmallLine}>
                  <span>Nome:</span>
                  <span className={styles.inlineValue}>{buyer.name ?? ""}</span>
                </div>
                <div className={styles.ceSmallLine}>
                  <span>Identidade (RG):</span>
                  <span className={styles.inlineValue}>{buyer.rg ?? ""}</span>
                </div>
                <div className={styles.ceSmallLine}>
                  <span>End.:</span>
                  <span className={styles.inlineValue}>{buyer.address ?? ""}</span>
                </div>
                <div className={styles.ceCityUfRow}>
                  <div className={styles.ceSmallLine}>
                    <span>Cidade:</span>
                    <span className={styles.inlineValue}>{buyer.city ?? ""}</span>
                  </div>
                  <div className={cn(styles.ceSmallLine, styles.ceUfField)}>
                    <span>UF:</span>
                    <span className={styles.inlineValue}>{buyer.uf ?? ""}</span>
                  </div>
                </div>
                <div className={styles.ceSmallLine}>
                  <span>Telefone:</span>
                  <span className={styles.inlineValue}>{buyer.phone ?? ""}</span>
                </div>
              </div>

              <div className={cn(styles.ceBox, styles.ceSupplierBox)}>
                <h4 className={styles.ceBoxTitle}>Identificação do Fornecedor</h4>
                <div className={styles.ceStampSpace} />
                <div className={styles.cePharmFooter}>
                  <div className={styles.cePharmSig}>
                    <span className={styles.cePharmLine} />
                    <span>Assinatura do farmacêutico</span>
                  </div>
                  <div className={styles.cePharmDate}>
                    <span className={styles.cePharmDateLines}>___/___/_____</span>
                    <span>Data</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </aside>
    );
  }

  // MODELO 3 — Atestado Médico
  if (template === "atestado_medico") {
    const attParts = parseDateParts(settings.attendance_date || issuedAt);
    const attTime = (settings.attendance_time ?? "").trim();
    const restDays =
      typeof settings.rest_days === "number" && settings.rest_days >= 0
        ? settings.rest_days
        : null;
    const restDaysText =
      (settings.rest_days_text ?? "").trim() ||
      (restDays !== null ? numberToPortugueseWords(restDays) : "");
    const authorizeCid = Boolean(settings.authorize_cid);
    const cidCode = authorizeCid ? (settings.cid_code ?? "").trim() : "";
    const cityUf = (settings.city_uf ?? "").trim() || clinic.cityUf;
    const extraNotes = extractExtraNotes(content);

    return (
      <aside className={cn(styles.wrapper, sticky && styles.sticky)}>
        <div className={styles.paper}>
          <div className={styles.headerNoBorder}>
            <div className={styles.brandBlock}>
              <img src={clinic.logoUrl} alt={clinic.name} className={styles.logo} />
              <div>
                <p className={styles.clinicName}>{clinic.name}</p>
                <p className={styles.clinicSub}>{clinic.subtitle}</p>
              </div>
            </div>
          </div>

          <div className={styles.docBody}>
            <h3 className={styles.atestadoTitle}>ATESTADO MÉDICO</h3>

            <div className={styles.certParagraphs}>
              <div className={styles.inlineLine}>
                <span>Atesto para os devidos fins, que o(a) Sr.(a)</span>
                <span className={styles.inlineValue}>{safePatient}</span>
              </div>

              <div className={styles.certFlowLine}>
                <span>Foi atendido(a) nesta clínica no dia</span>
                <span className={styles.dateSeg}>{attParts.day}</span>
                <span>/</span>
                <span className={styles.dateSeg}>{attParts.month}</span>
                <span>/</span>
                <span className={styles.dateSegYear}>{attParts.year}</span>
                <span>às</span>
                <span className={styles.timeSeg}>{attTime}</span>
                <span>horas.</span>
              </div>

              <div className={styles.certFlowLine}>
                <span>Necessitando de</span>
                <span className={styles.daysSeg}>{restDays !== null ? String(restDays) : ""}</span>
                <span>(</span>
                <span className={styles.daysTextSeg}>{restDaysText}</span>
                <span>) {restDays === 1 ? "dia" : "dias"} de repouso.</span>
              </div>

              <div className={styles.cidAuthRow}>
                <span>Autorizo colocar o CID:</span>
                <span className={styles.cidCheck}>
                  Sim <span className={styles.checkBox}>{authorizeCid ? "X" : ""}</span>
                </span>
                <span className={styles.cidCheck}>
                  Não <span className={styles.checkBox}>{!authorizeCid ? "X" : ""}</span>
                </span>
              </div>

              <div className={styles.cidCodeRow}>
                <span>CID.:</span>
                <span className={styles.cidCodeValue}>{cidCode}</span>
              </div>

              {extraNotes && <p className={styles.extraObs}>{extraNotes}</p>}
            </div>

            <div className={styles.localDateLine}>
              <span>{cityUf},</span>
              <span className={styles.dateSeg}>{issueParts.day}</span>
              <span>de</span>
              <span className={styles.monthSeg}>{issueParts.monthName}</span>
              <span>de</span>
              <span className={styles.dateSegYear}>{issueParts.year}</span>
            </div>

            <div className={styles.sigBlockCenter}>
              <span className={styles.sigLine} />
              <span className={styles.sigCaption}>Assinatura e Carimbo do Médico</span>
              <strong className={styles.sigDoctor}>{safeDoctor}</strong>
              {doctorCreds && <span className={styles.sigCreds}>{doctorCreds}</span>}
            </div>
          </div>

          <div className={styles.footerPlain}>
            <p>End.: {clinic.address}</p>
            <p>Fones: {clinic.phones}</p>
          </div>
        </div>
      </aside>
    );
  }

  // MODELO 4 — Atestado de Comparecimento
  if (template === "atestado_comparecimento") {
    const attParts = parseDateParts(settings.attendance_date || issuedAt);
    const period = (settings.attendance_period ?? "").trim();
    const extraNotes = extractExtraNotes(content);

    return (
      <aside className={cn(styles.wrapper, sticky && styles.sticky)}>
        <div className={styles.paper}>
          <div className={styles.headerWithBorder}>
            <div className={styles.brandBlock}>
              <img src={clinic.logoUrl} alt={clinic.name} className={styles.logo} />
              <div>
                <p className={styles.clinicName}>{clinic.name}</p>
                <p className={styles.clinicSub}>{clinic.subtitle}</p>
              </div>
            </div>
          </div>

          <div className={styles.docBody}>
            <h3 className={styles.comparecimentoTitle}>Atestado de Comparecimento</h3>

            <div className={styles.certParagraphs}>
              <div className={styles.inlineLine}>
                <span>Atesto para os devidos fins, que o(a) Sr.(a)</span>
                <span className={styles.inlineValue}>{safePatient}</span>
              </div>

              <div className={styles.certFlowLine}>
                <span>Compareceu à consulta médica em</span>
                <span className={styles.dateSeg}>{attParts.day}</span>
                <span>/</span>
                <span className={styles.dateSeg}>{attParts.month}</span>
                <span>/</span>
                <span className={styles.dateSegYear}>{attParts.year}</span>
                <span>.</span>
              </div>

              <div className={styles.inlineLine}>
                <span>No período</span>
                <span className={styles.inlineValue}>{period}</span>
                <span>.</span>
              </div>

              {extraNotes && <p className={styles.extraObs}>{extraNotes}</p>}
            </div>

            <div className={styles.comparecimentoDateRow}>
              <div className={styles.dateRow}>
                <span>Data:</span>
                <span className={styles.dateSeg}>{issueParts.day}</span>
                <span>/</span>
                <span className={styles.dateSeg}>{issueParts.month}</span>
                <span>/</span>
                <span className={styles.dateSegYear}>{issueParts.year}</span>
                <span>.</span>
              </div>
            </div>

            <div className={styles.sigAlignRight}>
              <div className={styles.sigBlockRight}>
                <span className={styles.sigLine} />
                <span className={styles.sigCaption}>Assinatura e Carimbo do Médico</span>
                <strong className={styles.sigDoctor}>{safeDoctor}</strong>
                {doctorCreds && <span className={styles.sigCreds}>{doctorCreds}</span>}
              </div>
            </div>
          </div>

          <div className={styles.footerWithBorder}>
            <p>End.: {clinic.address}</p>
            <p>Fones: {clinic.phones}</p>
          </div>
        </div>
      </aside>
    );
  }

  // MODELO 1 — Receituário Simples / Folha Timbrada (base para laudo, encaminhamento e solicitação de exame)
  const effectiveTitle =
    (title ?? "").trim() || (type ? DOC_TYPE_LABELS[type] : "Receituário Simples");

  return (
    <aside className={cn(styles.wrapper, sticky && styles.sticky)}>
      <div className={styles.paper}>
        <div className={styles.headerWithBorder}>
          <div className={styles.brandBlock}>
            <img src={clinic.logoUrl} alt={clinic.name} className={styles.logo} />
            <div>
              <p className={styles.clinicName}>{clinic.name}</p>
              <p className={styles.clinicSub}>{clinic.subtitle}</p>
            </div>
          </div>
        </div>

        <div className={styles.docBody}>
          <h3 className={styles.simplesTitle}>{effectiveTitle}</h3>

          <div className={styles.simplesPatientRow}>
            <div className={styles.inlineLine}>
              <span className={styles.inlineLabel}>Paciente:</span>
              <span className={styles.inlineValue}>{safePatient}</span>
            </div>
            {patientCpf && <span className={styles.patientCpf}>CPF: {patientCpf}</span>}
          </div>

          <div className={styles.simplesContent}>
            {content.trim()
              ? content
              : "O texto do documento aparecerá formatado aqui em tempo real."}
          </div>

          <div className={styles.simplesFooterSig}>
            <span className={styles.simplesDate}>Data: {issueParts.formatted}</span>
            <div className={styles.sigBlockRight}>
              <span className={styles.sigLine} />
              <span className={styles.sigCaption}>Assinatura e Carimbo do Médico</span>
              <strong className={styles.sigDoctor}>{safeDoctor}</strong>
              {doctorCreds && <span className={styles.sigCreds}>{doctorCreds}</span>}
            </div>
          </div>
        </div>

        <div className={styles.footerWithBorder}>
          <p>End.: {clinic.address}</p>
          <p>Fones: {clinic.phones}</p>
        </div>
      </div>
    </aside>
  );
}
