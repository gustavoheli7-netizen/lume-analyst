"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeftRight,
  AlertTriangle,
  PackageX,
  RefreshCw,
  Download,
  PackageSearch,
} from "lucide-react";
import { Card, Badge, Spinner, SectionTitle, Select } from "@/components/ui";
import { api, num } from "@/lib/api";

type TabId = "transfers" | "rupture" | "dead" | "restock";
const TABS: { id: TabId; label: string; icon: any }[] = [
  { id: "transfers", label: "Remanejamentos", icon: ArrowLeftRight },
  { id: "rupture", label: "Risco de ruptura", icon: AlertTriangle },
  { id: "dead", label: "Dead stock", icon: PackageX },
  { id: "restock", label: "Reposição por loja", icon: RefreshCw },
];

const ANO_ATUAL = 2026;

function confTone(c: string): "green" | "amber" | "default" {
  if (c === "alta") return "green";
  if (c === "media") return "amber";
  return "default";
}
function riscoTone(r: string): "red" | "amber" | "default" {
  if (r === "alto") return "red";
  if (r === "medio") return "amber";
  return "default";
}

// Estado "sem estoque importado".
function SemEstoque() {
  return (
    <Card className="p-8 text-center">
      <PackageSearch className="mx-auto text-gold" size={32} />
      <p className="mt-3 text-grafite">
        Nenhum estoque atual importado — estas análises cruzam estoque com vendas.
      </p>
      <Link
        href="/importar"
        className="mt-3 inline-block rounded-xl bg-gradient-to-b from-gold-light to-gold px-4 py-2 text-sm font-medium text-white shadow-gold"
      >
        Ir para Importar
      </Link>
    </Card>
  );
}

function baixarCSV(nome: string, linhas: (string | number)[][]) {
  const csv = linhas
    .map((l) => l.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(";"))
    .join("\n");
  const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nome;
  a.click();
  URL.revokeObjectURL(url);
}

export default function OperacoesPage() {
  const [tab, setTab] = useState<TabId>("transfers");
  const [refData, setRefData] = useState<any>(null);

  useEffect(() => {
    api.reference().then(setRefData).catch(() => {});
  }, []);

  return (
    <div className="mx-auto max-w-5xl">
      <SectionTitle
        title="Operações"
        subtitle="Remanejamento, ruptura, dead stock e reposição — cruzando estoque atual com o histórico de vendas."
      />

      {/* Abas */}
      <div className="mb-5 flex flex-wrap gap-2">
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium transition ${
                active
                  ? "bg-champagne text-gold shadow-sm"
                  : "border border-bege-dark text-grafite-light hover:bg-bege"
              }`}
            >
              <Icon size={16} /> {t.label}
            </button>
          );
        })}
      </div>

      {tab === "transfers" && <TransfersTab refData={refData} />}
      {tab === "rupture" && <RuptureTab refData={refData} />}
      {tab === "dead" && <DeadTab />}
      {tab === "restock" && <RestockTab refData={refData} />}
    </div>
  );
}

// ---- Aba 1: Remanejamentos ----
function TransfersTab({ refData }: { refData: any }) {
  const [grupo, setGrupo] = useState("");
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    api.operations
      .transfers(grupo || undefined, 100)
      .then(setData)
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [grupo]);

  if (loading) return <Spinner label="Calculando remanejamentos…" />;
  if (!data || data.disponivel === false) return <SemEstoque />;
  const rows = data.sugestoes || [];

  return (
    <Card className="p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="text-sm text-grafite-soft">
          {data.total} sugestão(ões) · estoque de{" "}
          {new Date(data.importado_em).toLocaleDateString("pt-BR")}
        </div>
        <div className="flex items-center gap-2">
          <div className="w-48">
            <Select value={grupo} onChange={(e) => setGrupo(e.target.value)}>
              <option value="">Todos os grupos</option>
              {(refData?.grupos || []).map((g: any) => (
                <option key={g.codigo} value={g.codigo}>
                  {g.descricao_grupo}
                </option>
              ))}
            </Select>
          </div>
          <BtnCSV
            onClick={() =>
              baixarCSV("remanejamentos.csv", [
                ["SKU", "Descrição", "De", "Para", "Estoque", "Confiança", "Motivo"],
                ...rows.map((r: any) => [
                  r.sku,
                  r.descricao || "",
                  `${r.de.nome} (${r.de.codigo})`,
                  `${r.para.nome} (${r.para.codigo})`,
                  r.de.estoque,
                  r.confianca,
                  r.motivo,
                ]),
              ])
            }
          />
        </div>
      </div>
      <Tabela
        head={["SKU", "Descrição", "De", "Para", "Qtd", "Confiança", "Motivo"]}
        rows={rows.map((r: any) => [
          <b key="s">{r.sku}</b>,
          r.descricao || "—",
          `${r.de.nome}`,
          `${r.para.nome}`,
          r.de.estoque,
          <Badge key="c" tone={confTone(r.confianca)}>{r.confianca}</Badge>,
          <span key="m" className="text-xs text-grafite-soft">{r.motivo}</span>,
        ])}
      />
    </Card>
  );
}

// ---- Aba 2: Risco de ruptura ----
function RuptureTab({ refData }: { refData: any }) {
  const [loja, setLoja] = useState("");
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    api.operations
      .rupture(loja || undefined, 100)
      .then(setData)
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [loja]);

  if (loading) return <Spinner label="Avaliando risco de ruptura…" />;
  if (!data || data.disponivel === false) return <SemEstoque />;
  const rows = data.resultados || [];

  return (
    <Card className="p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="text-sm text-grafite-soft">
          {data.total} peça(s) · escopo: {data.escopo}
        </div>
        <div className="w-48">
          <Select value={loja} onChange={(e) => setLoja(e.target.value)}>
            <option value="">Todas as lojas</option>
            {(refData?.lojas || []).map((l: any) => (
              <option key={l.codigo} value={l.codigo}>
                {l.nome}
              </option>
            ))}
          </Select>
        </div>
      </div>
      <Tabela
        head={["SKU", "Descrição", "Estoque atual", "Vendas hist.", "Último ano", "Risco"]}
        rows={rows.map((r: any) => [
          <b key="s">{r.sku}</b>,
          r.descricao || "—",
          num(r.estoque_atual),
          num(r.venda_historica),
          r.ultimo_ano_venda ?? "—",
          <Badge key="r" tone={riscoTone(r.risco)}>{r.risco}</Badge>,
        ])}
      />
    </Card>
  );
}

// ---- Aba 3: Dead stock ----
function DeadTab() {
  const [anos, setAnos] = useState(2);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    api.operations
      .deadStock(anos, 100)
      .then(setData)
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [anos]);

  if (loading) return <Spinner label="Buscando dead stock…" />;
  if (!data || data.disponivel === false) return <SemEstoque />;
  const rows = data.resultados || [];

  return (
    <Card className="p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="text-sm text-grafite-soft">{data.total} peça(s) paradas</div>
        <div className="w-48">
          <Select value={anos} onChange={(e) => setAnos(Number(e.target.value))}>
            <option value={2}>Parado há 2+ anos</option>
            <option value={3}>Parado há 3+ anos</option>
            <option value={5}>Parado há 5+ anos</option>
          </Select>
        </div>
      </div>
      <Tabela
        head={["SKU", "Descrição", "Estoque total", "Último ano com venda", "Anos parado", "Lojas"]}
        rows={rows.map((r: any) => [
          <b key="s">{r.sku}</b>,
          r.descricao || "—",
          num(r.estoque_atual_total),
          r.ultimo_ano_venda ?? "nunca",
          r.ultimo_ano_venda ? ANO_ATUAL - r.ultimo_ano_venda : "—",
          <span key="l" className="text-xs text-grafite-soft">
            {(r.por_loja || []).map((p: any) => `${p.nome}:${p.qtd}`).join(" · ")}
          </span>,
        ])}
      />
    </Card>
  );
}

// ---- Aba 4: Reposição por loja ----
function RestockTab({ refData }: { refData: any }) {
  const [loja, setLoja] = useState("");
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!loja) {
      setData(null);
      return;
    }
    setLoading(true);
    api.operations
      .restock(loja, 100)
      .then(setData)
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [loja]);

  return (
    <Card className="p-5">
      <div className="mb-4 w-56">
        <Select value={loja} onChange={(e) => setLoja(e.target.value)}>
          <option value="">Selecione uma loja…</option>
          {(refData?.lojas || []).map((l: any) => (
            <option key={l.codigo} value={l.codigo}>
              {l.nome}
            </option>
          ))}
        </Select>
      </div>

      {!loja ? (
        <p className="text-sm text-grafite-soft">
          Escolha uma loja para ver o que compensa repor.
        </p>
      ) : loading ? (
        <Spinner label="Calculando reposição…" />
      ) : !data || data.disponivel === false ? (
        <SemEstoque />
      ) : (
        <>
          <div className="mb-3 text-sm text-grafite-soft">
            {data.total} peça(s) · {data.loja?.nome} · janela {data.janela_anos} ano(s)
          </div>
          <Tabela
            head={["SKU", "Descrição", "Estoque aqui", "Vendas hist.", "Prioridade", "Tem em"]}
            rows={(data.resultados || []).map((r: any) => [
              <b key="s">{r.sku}</b>,
              r.descricao || "—",
              num(r.estoque_atual_loja),
              num(r.venda_historica_loja),
              <Badge
                key="p"
                tone={
                  r.prioridade === "critico"
                    ? "red"
                    : r.prioridade === "urgente"
                    ? "amber"
                    : "default"
                }
              >
                {r.prioridade}
              </Badge>,
              <span key="o" className="text-xs text-grafite-soft">
                {(r.estoque_outras_lojas || [])
                  .map((p: any) => `${p.nome}:${p.qtd}`)
                  .join(" · ") || "—"}
              </span>,
            ])}
          />
        </>
      )}
    </Card>
  );
}

// ---- helpers de UI ----
function BtnCSV({ onClick }: { onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="inline-flex items-center gap-1.5 rounded-xl border border-bege-dark px-3 py-2 text-sm text-grafite-light transition hover:border-gold-soft hover:bg-champagne/40"
    >
      <Download size={15} /> Exportar CSV
    </button>
  );
}

function Tabela({ head, rows }: { head: string[]; rows: React.ReactNode[][] }) {
  if (!rows.length)
    return <p className="text-sm text-grafite-soft">Nenhum resultado.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-bege-dark text-xs uppercase tracking-wider text-grafite-soft">
            {head.map((h) => (
              <th key={h} className="px-2 py-2 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-bege/60 text-grafite">
              {r.map((c, j) => (
                <td key={j} className="px-2 py-2 align-top">
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
