"use client";
import { useEffect, useRef, useState } from "react";
import {
  Upload,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  Package,
  History,
} from "lucide-react";
import {
  Card,
  Button,
  Select,
  Badge,
  Spinner,
  SectionTitle,
} from "@/components/ui";
import { api, num } from "@/lib/api";

type Step = "idle" | "preview" | "committed";

const CAMPOS = [
  { key: "sku", label: "SKU / Referência", req: true },
  { key: "quantidade", label: "Quantidade / Saldo", req: true },
  { key: "loja", label: "Loja", req: false },
] as const;

export default function ImportarPage() {
  const [file, setFile] = useState<File | null>(null);
  const [step, setStep] = useState<Step>("idle");
  const [preview, setPreview] = useState<any>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [result, setResult] = useState<any>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  function refresh() {
    api.importHistory().then(setHistory).catch(() => {});
    api.stockSummary().then(setSummary).catch(() => {});
  }
  useEffect(refresh, []);

  async function onPick(f: File | null) {
    if (!f) return;
    setFile(f);
    setErr("");
    setResult(null);
    setStep("idle");
    setBusy(true);
    try {
      const p = await api.importPreview(f);
      setPreview(p);
      setMapping({ ...p.mapeamento_sugerido });
      setStep("preview");
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function commit() {
    if (!file) return;
    setBusy(true);
    setErr("");
    try {
      const r = await api.importCommit(file, mapping);
      setResult(r);
      setStep("committed");
      refresh();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    setFile(null);
    setPreview(null);
    setResult(null);
    setStep("idle");
    if (inputRef.current) inputRef.current.value = "";
  }

  return (
    <div className="mx-auto max-w-4xl">
      <SectionTitle
        title="Importar estoque atual"
        subtitle="Suba o XLSX/CSV exportado do seu ERP/PDV. Somente leitura — o Core nunca é alterado e cada importação fica versionada."
      />

      {/* Estoque atual (status) */}
      <Card className="mb-6 p-5">
        <div className="flex items-center gap-2 text-grafite">
          <Package size={18} className="text-gold" />
          <h2 className="font-serif text-lg">Estoque atual importado</h2>
        </div>
        {summary?.disponivel ? (
          <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
            <Metric label="Unidades" value={`${num(summary.qtd_total)} un.`} />
            <Metric label="SKUs" value={num(summary.skus_distintos)} />
            <Metric
              label="Importado em"
              value={new Date(summary.importado_em).toLocaleString("pt-BR")}
            />
            <Metric label="Arquivo" value={summary.arquivo_origem} />
            {summary.skus_nao_encontrados > 0 && (
              <Badge tone="amber">
                {summary.skus_nao_encontrados} SKU(s) fora do Core
              </Badge>
            )}
          </div>
        ) : (
          <p className="mt-2 text-sm text-grafite-soft">
            Nenhum estoque importado ainda. Análises usam só o histórico de vendas.
          </p>
        )}
      </Card>

      {/* Upload */}
      <Card className="p-6">
        <label
          className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-bege-dark bg-bege/40 px-6 py-10 text-center transition hover:border-gold hover:bg-champagne/30"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            onPick(e.dataTransfer.files?.[0] || null);
          }}
        >
          <Upload className="text-gold" size={28} />
          <span className="text-sm font-medium text-grafite">
            {file ? file.name : "Clique ou arraste um arquivo .xlsx, .xls ou .csv"}
          </span>
          <span className="text-xs text-grafite-soft">Máx. 15 MB</span>
          <input
            ref={inputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            className="hidden"
            onChange={(e) => onPick(e.target.files?.[0] || null)}
          />
        </label>

        {busy && (
          <div className="mt-4">
            <Spinner label="Processando arquivo…" />
          </div>
        )}
        {err && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
            <AlertTriangle size={16} /> {err}
          </div>
        )}
      </Card>

      {/* Prévia + mapeamento */}
      {step === "preview" && preview && (
        <Card className="mt-6 p-6">
          <div className="mb-4 flex items-center gap-2">
            <FileSpreadsheet size={18} className="text-gold" />
            <h2 className="font-serif text-lg text-grafite">
              Prévia — {num(preview.total_linhas)} linhas
            </h2>
          </div>

          {preview.avisos?.map((a: string, i: number) => (
            <div
              key={i}
              className="mb-2 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700"
            >
              <AlertTriangle size={14} /> {a}
            </div>
          ))}

          {/* Mapeamento de colunas */}
          <div className="mt-3 grid gap-4 sm:grid-cols-3">
            {CAMPOS.map((c) => (
              <div key={c.key}>
                <label className="mb-1 block text-xs font-medium uppercase tracking-wider text-grafite-soft">
                  {c.label} {c.req && <span className="text-gold">*</span>}
                </label>
                <Select
                  value={mapping[c.key] || ""}
                  onChange={(e) =>
                    setMapping((m) => ({ ...m, [c.key]: e.target.value }))
                  }
                >
                  <option value="">— não mapear —</option>
                  {preview.colunas.map((col: string) => (
                    <option key={col} value={col}>
                      {col}
                    </option>
                  ))}
                </Select>
              </div>
            ))}
          </div>

          {/* Amostra */}
          <div className="mt-5 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-bege-dark text-grafite-soft">
                  {preview.colunas.map((col: string) => (
                    <th key={col} className="px-2 py-1.5 font-medium">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {preview.amostra.map((row: any, i: number) => (
                  <tr key={i} className="border-b border-bege/60 text-grafite">
                    {preview.colunas.map((col: string) => (
                      <td key={col} className="px-2 py-1.5">
                        {row[col] == null ? "—" : String(row[col])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-5 flex gap-3">
            <Button
              onClick={commit}
              disabled={busy || !mapping.sku || !mapping.quantidade}
            >
              <CheckCircle2 size={16} /> Confirmar e importar estoque
            </Button>
            <Button variant="ghost" onClick={reset}>
              Cancelar
            </Button>
          </div>
        </Card>
      )}

      {/* Resultado */}
      {step === "committed" && result && (
        <Card className="mt-6 p-6">
          <div className="mb-3 flex items-center gap-2 text-emerald-700">
            <CheckCircle2 size={20} /> Importação concluída
          </div>
          <div className="grid gap-3 sm:grid-cols-4">
            <Metric label="SKUs importados" value={num(result.skus_distintos)} />
            <Metric label="Unidades" value={`${num(result.qtd_total)} un.`} />
            <Metric label="Linhas lidas" value={num(result.total_linhas)} />
            <Metric label="Lojas" value={result.lojas.join(", ") || "—"} />
          </div>
          {result.skus_nao_encontrados > 0 && (
            <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
              <div className="flex items-center gap-2 font-medium">
                <AlertTriangle size={16} /> {result.skus_nao_encontrados} SKU(s)
                não existem no Core e foram ignorados
              </div>
              <p className="mt-1 break-words text-xs text-amber-700">
                {result.amostra_nao_encontrados.join(", ")}
                {result.skus_nao_encontrados >
                  result.amostra_nao_encontrados.length && " …"}
              </p>
            </div>
          )}
          {result.avisos?.map((a: string, i: number) => (
            <p key={i} className="mt-2 text-xs text-grafite-soft">
              • {a}
            </p>
          ))}
          <div className="mt-5">
            <Button variant="outline" onClick={reset}>
              Importar outro arquivo
            </Button>
          </div>
        </Card>
      )}

      {/* Histórico */}
      <Card className="mt-6 p-6">
        <div className="mb-4 flex items-center gap-2">
          <History size={18} className="text-gold" />
          <h2 className="font-serif text-lg text-grafite">Últimas importações</h2>
        </div>
        {history.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-bege-dark text-xs uppercase tracking-wider text-grafite-soft">
                  <th className="px-2 py-2">Arquivo</th>
                  <th className="px-2 py-2">Data</th>
                  <th className="px-2 py-2">SKUs</th>
                  <th className="px-2 py-2">Un.</th>
                  <th className="px-2 py-2">Fora do Core</th>
                  <th className="px-2 py-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {history.map((h, i) => (
                  <tr key={i} className="border-b border-bege/60 text-grafite">
                    <td className="px-2 py-2">{h.arquivo}</td>
                    <td className="px-2 py-2 text-grafite-soft">
                      {new Date(h.importado_em).toLocaleString("pt-BR")}
                    </td>
                    <td className="px-2 py-2">{num(h.skus_distintos)}</td>
                    <td className="px-2 py-2">{num(h.qtd_total)}</td>
                    <td className="px-2 py-2">
                      {h.skus_nao_encontrados > 0 ? (
                        <Badge tone="amber">{h.skus_nao_encontrados}</Badge>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-2 py-2">
                      <Badge tone={h.status === "ok" ? "green" : "red"}>
                        {h.status}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-grafite-soft">Nenhuma importação ainda.</p>
        )}
      </Card>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <div className="text-xs uppercase tracking-wider text-grafite-soft">
        {label}
      </div>
      <div className="mt-0.5 font-semibold text-grafite">{value}</div>
    </div>
  );
}
