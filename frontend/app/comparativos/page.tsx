"use client";
import { useEffect, useState } from "react";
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
import { GitCompareArrows, TrendingUp, TrendingDown } from "lucide-react";
import { Card, SectionTitle, Spinner, Select, Button, Badge } from "@/components/ui";
import { api, brl, num } from "@/lib/api";

const GOLDS = ["#B8924A", "#C9A24B", "#D9C18A", "#A37B3A", "#8C6A30", "#E0CFA0"];

export default function Comparativos() {
  const [ref, setRef] = useState<any>(null);
  const [tab, setTab] = useState<"grupo_anos" | "grupo_lojas">("grupo_anos");

  useEffect(() => {
    api.reference().then(setRef);
  }, []);

  if (!ref) return <Spinner label="Carregando filtros…" />;

  return (
    <div className="mx-auto max-w-5xl">
      <SectionTitle
        title="Comparativos"
        subtitle="Compare grupos entre anos e entre lojas."
      />

      <div className="mb-5 flex gap-2">
        <TabBtn active={tab === "grupo_anos"} onClick={() => setTab("grupo_anos")}>
          Grupos entre anos
        </TabBtn>
        <TabBtn active={tab === "grupo_lojas"} onClick={() => setTab("grupo_lojas")}>
          Grupo entre lojas
        </TabBtn>
      </div>

      {tab === "grupo_anos" ? (
        <GroupsGrowth refData={ref} />
      ) : (
        <GroupStores refData={ref} />
      )}
    </div>
  );
}

function TabBtn({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={`rounded-xl px-4 py-2 text-sm font-medium transition ${
        active
          ? "bg-champagne text-gold shadow-sm"
          : "text-grafite-light hover:bg-bege"
      }`}
    >
      {children}
    </button>
  );
}

function GroupsGrowth({ refData }: { refData: any }) {
  const anos: number[] = refData.anos;
  const [de, setDe] = useState(2023);
  const [ate, setAte] = useState(2024);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  async function run() {
    setLoading(true);
    try {
      setData(await api.groupsGrowth(de, ate));
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const grupos = data?.grupos?.filter((g: any) => g.var_receita_pct != null) || [];
  const top = grupos.slice(0, 8);
  const bottom = grupos.slice(-8).reverse();

  return (
    <>
      <Card className="mb-6 flex flex-wrap items-end gap-3 p-5">
        <Field label="De">
          <Select value={de} onChange={(e) => setDe(Number(e.target.value))}>
            {anos.map((a) => (
              <option key={a}>{a}</option>
            ))}
          </Select>
        </Field>
        <Field label="Até">
          <Select value={ate} onChange={(e) => setAte(Number(e.target.value))}>
            {anos.map((a) => (
              <option key={a}>{a}</option>
            ))}
          </Select>
        </Field>
        <Button onClick={run}>
          <GitCompareArrows size={16} /> Comparar
        </Button>
      </Card>

      {loading || !data ? (
        <Spinner />
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <GrowthTable
            title="Maiores crescimentos"
            icon={<TrendingUp size={18} className="text-emerald-600" />}
            rows={top}
            de={de}
            ate={ate}
            tone="green"
          />
          <GrowthTable
            title="Maiores quedas"
            icon={<TrendingDown size={18} className="text-red-600" />}
            rows={bottom}
            de={de}
            ate={ate}
            tone="red"
          />
        </div>
      )}
    </>
  );
}

function GrowthTable({
  title,
  icon,
  rows,
  de,
  ate,
  tone,
}: {
  title: string;
  icon: React.ReactNode;
  rows: any[];
  de: number;
  ate: number;
  tone: "green" | "red";
}) {
  return (
    <Card className="p-6">
      <h3 className="mb-4 flex items-center gap-2 font-serif text-lg text-grafite">
        {icon} {title}
      </h3>
      <div className="overflow-x-auto">
      <table className="w-full min-w-[420px] text-sm">
        <thead className="text-left text-xs uppercase tracking-wider text-grafite-soft">
          <tr>
            <th className="py-2">Grupo</th>
            <th className="py-2 text-right">{de}</th>
            <th className="py-2 text-right">{ate}</th>
            <th className="py-2 text-right">Var</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((g: any) => (
            <tr key={g.grupo} className="border-t border-bege-dark">
              <td className="py-2 text-grafite">{g.descricao_grupo}</td>
              <td className="py-2 text-right text-grafite-light">
                {brl(g.receita_de)}
              </td>
              <td className="py-2 text-right text-grafite-light">
                {brl(g.receita_ate)}
              </td>
              <td className="py-2 text-right">
                <Badge tone={g.var_receita_pct >= 0 ? "green" : "red"}>
                  {g.var_receita_pct > 0 ? "+" : ""}
                  {g.var_receita_pct}%
                </Badge>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </Card>
  );
}

function GroupStores({ refData }: { refData: any }) {
  const grupos = refData.grupos;
  const [grupo, setGrupo] = useState(grupos[1]?.descricao_grupo || "ANEL");
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  async function run() {
    setLoading(true);
    try {
      setData(await api.compare({ tipo: "grupo_lojas", grupo }));
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const chart =
    data?.comparativo?.map((c: any) => ({ nome: c.nome, qtd: c.qtd_total })) ||
    [];

  return (
    <>
      <Card className="mb-6 flex flex-wrap items-end gap-3 p-5">
        <Field label="Grupo">
          <Select
            value={grupo}
            onChange={(e) => setGrupo(e.target.value)}
            className="min-w-[200px]"
          >
            {grupos.map((g: any) => (
              <option key={g.codigo} value={g.descricao_grupo}>
                {g.descricao_grupo}
              </option>
            ))}
          </Select>
        </Field>
        <Button onClick={run}>
          <GitCompareArrows size={16} /> Comparar
        </Button>
      </Card>

      {loading || !data ? (
        <Spinner />
      ) : !data.encontrado ? (
        <Card className="p-6 text-grafite-soft">{data.mensagem}</Card>
      ) : (
        <Card className="p-6">
          <h3 className="mb-4 font-serif text-lg text-grafite">
            {data.filtro} entre lojas{" "}
            <span className="text-xs text-grafite-soft">
              ({num(data.n_skus_grupo)} SKUs)
            </span>
          </h3>
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={chart}>
              <CartesianGrid strokeDasharray="3 3" stroke="#EFE7D6" />
              <XAxis dataKey="nome" stroke="#6B655B" fontSize={12} />
              <YAxis stroke="#6B655B" fontSize={12} />
              <Tooltip formatter={(v: any) => `${num(v)} un.`} />
              <Bar dataKey="qtd" radius={[6, 6, 0, 0]} isAnimationActive={false}>
                {chart.map((_: any, i: number) => (
                  <Cell key={i} fill={GOLDS[i % GOLDS.length]} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
          {data.melhor_loja && (
            <p className="mt-3 text-sm text-grafite-soft">
              🏆 Maior volume:{" "}
              <strong className="text-grafite">
                {data.melhor_loja.nome}
              </strong>{" "}
              ({num(data.melhor_loja.qtd_total)} un.)
            </p>
          )}
        </Card>
      )}
    </>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label className="mb-1 block text-xs uppercase tracking-wider text-grafite-soft">
        {label}
      </label>
      {children}
    </div>
  );
}
