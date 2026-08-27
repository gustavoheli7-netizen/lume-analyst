"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Cell,
} from "recharts";
import {
  ArrowLeft,
  Gem,
  MessageSquareText,
  Store,
  AlertTriangle,
  Package,
} from "lucide-react";
import { Card, Badge, Spinner, SectionTitle, Button } from "@/components/ui";
import { api, brl, num } from "@/lib/api";

const GOLD = "#B8924A";
const GOLDS = ["#B8924A", "#C9A24B", "#D9C18A", "#A37B3A", "#8C6A30", "#E0CFA0"];

function giroTone(giro: string): "green" | "amber" | "red" | "default" {
  if (giro === "alto") return "green";
  if (giro === "medio") return "amber";
  if (giro === "possivel_parada" || giro === "sem_historico") return "red";
  return "default";
}

export default function SkuPage({ params }: { params: { sku: string } }) {
  const { sku } = params;
  const [data, setData] = useState<any>(null);
  const [timeline, setTimeline] = useState<any>(null);
  const [stores, setStores] = useState<any>(null);
  const [best, setBest] = useState<any>(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    api.sku(sku).then(setData).catch((e) => setErr(e.message));
    api.skuTimeline(sku).then(setTimeline).catch(() => {});
    api.skuStores(sku).then(setStores).catch(() => {});
    api.bestStore(sku).then(setBest).catch(() => {});
  }, [sku]);

  if (err) return <Card className="p-6 text-red-700">{err}</Card>;
  if (!data) return <Spinner label="Carregando ficha…" />;
  if (!data.encontrado)
    return (
      <Card className="p-8 text-center">
        <p className="text-grafite">{data.mensagem}</p>
        <Link href="/sku" className="mt-3 inline-block text-gold underline">
          ← voltar à busca
        </Link>
      </Card>
    );

  const f = data.ficha;
  const h = data.historico;
  const st = data.status;
  const est = data.estoque_atual;

  const tlData =
    timeline?.timeline?.map((t: any) => ({
      ano: String(t.ano),
      qtd: t.qtd_vendida,
      receita: t.receita,
    })) || [];

  return (
    <div className="mx-auto max-w-5xl">
      <Link
        href="/sku"
        className="mb-4 inline-flex items-center gap-1 text-sm text-grafite-soft hover:text-gold"
      >
        <ArrowLeft size={15} /> Peças
      </Link>

      <div className="mb-5 flex items-start justify-between">
        <div>
          <div className="flex items-center gap-2 text-gold">
            <Gem size={22} />
            <h1 className="font-serif text-3xl text-grafite">{f.sku}</h1>
          </div>
          <p className="mt-1 text-grafite-light">{f.descricao || "—"}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {f.descricao_grupo && <Badge>{f.descricao_grupo}</Badge>}
            {f.categoria && <Badge tone="gold">{f.categoria}</Badge>}
            {f.classificacao && <Badge>{f.classificacao}</Badge>}
            {f.linha?.map((l: string) => (
              <Badge key={l} tone="gold">
                {l}
              </Badge>
            ))}
          </div>
        </div>
        <Link href={`/chat?q=${encodeURIComponent(`A peça ${f.sku} é melhor ir para qual loja?`)}`}>
          <Button variant="outline">
            <MessageSquareText size={16} /> Perguntar ao analista
          </Button>
        </Link>
      </div>

      {!st.in_basic && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-700">
          <AlertTriangle size={16} /> Sem cadastro completo no Basic — alguns
          atributos podem estar ausentes.
        </div>
      )}

      {/* Ficha */}
      <div className="grid gap-4 md:grid-cols-4">
        <Info label="Custo atual" value={brl(f.valor_custo_atual)} />
        <Info label="Venda atual" value={brl(f.valor_venda_atual)} accent />
        <Info label="Peso" value={f.peso ?? "—"} />
        <Info label="NCM" value={f.ncm || "—"} />
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-4">
        <Info label="Receita histórica" value={brl(h.receita_total)} accent />
        <Info label="Qtd vendida" value={`${num(h.qtd_total_vendida)} un.`} />
        <Info label="Ano de maior venda" value={h.ano_maior_venda ?? "—"} />
        <Info
          label="Giro"
          value={<Badge tone={giroTone(st.giro)}>{st.giro_label}</Badge>}
        />
      </div>

      {/* Estoque atual */}
      <Card className="mt-4 p-5">
        <div className="flex items-center gap-2 text-grafite">
          <Package size={16} className="text-gold" />
          <span className="text-xs uppercase tracking-wider text-grafite-soft">
            Estoque atual
          </span>
        </div>
        {!est?.disponivel ? (
          <p className="mt-2 text-sm text-grafite-soft">
            📦 Estoque atual não importado — análise apenas com base no histórico.{" "}
            <Link href="/importar" className="text-gold underline">
              Importar estoque
            </Link>
            .
          </p>
        ) : !est.total ? (
          <p className="mt-2 text-sm text-grafite-soft">
            Sem unidades desta peça no último estoque importado (
            {new Date(est.importado_em).toLocaleDateString("pt-BR")}).
          </p>
        ) : (
          <div className="mt-2">
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-semibold text-gold">
                {num(est.total)}
              </span>
              <span className="text-sm text-grafite-soft">
                un. · estoque de{" "}
                {new Date(est.importado_em).toLocaleDateString("pt-BR")}
              </span>
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              {est.por_loja.map((l: any) => (
                <Badge key={l.codigo} tone="gold">
                  {l.nome}: {l.qtd}
                </Badge>
              ))}
            </div>
            <p className="mt-2 text-[11px] text-grafite-soft">
              Fonte: Estoque Atual Importado
            </p>
          </div>
        )}
      </Card>

      {/* Tendência */}
      <Card className="mt-4 p-5">
        <div className="text-xs uppercase tracking-wider text-grafite-soft">
          Tendência
        </div>
        <p className="mt-1 text-grafite">{st.tendencia.descricao}</p>
      </Card>

      {/* Timeline */}
      <Card className="mt-6 p-6">
        <h2 className="mb-4 font-serif text-lg text-grafite">
          Vendas por ano
        </h2>
        {tlData.length ? (
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={tlData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#EFE7D6" />
              <XAxis dataKey="ano" stroke="#6B655B" fontSize={12} />
              <YAxis stroke="#6B655B" fontSize={12} allowDecimals={false} />
              <Tooltip
                formatter={(v: any, n: any) =>
                  n === "receita" ? brl(v) : `${v} un.`
                }
              />
              <Bar dataKey="qtd" radius={[6, 6, 0, 0]} fill={GOLD} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <p className="text-sm text-grafite-soft">Sem histórico de vendas.</p>
        )}
      </Card>

      {/* Lojas + recomendação */}
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card className="p-6">
          <h2 className="mb-4 flex items-center gap-2 font-serif text-lg text-grafite">
            <Store size={18} className="text-gold" /> Desempenho por loja
          </h2>
          {stores?.ranking?.length ? (
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={stores.ranking} layout="vertical" margin={{ left: 10 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EFE7D6" horizontal={false} />
                <XAxis type="number" stroke="#6B655B" fontSize={12} allowDecimals={false} />
                <YAxis
                  type="category"
                  dataKey="nome"
                  stroke="#6B655B"
                  fontSize={12}
                  width={80}
                />
                <Tooltip formatter={(v: any) => `${v} un.`} />
                <Bar dataKey="qtd_total" radius={[0, 6, 6, 0]} isAnimationActive={false}>
                  {stores.ranking.map((_: any, i: number) => (
                    <Cell key={i} fill={GOLDS[i % GOLDS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <p className="text-sm text-grafite-soft">Sem venda por loja.</p>
          )}
        </Card>

        <Card className="p-6">
          <h2 className="mb-3 font-serif text-lg text-grafite">
            Loja recomendada
          </h2>
          {best?.recomendacao ? (
            <>
              <div className="rounded-xl bg-champagne/50 p-4">
                <div className="text-2xl font-semibold text-gold">
                  {best.recomendacao.loja_nome}
                </div>
                <div className="mt-1 text-sm text-grafite-soft">
                  loja {best.recomendacao.loja_codigo} · confiança{" "}
                  <strong>{best.recomendacao.confianca}</strong>
                </div>
              </div>
              <ul className="mt-3 space-y-1.5 text-sm text-grafite-light">
                {best.motivos?.map((m: string, i: number) => (
                  <li key={i} className="flex gap-2">
                    <span className="text-gold">•</span> {m}
                  </li>
                ))}
              </ul>
              {best.ressalvas?.map((r: string, i: number) => (
                <p
                  key={i}
                  className="mt-3 rounded-lg border-l-2 border-gold bg-bege/50 px-3 py-2 text-xs text-grafite-soft"
                >
                  ⚠️ {r}
                </p>
              ))}
            </>
          ) : (
            <p className="text-sm text-grafite-soft">
              {best?.ressalvas?.[0] || "Dados insuficientes para recomendar."}
            </p>
          )}
        </Card>
      </div>
    </div>
  );
}

function Info({
  label,
  value,
  accent,
}: {
  label: string;
  value: React.ReactNode;
  accent?: boolean;
}) {
  return (
    <Card className="p-4">
      <div className="text-xs uppercase tracking-wider text-grafite-soft">
        {label}
      </div>
      <div
        className={`mt-1.5 text-lg font-semibold ${
          accent ? "text-gold" : "text-grafite"
        }`}
      >
        {value}
      </div>
    </Card>
  );
}
