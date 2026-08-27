// Padrões temporais de venda: "vendia bem e parou" e "começou a vender depois de X".

import { getCore } from "./loadCore.js";
import { classifyTendencia } from "./analytics.js";
import type { SkuProfile } from "./types.js";

interface SaleFilters {
  ano_corte?: number; // ano de referência do padrão
  grupo?: string;
  categoria?: string;
  classificacao?: string;
  linha?: string;
  min_qtd?: number; // volume mínimo histórico para considerar "vendia bem"
  limit?: number;
}

function passaFiltros(s: SkuProfile, f: SaleFilters): boolean {
  if (f.grupo && s.cadastro?.grupo !== f.grupo) return false;
  if (
    f.categoria &&
    (s.cadastro?.categoria || "").toUpperCase() !== f.categoria.toUpperCase()
  )
    return false;
  if (
    f.classificacao &&
    (s.cadastro?.classificacao || "").toUpperCase() !==
      f.classificacao.toUpperCase()
  )
    return false;
  if (
    f.linha &&
    !(s.cadastro?.linha || []).some(
      (l) => l.toUpperCase() === f.linha!.toUpperCase()
    )
  )
    return false;
  return true;
}

/**
 * Peças que vendiam (bem) até um ano e depois pararam.
 * Critério: último ano de venda <= ano_corte (default anoAtual-2) e volume
 * histórico >= min_qtd.
 */
export function getProductsThatSoldUntilThenStopped(filters: SaleFilters = {}) {
  const { skuList, anoAtual } = getCore();
  const corte = filters.ano_corte ?? anoAtual - 2;
  const minQtd = filters.min_qtd ?? 2;
  const limit = filters.limit ?? 50;

  const out = [];
  for (const s of skuList) {
    if (!passaFiltros(s, filters)) continue;
    const anos = s.historico?.anos_com_venda || [];
    if (!anos.length) continue;
    const ultimo = Math.max(...anos);
    const qtd = s.historico?.qtd_total_vendida || 0;
    if (ultimo <= corte && qtd >= minQtd) {
      out.push({
        sku: s.sku,
        descricao: s.cadastro?.descricao ?? null,
        descricao_grupo: s.cadastro?.descricao_grupo ?? null,
        categoria: s.cadastro?.categoria ?? null,
        ultimo_ano_venda: ultimo,
        anos_sem_venda: anoAtual - ultimo,
        qtd_total_vendida: qtd,
        receita_total: s.historico?.receita_total || 0,
      });
    }
  }
  out.sort((a, b) => b.receita_total - a.receita_total);
  return {
    fonte: "Query Engine" as const,
    criterio: {
      padrao: "vendia_ate_e_parou",
      ano_corte: corte,
      min_qtd: minQtd,
    },
    total: out.length,
    resultados: out.slice(0, limit),
  };
}

/** Peças que só começaram a vender DEPOIS de um ano. */
export function getProductsThatStartedSellingAfterYear(
  filters: SaleFilters & { ano: number }
) {
  const { skuList } = getCore();
  const ano = filters.ano;
  const limit = filters.limit ?? 50;

  const out = [];
  for (const s of skuList) {
    if (!passaFiltros(s, filters)) continue;
    const anos = s.historico?.anos_com_venda || [];
    if (!anos.length) continue;
    const primeiro = Math.min(...anos);
    if (primeiro > ano) {
      out.push({
        sku: s.sku,
        descricao: s.cadastro?.descricao ?? null,
        descricao_grupo: s.cadastro?.descricao_grupo ?? null,
        categoria: s.cadastro?.categoria ?? null,
        primeiro_ano_venda: primeiro,
        qtd_total_vendida: s.historico?.qtd_total_vendida || 0,
        receita_total: s.historico?.receita_total || 0,
      });
    }
  }
  out.sort((a, b) => b.receita_total - a.receita_total);
  return {
    fonte: "Query Engine" as const,
    criterio: { padrao: "comecou_a_vender_depois_de", ano },
    total: out.length,
    resultados: out.slice(0, limit),
  };
}

/** Lista de peças com "retomada" (voltaram a vender após um gap). */
export function getProductsWithComeback(filters: SaleFilters = {}) {
  const { skuList } = getCore();
  const limit = filters.limit ?? 50;
  const out = [];
  for (const s of skuList) {
    if (!passaFiltros(s, filters)) continue;
    const t = classifyTendencia(s);
    if (t.tipo === "retomada") {
      out.push({
        sku: s.sku,
        descricao: s.cadastro?.descricao ?? null,
        descricao_grupo: s.cadastro?.descricao_grupo ?? null,
        ultimo_ano_venda: t.ultimo_ano_venda,
        qtd_total_vendida: s.historico?.qtd_total_vendida || 0,
        receita_total: s.historico?.receita_total || 0,
      });
    }
  }
  out.sort((a, b) => b.receita_total - a.receita_total);
  return {
    fonte: "Query Engine" as const,
    criterio: { padrao: "retomada" },
    total: out.length,
    resultados: out.slice(0, limit),
  };
}
