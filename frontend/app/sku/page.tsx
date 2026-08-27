"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Search, Gem } from "lucide-react";
import { Card, SectionTitle, Spinner, Badge } from "@/components/ui";
import { api, brl, num } from "@/lib/api";

export default function SkuSearch() {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [res, setRes] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  async function doSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!q.trim()) return;
    setLoading(true);
    try {
      setRes(await api.search(q.trim()));
    } catch {
      setRes({ resultados: [] });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl">
      <SectionTitle
        title="Peças (SKU)"
        subtitle="Busque por referência ou descrição e abra a ficha completa."
      />

      <form onSubmit={doSearch} className="mb-6 flex gap-2">
        <div className="relative flex-1">
          <Search
            size={18}
            className="absolute left-4 top-3.5 text-grafite-soft"
          />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Ex.: A0006BT, BRINCO, AMETISTA…"
            className="w-full rounded-xl border border-bege-dark bg-white py-3 pl-11 pr-4 text-sm outline-none focus:border-gold focus:ring-2 focus:ring-gold/20"
          />
        </div>
        <button
          type="submit"
          className="rounded-xl bg-gradient-to-b from-gold-light to-gold px-6 text-sm font-medium text-white shadow-gold"
        >
          Buscar
        </button>
      </form>

      {loading && <Spinner />}

      {res && !loading && (
        <Card className="overflow-x-auto">
          {res.resultados.length === 0 ? (
            <div className="p-8 text-center text-grafite-soft">
              Nenhuma peça encontrada.
            </div>
          ) : (
            <table className="w-full min-w-[680px] text-sm">
              <thead className="bg-bege text-left text-xs uppercase tracking-wider text-grafite-soft">
                <tr>
                  <th className="px-4 py-3">SKU</th>
                  <th className="px-4 py-3">Descrição</th>
                  <th className="px-4 py-3">Grupo</th>
                  <th className="px-4 py-3 text-right">Qtd</th>
                  <th className="px-4 py-3 text-right">Receita</th>
                  <th className="px-4 py-3 text-right">Últ. ano</th>
                </tr>
              </thead>
              <tbody>
                {res.resultados.map((r: any) => (
                  <tr
                    key={r.sku}
                    onClick={() => router.push(`/sku/${r.sku}`)}
                    className="cursor-pointer border-t border-bege-dark transition hover:bg-champagne/30"
                  >
                    <td className="px-4 py-3 font-medium text-gold">
                      <span className="inline-flex items-center gap-1.5">
                        <Gem size={14} /> {r.sku}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-grafite">
                      {r.descricao || "—"}
                    </td>
                    <td className="px-4 py-3 text-grafite-light">
                      {r.descricao_grupo || "—"}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {num(r.qtd_total_vendida)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {brl(r.receita_total)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {r.ultimo_ano_venda ? (
                        <Badge>{r.ultimo_ano_venda}</Badge>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      )}
    </div>
  );
}
