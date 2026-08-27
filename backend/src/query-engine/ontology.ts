// Acesso a dados de referência (entidades) e resumo para o dashboard.

import { getCore } from "./loadCore.js";
import { dashboardTrendCounts } from "./analytics.js";
import { queryCache, DEFAULT_TTL_MS } from "./cache.js";

export function getReference() {
  return queryCache.getOrSet("reference", DEFAULT_TTL_MS, () => {
    const { reference } = getCore();
    return { fonte: "Ontology" as const, ...reference };
  });
}

export function getStores() {
  return queryCache.getOrSet("stores", DEFAULT_TTL_MS, () => {
    const { reference } = getCore();
    return { fonte: "Ontology" as const, lojas: reference.lojas };
  });
}

export function getGroups() {
  return queryCache.getOrSet("groups", DEFAULT_TTL_MS, () => {
    const { reference } = getCore();
    return { fonte: "Ontology" as const, grupos: reference.grupos };
  });
}

export function getStoreById(storeId: string) {
  const { reference, porLoja } = getCore();
  const codigo = String(storeId).trim();
  const loja = reference.lojas.find((l) => l.codigo === codigo);
  if (!loja)
    return {
      fonte: "Ontology" as const,
      encontrado: false,
      mensagem: `Loja ${codigo} não encontrada.`,
    };
  return {
    fonte: "Ontology" as const,
    encontrado: true,
    ...loja,
    n_skus_vendidos: (porLoja.get(codigo) || []).length,
  };
}

/** Resumo agregado para o dashboard (cards + gráficos). */
export function getDashboardSummary() {
  return queryCache.getOrSet("dashboard", DEFAULT_TTL_MS, () => {
    const { aggregates } = getCore();
    const trends = dashboardTrendCounts();
    return {
      fonte: "Query Engine" as const,
      gerado_em: aggregates.gerado_em,
      totais: aggregates.totais,
      tendencias: {
        pecas_em_queda: trends.queda,
        pecas_em_retomada: trends.retomada,
        pecas_paradas: trends.paradas,
        pecas_em_crescimento: trends.crescimento,
      },
      receita_por_ano: aggregates.receita_por_ano,
      top_lojas: aggregates.top_lojas,
      top_grupos: aggregates.top_grupos
        .filter((g) => g.grupo !== "dados_ausentes")
        .slice(0, 8),
    };
  });
}
