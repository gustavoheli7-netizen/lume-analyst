"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Store, Gem } from "lucide-react";
import { Card, SectionTitle, Spinner, Badge, Select } from "@/components/ui";
import { api, num, brl } from "@/lib/api";

export default function Lojas() {
  const [stores, setStores] = useState<any[]>([]);
  const [dash, setDash] = useState<any>(null);
  const [sel, setSel] = useState<string>("");
  const [top, setTop] = useState<any>(null);
  const [loadingTop, setLoadingTop] = useState(false);

  useEffect(() => {
    api.stores().then((r) => {
      setStores(r.lojas);
      if (r.lojas[0]) setSel(r.lojas[0].codigo);
    });
    api.dashboard().then(setDash).catch(() => {});
  }, []);

  useEffect(() => {
    if (!sel) return;
    setLoadingTop(true);
    api
      .storeTop(sel, "?limit=15")
      .then(setTop)
      .finally(() => setLoadingTop(false));
  }, [sel]);

  const lojaStat = (codigo: string) =>
    dash?.top_lojas?.find((l: any) => l.codigo === codigo);

  return (
    <div className="mx-auto max-w-5xl">
      <SectionTitle
        title="Lojas"
        subtitle="Desempenho por loja e top produtos."
      />

      <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
        {stores.map((l) => {
          const s = lojaStat(l.codigo);
          return (
            <Card key={l.codigo} className="p-5">
              <div className="flex items-center gap-2 text-gold">
                <Store size={18} />
                <h3 className="font-serif text-lg text-grafite">{l.nome}</h3>
              </div>
              <p className="text-xs text-grafite-soft">loja {l.codigo}</p>
              {s && (
                <div className="mt-3 space-y-1 text-sm">
                  <Row label="Receita estimada" value={brl(s.receita_estimada)} />
                  <Row label="Qtd vendida" value={`${num(s.qtd)} un.`} />
                  <Row label="SKUs" value={num(s.skus)} />
                </div>
              )}
            </Card>
          );
        })}
      </div>

      <Card className="mt-6 p-6">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-serif text-lg text-grafite">Top produtos</h2>
          <div className="w-48">
            <Select value={sel} onChange={(e) => setSel(e.target.value)}>
              {stores.map((l) => (
                <option key={l.codigo} value={l.codigo}>
                  {l.nome} ({l.codigo})
                </option>
              ))}
            </Select>
          </div>
        </div>

        {loadingTop || !top ? (
          <Spinner />
        ) : (
          <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="bg-bege text-left text-xs uppercase tracking-wider text-grafite-soft">
              <tr>
                <th className="px-4 py-2.5">SKU</th>
                <th className="px-4 py-2.5">Descrição</th>
                <th className="px-4 py-2.5">Grupo</th>
                <th className="px-4 py-2.5 text-right">Qtd na loja</th>
                <th className="px-4 py-2.5">Anos</th>
              </tr>
            </thead>
            <tbody>
              {top.resultados.map((p: any) => (
                <tr
                  key={p.sku}
                  className="border-t border-bege-dark hover:bg-champagne/30"
                >
                  <td className="px-4 py-2.5">
                    <Link
                      href={`/sku/${p.sku}`}
                      className="inline-flex items-center gap-1 font-medium text-gold"
                    >
                      <Gem size={13} /> {p.sku}
                    </Link>
                  </td>
                  <td className="px-4 py-2.5 text-grafite">
                    {p.descricao || "—"}
                  </td>
                  <td className="px-4 py-2.5 text-grafite-light">
                    {p.descricao_grupo || "—"}
                  </td>
                  <td className="px-4 py-2.5 text-right font-medium">
                    {num(p.qtd_na_loja)}
                  </td>
                  <td className="px-4 py-2.5">
                    <span className="text-xs text-grafite-soft">
                      {p.anos_na_loja.join(", ")}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        )}
      </Card>
    </div>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between">
      <span className="text-grafite-soft">{label}</span>
      <span className="font-medium text-grafite">{value}</span>
    </div>
  );
}
