"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
  MessageSquareText,
  LayoutDashboard,
  Gem,
  ArrowRight,
  Sparkles,
} from "lucide-react";
import { Logo } from "@/components/Logo";
import { Card, Button } from "@/components/ui";
import { api, num, brl } from "@/lib/api";

const EXEMPLOS = [
  "A peça JOI1006 vale mandar para qual loja?",
  "Esse SKU vendia bem em 2020 e depois parou?",
  "Compare anéis entre Loja Centro e Loja Norte de 2021 a 2026.",
  "Qual grupo teve maior queda depois de 2024?",
];

export default function Landing() {
  const [h, setH] = useState<any>(null);
  const [d, setD] = useState<any>(null);
  useEffect(() => {
    api.health().then(setH).catch(() => {});
    api.dashboard().then(setD).catch(() => {});
  }, []);

  return (
    <div className="mx-auto max-w-5xl">
      <div className="flex flex-col items-center text-center py-10">
        <div className="text-gold">
          <Logo size={64} withWordmark={false} />
        </div>
        <h1 className="mt-6 font-serif text-4xl text-grafite">
          Lume Analyst
        </h1>
        <p className="mt-3 max-w-xl text-grafite-soft">
          Assistente analítico de demonstração para{" "}
          <strong className="text-grafite">estoque, vendas, peças, lojas e giro</strong>.
          Converse em linguagem natural — as respostas vêm direto do Lume Core.
        </p>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Link href="/chat">
            <Button>
              <MessageSquareText size={18} /> Abrir o Chat
            </Button>
          </Link>
          <Link href="/dashboard">
            <Button variant="outline">
              <LayoutDashboard size={18} /> Ver Dashboard
            </Button>
          </Link>
        </div>

        {h && (
          <p className="mt-4 text-xs text-grafite-soft">
            {h.status === "ok" ? "🟢" : "🔴"} Conectado ao Core ·{" "}
            {num(h.skus)} SKUs · {h.lojas} lojas · {h.anos?.[0]}–
            {h.anos?.[h.anos.length - 1]}
          </p>
        )}
      </div>

      {d && (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          <Mini label="SKUs" value={num(d.totais.skus)} />
          <Mini
            label="Receita histórica"
            value={brl(d.totais.receita_total_historica)}
          />
          <Mini label="Lojas" value={d.totais.n_lojas} />
          <Mini label="Peças paradas" value={num(d.tendencias.pecas_paradas)} />
        </div>
      )}

      <Card className="mt-8 p-6">
        <div className="mb-3 flex items-center gap-2 text-gold">
          <Sparkles size={18} />
          <h2 className="font-serif text-lg text-grafite">
            Experimente perguntar
          </h2>
        </div>
        <div className="grid gap-2 md:grid-cols-2">
          {EXEMPLOS.map((ex) => (
            <Link
              key={ex}
              href={`/chat?q=${encodeURIComponent(ex)}`}
              className="group flex items-center justify-between rounded-xl border border-bege-dark bg-bege/40 px-4 py-3 text-sm text-grafite-light transition hover:border-gold-soft hover:bg-champagne/40"
            >
              <span>{ex}</span>
              <ArrowRight
                size={16}
                className="text-gold opacity-0 transition group-hover:opacity-100"
              />
            </Link>
          ))}
        </div>
      </Card>

      <div className="mt-6 grid gap-4 md:grid-cols-3">
        <Feature
          icon={<Gem size={20} />}
          title="Ficha da peça"
          desc="Cadastro, histórico, lojas, giro e tendência de cada SKU."
        />
        <Feature
          icon={<LayoutDashboard size={20} />}
          title="Comparativos"
          desc="SKU, grupo e linha entre lojas e entre anos."
        />
        <Feature
          icon={<MessageSquareText size={20} />}
          title="Honestidade"
          desc="Nunca inventa: avisa quando o dado está ausente e cita a fonte."
        />
      </div>
    </div>
  );
}

function Mini({ label, value }: { label: string; value: any }) {
  return (
    <Card className="p-4 text-center">
      <div className="text-xs uppercase tracking-wider text-grafite-soft">
        {label}
      </div>
      <div className="mt-1 text-lg font-semibold text-grafite">{value}</div>
    </Card>
  );
}

function Feature({
  icon,
  title,
  desc,
}: {
  icon: React.ReactNode;
  title: string;
  desc: string;
}) {
  return (
    <Card className="p-5">
      <div className="mb-2 inline-flex rounded-xl bg-bege p-2.5 text-gold">
        {icon}
      </div>
      <h3 className="font-medium text-grafite">{title}</h3>
      <p className="mt-1 text-sm text-grafite-soft">{desc}</p>
    </Card>
  );
}
