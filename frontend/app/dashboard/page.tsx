"use client";
import { useEffect, useState } from "react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  BarChart,
  Bar,
  Cell,
} from "recharts";
import {
  Gem,
  DollarSign,
  Store,
  Boxes,
  TrendingDown,
  TrendingUp,
  PauseCircle,
  Layers,
} from "lucide-react";
import { Card, Stat, SectionTitle, Spinner } from "@/components/ui";
import { api, brl, num } from "@/lib/api";

const GOLD = "#B8924A";
const GOLDS = ["#B8924A", "#C9A24B", "#D9C18A", "#A37B3A", "#8C6A30", "#E0CFA0"];

export default function Dashboard() {
  const [d, setD] = useState<any>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    api.dashboard().then(setD).catch((e) => setErr(e.message));
  }, []);

  if (err)
    return (
      <Card className="p-6 text-red-700">
        Não consegui carregar o dashboard: {err}. O backend está rodando em{" "}
        <code>localhost:4000</code>?
      </Card>
    );
  if (!d) return <Spinner label="Carregando dashboard…" />;

  const receitaAno = Object.entries(d.receita_por_ano).map(([ano, v]) => ({
    ano,
    receita: v as number,
  }));
  const topLojas = d.top_lojas.map((l: any) => ({
    nome: l.nome,
    receita: l.receita_estimada,
  }));
  const topGrupos = d.top_grupos.map((g: any) => ({
    nome: g.descricao_grupo,
    receita: g.receita,
  }));

  return (
    <div className="mx-auto max-w-6xl">
      <SectionTitle
        title="Dashboard"
        subtitle={`Visão geral do Lume Core · índice gerado em ${new Date(
          d.gerado_em
        ).toLocaleDateString("pt-BR")}`}
      />

      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Stat
          label="SKUs totais"
          value={num(d.totais.skus)}
          hint={`${num(d.totais.skus_com_venda)} com venda`}
          icon={<Gem size={20} />}
        />
        <Stat
          label="Receita histórica"
          value={brl(d.totais.receita_total_historica)}
          hint={`${num(d.totais.qtd_total_vendida)} un. vendidas`}
          icon={<DollarSign size={20} />}
          accent
        />
        <Stat
          label="Lojas"
          value={d.totais.n_lojas}
          hint={`${d.totais.n_grupos} grupos`}
          icon={<Store size={20} />}
        />
        <Stat
          label="Grupos de venda"
          value={d.totais.n_grupos_venda}
          hint={`${d.totais.n_classificacoes} classificações`}
          icon={<Layers size={20} />}
        />
      </div>

      <div className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-4">
        <Stat
          label="Peças paradas"
          value={num(d.tendencias.pecas_paradas)}
          icon={<PauseCircle size={20} />}
        />
        <Stat
          label="Em queda"
          value={num(d.tendencias.pecas_em_queda)}
          icon={<TrendingDown size={20} />}
        />
        <Stat
          label="Em retomada"
          value={num(d.tendencias.pecas_em_retomada)}
          icon={<TrendingUp size={20} />}
        />
        <Stat
          label="Em crescimento"
          value={num(d.tendencias.pecas_em_crescimento)}
          icon={<Boxes size={20} />}
        />
      </div>

      <Card className="mt-6 p-6">
        <h2 className="mb-4 font-serif text-lg text-grafite">
          Receita por ano
        </h2>
        <ResponsiveContainer width="100%" height={280}>
          <AreaChart data={receitaAno}>
            <defs>
              <linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor={GOLD} stopOpacity={0.45} />
                <stop offset="95%" stopColor={GOLD} stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#EFE7D6" />
            <XAxis dataKey="ano" stroke="#6B655B" fontSize={12} />
            <YAxis
              stroke="#6B655B"
              fontSize={12}
              tickFormatter={(v) => `${(v / 1_000_000).toFixed(0)}M`}
            />
            <Tooltip
              formatter={(v: any) => brl(v)}
              contentStyle={{
                borderRadius: 12,
                border: "1px solid #EFE7D6",
                fontSize: 13,
              }}
            />
            <Area
              type="monotone"
              dataKey="receita"
              stroke={GOLD}
              strokeWidth={2.5}
              fill="url(#g)"
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </Card>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card className="p-6">
          <h2 className="mb-4 font-serif text-lg text-grafite">
            Top lojas <span className="text-xs text-grafite-soft">(receita estimada)</span>
          </h2>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={topLojas} layout="vertical" margin={{ left: 20 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#EFE7D6" horizontal={false} />
              <XAxis
                type="number"
                stroke="#6B655B"
                fontSize={12}
                tickFormatter={(v) => `${(v / 1_000_000).toFixed(0)}M`}
              />
              <YAxis
                type="category"
                dataKey="nome"
                stroke="#6B655B"
                fontSize={12}
                width={80}
              />
              <Tooltip formatter={(v: any) => brl(v)} />
              <Bar dataKey="receita" radius={[0, 6, 6, 0]} isAnimationActive={false}>
                {topLojas.map((_: any, i: number) => (
                  <Cell key={i} fill={GOLDS[i % GOLDS.length]} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </Card>

        <Card className="p-6">
          <h2 className="mb-4 font-serif text-lg text-grafite">
            Top grupos <span className="text-xs text-grafite-soft">(receita)</span>
          </h2>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={topGrupos} layout="vertical" margin={{ left: 30 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#EFE7D6" horizontal={false} />
              <XAxis
                type="number"
                stroke="#6B655B"
                fontSize={12}
                tickFormatter={(v) => `${(v / 1_000_000).toFixed(0)}M`}
              />
              <YAxis
                type="category"
                dataKey="nome"
                stroke="#6B655B"
                fontSize={11}
                width={110}
              />
              <Tooltip formatter={(v: any) => brl(v)} />
              <Bar dataKey="receita" radius={[0, 6, 6, 0]} isAnimationActive={false}>
                {topGrupos.map((_: any, i: number) => (
                  <Cell key={i} fill={GOLDS[i % GOLDS.length]} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </Card>
      </div>
    </div>
  );
}
