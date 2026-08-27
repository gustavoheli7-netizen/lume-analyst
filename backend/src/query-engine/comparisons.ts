// Comparações: um SKU entre lojas; um grupo entre lojas.

import { getCore, getSku, lojaNomeOf, normSku } from "./loadCore.js";

/**
 * Compara um SKU entre lojas.
 * A fonte tem qtd_total por loja e os anos em que cada loja vendeu (não há
 * quantidade por loja-por-ano). Por isso, quando "years" é informado, filtramos
 * lojas que venderam em algum desses anos e reportamos isso de forma transparente.
 */
export function compareSkuAcrossStores(
  sku: string,
  stores?: string[],
  years?: number[]
) {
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

  let codigos = Object.keys(s.por_loja || {});
  if (stores && stores.length) {
    const wanted = new Set(stores.map(String));
    codigos = codigos.filter((c) => wanted.has(c));
  }

  const yset = years && years.length ? new Set(years) : null;
  const linhas = codigos
    .map((codigo) => {
      const v = s.por_loja[codigo];
      const anos = (v.anos || []).slice().sort((a, b) => a - b);
      const anosNoPeriodo = yset
        ? anos.filter((a) => yset.has(a))
        : anos;
      return {
        codigo,
        nome: lojaNomeOf(codigo),
        qtd_total: v.qtd_total || 0,
        anos,
        anos_no_periodo: anosNoPeriodo,
        vendeu_no_periodo: yset ? anosNoPeriodo.length > 0 : true,
        ultimo_ano: anos.length ? anos[anos.length - 1] : null,
      };
    })
    .filter((l) => (yset ? l.vendeu_no_periodo : true))
    .sort((a, b) => b.qtd_total - a.qtd_total);

  const ressalvas: string[] = [];
  if (yset)
    ressalvas.push(
      "A fonte registra a quantidade total por loja e os anos em que cada loja vendeu, mas não a quantidade por loja em cada ano. O filtro de período seleciona lojas que venderam nesses anos."
    );

  return {
    encontrado: true,
    sku: s.sku,
    descricao: s.cadastro?.descricao ?? null,
    fonte: "Query Engine" as const,
    periodo: years && years.length ? { anos: years } : null,
    comparativo: linhas,
    melhor_loja: linhas[0]
      ? { codigo: linhas[0].codigo, nome: linhas[0].nome, qtd: linhas[0].qtd_total }
      : null,
    ressalvas,
  };
}

/**
 * Compara um grupo (ou categoria/linha) entre lojas, por quantidade.
 * Agrega qtd_total por loja somando os SKUs do grupo.
 */
export function compareGroupAcrossStores(opts: {
  grupo?: string;
  categoria?: string;
  linha?: string;
  stores?: string[];
}) {
  const { porGrupo, porDescricaoGrupo, porCategoria, porLinha, skus } =
    getCore();

  let skuIds: string[] = [];
  let label = "";
  if (opts.grupo) {
    const g = String(opts.grupo).trim();
    skuIds = porGrupo.get(g) || porDescricaoGrupo.get(g.toUpperCase()) || [];
    label = `grupo ${g}`;
  } else if (opts.categoria) {
    skuIds = porCategoria.get(opts.categoria.toUpperCase()) || [];
    label = `categoria ${opts.categoria}`;
  } else if (opts.linha) {
    skuIds = porLinha.get(opts.linha.toUpperCase()) || [];
    label = `linha ${opts.linha}`;
  }

  if (!skuIds.length) {
    return {
      fonte: "Query Engine" as const,
      encontrado: false,
      mensagem: `Nenhum SKU encontrado para ${label || "o filtro informado"}.`,
    };
  }

  const wanted =
    opts.stores && opts.stores.length
      ? new Set(opts.stores.map(String))
      : null;

  const porLojaAgg: Record<string, { qtd: number; skus: Set<string> }> = {};
  for (const id of skuIds) {
    const s = skus[id];
    if (!s) continue;
    for (const [codigo, v] of Object.entries(s.por_loja || {})) {
      if (wanted && !wanted.has(codigo)) continue;
      if (!porLojaAgg[codigo])
        porLojaAgg[codigo] = { qtd: 0, skus: new Set() };
      porLojaAgg[codigo].qtd += v.qtd_total || 0;
      porLojaAgg[codigo].skus.add(s.sku);
    }
  }

  const comparativo = Object.entries(porLojaAgg)
    .map(([codigo, v]) => ({
      codigo,
      nome: lojaNomeOf(codigo),
      qtd_total: Math.round(v.qtd * 100) / 100,
      n_skus: v.skus.size,
    }))
    .sort((a, b) => b.qtd_total - a.qtd_total);

  return {
    fonte: "Query Engine" as const,
    encontrado: true,
    filtro: label,
    n_skus_grupo: skuIds.length,
    comparativo,
    melhor_loja: comparativo[0] || null,
  };
}
