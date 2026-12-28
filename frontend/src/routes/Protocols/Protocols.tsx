import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import {
  BookOpenText,
  Eye,
  Loader2,
  Pencil,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { ClinicLayout } from "@/components/ClinicLayout/ClinicLayout";
import { PageHeader } from "@/components/PageHeader/PageHeader";
import { DataTable, type DataColumn } from "@/components/DataTable/DataTable";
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
import {
  enforceModuleAccess,
  requireAuth,
  STATIC_CATALOG_STALE_TIME,
  useClinic,
} from "@/lib/clinic-query";
import { useDebounce } from "@/hooks/useDebounce";
import {
  protocolsService,
  type ClinicalProtocolItem,
  type ProtocolCategory,
} from "@/services/protocolsService";
import styles from "./Protocols.module.scss";

export const Route = createFileRoute("/protocols")({
  beforeLoad: requireAuth,
  loader: ({ context }) => enforceModuleAccess(context.queryClient, "protocols"),
  head: () =>
    clinicHead("Protocolos Clínicos", "Modelos padronizados de consultas, exames e receituários."),
  pendingComponent: () => <LoadingSkeleton variant="page" />,
  component: ProtocolsPage,
});

const CATEGORY_LABELS: Record<ProtocolCategory, string> = {
  consulta: "Consulta",
  ultrassom: "Ultrassom",
  endoscopia: "Endoscopia",
  colonoscopia: "Colonoscopia",
  receituario: "Receituário",
  atestado: "Atestado",
};

function ProtocolsPage() {
  const clinic = useClinic();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search, 300);
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<ClinicalProtocolItem | null>(null);
  const [viewing, setViewing] = useState<ClinicalProtocolItem | null>(null);
  const [deleting, setDeleting] = useState<ClinicalProtocolItem | null>(null);

  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<ProtocolCategory>("consulta");
  const [specialty, setSpecialty] = useState("");
  const [template, setTemplate] = useState("");
  const [active, setActive] = useState(true);

  const protocolsQuery = useQuery({
    queryKey: ["clinical-protocols"],
    staleTime: STATIC_CATALOG_STALE_TIME,
    queryFn: () => protocolsService.list(),
  });

  const saveMutation = useMutation({
    mutationFn: () => {
      const payload = {
        title: title.trim(),
        category,
        specialty: specialty.trim() || null,
        content_template: template.trim(),
        active,
      };
      if (editing) {
        return protocolsService.update(editing.id, payload);
      }
      return protocolsService.create(payload);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["clinical-protocols"] });
      toast.success(editing ? "Protocolo atualizado." : "Protocolo criado com sucesso.");
      setSheetOpen(false);
      setEditing(null);
    },
    onError: (err) => toast.error(err.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => protocolsService.remove(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["clinical-protocols"] });
      toast.success("Protocolo removido.");
      setDeleting(null);
    },
    onError: (err) => toast.error(err.message),
  });

  const rows = useMemo(
    () =>
      (protocolsQuery.data ?? []).filter((item) => {
        if (categoryFilter !== "all" && item.category !== categoryFilter) return false;
        if (debouncedSearch) {
          const term = debouncedSearch.toLowerCase();
          return (
            item.title.toLowerCase().includes(term) ||
            String(item.specialty ?? "")
              .toLowerCase()
              .includes(term)
          );
        }
        return true;
      }),
    [protocolsQuery.data, categoryFilter, debouncedSearch],
  );

  if (clinic.role === "paciente") {
    return (
      <ClinicLayout active="protocols" title="Protocolos">
        <section className={styles.restrictedCard}>
          <EmptyState
            icon={ShieldAlert}
            title="Acesso restrito"
            description="Os protocolos clínicos são restritos ao corpo clínico e equipe."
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

  function openNew() {
    setEditing(null);
    setTitle("");
    setCategory("consulta");
    setSpecialty("");
    setTemplate("");
    setActive(true);
    setSheetOpen(true);
  }

  function openEdit(item: ClinicalProtocolItem) {
    setEditing(item);
    setTitle(item.title);
    setCategory(item.category);
    setSpecialty(item.specialty ?? "");
    setTemplate(item.content_template);
    setActive(item.active);
    setSheetOpen(true);
  }

  const columns: DataColumn<ClinicalProtocolItem>[] = [
    {
      key: "title",
      label: "Título do Protocolo",
      render: (r) => r.title,
    },
    {
      key: "category",
      label: "Categoria",
      render: (r) => <StatusBadge value={CATEGORY_LABELS[r.category] ?? r.category} tone="info" />,
    },
    {
      key: "specialty",
      label: "Especialidade",
      render: (r) => r.specialty ?? "Geral",
    },
    {
      key: "active",
      label: "Status",
      render: (r) => <StatusBadge value={r.active ? "Ativo" : "Inativo"} />,
    },
  ];

  return (
    <ClinicLayout active="protocols" title="Protocolos">
      <motion.div
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18 }}
        className={styles.container}
      >
        <PageHeader
          title="Protocolos Clínicos"
          subtitle="Cadastre modelos reutilizáveis para acelerar prontuários, laudos e receituários."
          action={
            <Button onClick={openNew}>
              <Plus className="h-4 w-4" />
              Novo protocolo
            </Button>
          }
        />

        <section className={styles.panel}>
          <div className={styles.toolbar}>
            <div className={styles.searchWrap}>
              <Search className={styles.searchIcon} />
              <Input
                placeholder="Buscar protocolo por título ou especialidade…"
                className={styles.searchInput}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <div className={styles.categoryFilter}>
              <Select value={categoryFilter} onValueChange={setCategoryFilter}>
                <SelectTrigger aria-label="Filtrar por categoria">
                  <SelectValue placeholder="Todas categorias" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todas categorias</SelectItem>
                  {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                    <SelectItem key={k} value={k}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <DataTable
            rows={rows}
            columns={columns}
            loading={protocolsQuery.isPending}
            primaryAction={(item) => (
              <Button size="xs" variant="outline" onClick={() => openEdit(item)}>
                <Pencil className="h-3.5 w-3.5" />
                Editar
              </Button>
            )}
            menuActions={(item) => [
              {
                label: "Visualizar modelo",
                icon: Eye,
                onClick: () => setViewing(item),
              },
              {
                label: "Editar protocolo",
                icon: Pencil,
                onClick: () => openEdit(item),
              },
              {
                label: "Excluir protocolo",
                icon: Trash2,
                destructive: true,
                separatorBefore: true,
                onClick: () => setDeleting(item),
              },
            ]}
            empty={
              <EmptyState
                icon={BookOpenText}
                title="Nenhum protocolo cadastrado"
                description="Crie modelos clínicos para aplicar com um clique nos atendimentos e receitas."
                action={
                  <Button size="sm" onClick={openNew}>
                    <Plus className="h-4 w-4" />
                    Novo protocolo
                  </Button>
                }
              />
            }
          />
        </section>

        <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
          <SheetContent>
            <SheetHeader>
              <SheetTitle>{editing ? "Editar Protocolo" : "Novo Protocolo Clínico"}</SheetTitle>
              <SheetDescription>
                Defina a categoria e o texto padrão que será inserido nos atendimentos ou
                documentos.
              </SheetDescription>
            </SheetHeader>

            <form
              className={styles.form}
              onSubmit={(e) => {
                e.preventDefault();
                if (!title.trim() || !template.trim()) {
                  toast.error("Preencha o título e o conteúdo do modelo.");
                  return;
                }
                saveMutation.mutate();
              }}
            >
              <div className={styles.field}>
                <Label htmlFor="protocol-title">Título</Label>
                <Input
                  id="protocol-title"
                  placeholder="Ex.: Receituário — Dispepsia"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                />
              </div>

              <div className={styles.field}>
                <Label>Categoria</Label>
                <Select
                  value={category}
                  onValueChange={(v) => setCategory(v as ProtocolCategory)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                      <SelectItem key={k} value={k}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className={styles.field}>
                <Label htmlFor="protocol-specialty">Especialidade</Label>
                <Input
                  id="protocol-specialty"
                  placeholder="Ex.: Gastroenterologia, Radiologia…"
                  value={specialty}
                  onChange={(e) => setSpecialty(e.target.value)}
                />
              </div>

              <div className={styles.field}>
                <Label htmlFor="protocol-template">Conteúdo do modelo</Label>
                <Textarea
                  id="protocol-template"
                  rows={8}
                  placeholder="Texto padrão do protocolo clínico…"
                  value={template}
                  onChange={(e) => setTemplate(e.target.value)}
                  required
                />
              </div>

              <div className={styles.switchRow}>
                <div>
                  <p className={styles.switchLabel}>Protocolo ativo</p>
                  <p className={styles.switchSub}>Disponível para seleção durante atendimentos.</p>
                </div>
                <Switch checked={active} onCheckedChange={setActive} />
              </div>

              <div className={styles.formFooter}>
                <Button type="button" variant="outline" onClick={() => setSheetOpen(false)}>
                  Cancelar
                </Button>
                <Button type="submit" disabled={saveMutation.isPending}>
                  {saveMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                  {editing ? "Salvar alterações" : "Criar protocolo"}
                </Button>
              </div>
            </form>
          </SheetContent>
        </Sheet>

        <DetailSheet
          open={Boolean(viewing)}
          onOpenChange={(open) => !open && setViewing(null)}
          title={viewing?.title ?? "Protocolo"}
          subtitle="Visualização completa do modelo clínico"
          items={
            viewing
              ? [
                  { label: "Categoria", value: CATEGORY_LABELS[viewing.category] ?? viewing.category },
                  { label: "Especialidade", value: viewing.specialty ?? "Geral" },
                  { label: "Status", value: <StatusBadge value={viewing.active ? "Ativo" : "Inativo"} /> },
                  {
                    label: "Modelo",
                    value: <div className={styles.templatePreview}>{viewing.content_template}</div>,
                  },
                ]
              : []
          }
        />

        <ConfirmDialog
          open={Boolean(deleting)}
          onOpenChange={(open) => !open && setDeleting(null)}
          title="Excluir protocolo clínico?"
          description="Este modelo deixará de aparecer para seleção nos atendimentos e documentos."
          confirmLabel="Excluir"
          destructive
          loading={deleteMutation.isPending}
          onConfirm={() => {
            if (deleting) deleteMutation.mutate(deleting.id);
          }}
        />
      </motion.div>
    </ClinicLayout>
  );
}
