// Desempenho por loja, ranking e melhor loja para uma peça.

import { getCore, getSku, lojaNomeOf, normSku } from "./loadCore.js";
import type { SkuProfile } from "./types.js";

export interface StorePerf {
  codigo: string;
  nome: string;
  qtd_total: number;
  anos: number[];
  ultimo_ano: number | null;
  primeiro_ano: number | null;
  n_anos_ativos: number;
}

function storePerfList(s: SkuProfile): StorePerf[] {
  const out: StorePerf[] = [];
  for (const [codigo, v] of Object.entries(s.por_loja || {})) {
    const anos = (v.anos || []).slice().sort((a, b) => a - b);
    out.push({
      codigo,
      nome: lojaNomeOf(codigo),
      qtd_total: v.qtd_total || 0,
      anos,
      ultimo_ano: anos.length ? anos[anos.length - 1] : null,
      primeiro_ano: anos.length ? anos[0] : null,
      n_anos_ativos: anos.length,
    });
  }
  return out;
}

export function getSkuStorePerformance(sku: string) {
  const s = getSku(sku);
  const skuNorm = normSku(sku);
  if (!s) {
    return {
      encontrado: false,
      sku: skuNorm,
      fonte: "Query Engine" as const,
      mensagem: `SKU ${skuNorm} não encontrado.`,
    };
  }
  const lojas = storePerfList(s).sort((a, b) => b.qtd_total - a.qtd_total);
  return {
    encontrado: true,
    sku: s.sku,
    fonte: "Query Engine" as const,
    lojas,
  };
}

export function getStoreRankingForSku(sku: string) {
  const r = getSkuStorePerformance(sku);
  if (!r.encontrado || !r.lojas) return r;
  return {
    ...r,
    ranking: r.lojas.map((l, i) => ({ posicao: i + 1, ...l })),
  };
}

export interface BestStoreResult {
  encontrado: boolean;
  sku: string;
  fonte: "Query Engine";
  mensagem?: string;
  recomendacao?: {
    loja_codigo: string;
    loja_nome: string;
    score: number;
    confianca: "alta" | "media" | "baixa";
  } | null;
  motivos?: string[];
  ressalvas?: string[];
  ranking?: (StorePerf & { score: number })[];
}

const ANO_ATUAL_FALLBACK = 2026;

/**
 * Melhor loja para a peça, com base em histórico.
 * Score = recência (último ano) + volume (qtd) + consistência (nº de anos ativos).
 * Sem estoque atual na fonte, a recomendação é puramente histórica.
 */
export function getBestStoreForSku(sku: string): BestStoreResult {
  const s = getSku(sku);
  const skuNorm = normSku(sku);
  if (!s) {
    return {
      encontrado: false,
      sku: skuNorm,
      fonte: "Query Engine",
      mensagem: `SKU ${skuNorm} não encontrado.`,
    };
  }
  const { anoAtual } = getCore();
  const anoRef = anoAtual || ANO_ATUAL_FALLBACK;
  const lojas = storePerfList(s);

  if (!lojas.length) {
    return {
      encontrado: true,
      sku: s.sku,
      fonte: "Query Engine",
      recomendacao: null,
      motivos: [],
      ressalvas: [
        "Não há histórico de venda por loja para esta peça. Dados insuficientes para recomendar.",
      ],
      ranking: [],
    };
  }

  const maxQtd = Math.max(...lojas.map((l) => l.qtd_total), 1);
  const maxAnos = Math.max(...lojas.map((l) => l.n_anos_ativos), 1);

  const scored = lojas
    .map((l) => {
      const recencia = l.ultimo_ano
        ? Math.max(0, 1 - (anoRef - l.ultimo_ano) / 6)
        : 0;
      const volume = l.qtd_total / maxQtd;
      const consistencia = l.n_anos_ativos / maxAnos;
      const score = 0.45 * recencia + 0.35 * volume + 0.2 * consistencia;
      return { ...l, score: Math.round(score * 1000) / 1000 };
    })
    .sort((a, b) => b.score - a.score);

  const top = scored[0];
  const segundo = scored[1];
  const totalQtd = lojas.reduce((acc, l) => acc + l.qtd_total, 0);

  // confiança: depende de volume e recência
  let confianca: "alta" | "media" | "baixa" = "baixa";
  if (top.qtd_total >= 4 && top.ultimo_ano && anoRef - top.ultimo_ano <= 1)
    confianca = "alta";
  else if (top.qtd_total >= 2 && top.ultimo_ano && anoRef - top.ultimo_ano <= 2)
    confianca = "media";

  const motivos: string[] = [];
  motivos.push(
    `Maior volume histórico: ${top.qtd_total} un. (${Math.round(
      (top.qtd_total / Math.max(totalQtd, 1)) * 100
    )}% do total da peça).`
  );
  if (top.ultimo_ano)
    motivos.push(
      `Venda mais recente: último registro em ${top.ultimo_ano}${
        anoRef - top.ultimo_ano <= 1 ? " (recente)" : ""
      }.`
    );
  motivos.push(
    `Consistência: vendeu em ${top.n_anos_ativos} ano(s) diferente(s).`
  );
  if (segundo)
    motivos.push(
      `Comparada à 2ª colocada (${segundo.nome}: ${segundo.qtd_total} un., último ${
        segundo.ultimo_ano ?? "—"
      }).`
    );

  const ressalvas: string[] = [
    "Recomendação baseada apenas em histórico de vendas (não há posição de estoque atual na fonte). Histórico não garante venda futura.",
  ];
  if (confianca === "baixa")
    ressalvas.push(
      "Volume histórico baixo — confiança limitada. Considere análise manual."
    );

  return {
    encontrado: true,
    sku: s.sku,
    fonte: "Query Engine",
    recomendacao: {
      loja_codigo: top.codigo,
      loja_nome: top.nome,
      score: top.score,
      confianca,
    },
    motivos,
    ressalvas,
    ranking: scored,
  };
}

/** Top produtos vendidos numa loja (por quantidade na loja). */
export function getTopProductsByStore(
  storeId: string,
  filters?: { grupo?: string; categoria?: string; ano?: number; limit?: number }
) {
  const { porLoja, skus } = getCore();
  const loja = String(storeId).trim();
  const limit = filters?.limit ?? 20;
  const skuIds = porLoja.get(loja) || [];

  const rows = skuIds
    .map((id) => skus[id])
    .filter(Boolean)
    .filter((s) => {
      if (filters?.grupo && s.cadastro?.grupo !== filters.grupo) return false;
      if (
        filters?.categoria &&
        (s.cadastro?.categoria || "").toUpperCase() !==
          filters.categoria.toUpperCase()
      )
        return false;
      if (filters?.ano && !(s.por_loja?.[loja]?.anos || []).includes(filters.ano))
        return false;
      return true;
    })
    .map((s) => ({
      sku: s.sku,
      descricao: s.cadastro?.descricao ?? null,
      descricao_grupo: s.cadastro?.descricao_grupo ?? null,
      qtd_na_loja: s.por_loja?.[loja]?.qtd_total || 0,
      anos_na_loja: s.por_loja?.[loja]?.anos || [],
      receita_total_peca: s.historico?.receita_total || 0,
    }))
    .sort((a, b) => b.qtd_na_loja - a.qtd_na_loja)
    .slice(0, limit);

  return {
    fonte: "Query Engine" as const,
    loja: { codigo: loja, nome: lojaNomeOf(loja) },
    total_skus_na_loja: skuIds.length,
    resultados: rows,
  };
}
