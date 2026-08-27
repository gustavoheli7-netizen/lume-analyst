// Ficha da peça, timeline e busca de produtos.

import { getCore, getSku, lojaNomeOf, normSku } from "./loadCore.js";
import { classifyGiro, classifyTendencia, giroLabel } from "./analytics.js";
import { getCurrentStockBySku } from "./currentStock.js";
import type { SkuProfile } from "./types.js";

export interface SkuProfileResult {
  encontrado: boolean;
  sku: string;
  fonte: "Query Engine";
  mensagem?: string;
  ficha?: {
    sku: string;
    descricao: string | null;
    grupo: string | null;
    descricao_grupo: string | null;
    grupo_venda: string[];
    categoria: string | null;
    classificacao: string | null;
    linha: string[];
    fornecedor: string;
    peso: number | null;
    valor_custo_atual: number | null;
    valor_venda_atual: number | null;
    ncm: string | null;
    identidade_fiscal: string | null;
  };
  historico?: {
    anos_com_venda: number[];
    total_vendas: number;
    qtd_total_vendida: number;
    receita_total: number;
    lojas: { codigo: string; nome: string }[];
    ano_maior_venda: number | null;
    anos_de_queda: number[];
  };
  status?: {
    giro: string;
    giro_label: string;
    tendencia: ReturnType<typeof classifyTendencia>;
    in_basic: boolean;
    in_sales: boolean;
    flags: string[];
  };
  // Estoque atual importado (camada separada do Core). disponivel=false quando
  // nenhum arquivo de estoque foi importado — nunca afirmamos estoque sem fonte.
  estoque_atual?: ReturnType<typeof getCurrentStockBySku>;
}

function anosDeQueda(s: SkuProfile): number[] {
  const anos = (s.historico?.anos_com_venda || []).slice().sort((a, b) => a - b);
  const quedas: number[] = [];
  for (let i = 1; i < anos.length; i++) {
    const prev = s.por_ano?.[String(anos[i - 1])]?.qtd_vendida || 0;
    const cur = s.por_ano?.[String(anos[i])]?.qtd_vendida || 0;
    if (prev > 0 && cur < prev) quedas.push(anos[i]);
  }
  return quedas;
}

function anoMaiorVenda(s: SkuProfile): number | null {
  let melhor: number | null = null;
  let max = -1;
  for (const [ano, v] of Object.entries(s.por_ano || {})) {
    if ((v.qtd_vendida || 0) > max) {
      max = v.qtd_vendida || 0;
      melhor = Number(ano);
    }
  }
  return max > 0 ? melhor : null;
}

export function getSkuProfile(sku: string): SkuProfileResult {
  const s = getSku(sku);
  const skuNorm = normSku(sku);
  if (!s) {
    return {
      encontrado: false,
      sku: skuNorm,
      fonte: "Query Engine",
      mensagem: `SKU ${skuNorm} não encontrado no Lume Core (Basic/Sale/Ontology).`,
    };
  }
  const c = s.cadastro || {};
  const giro = classifyGiro(s);
  return {
    encontrado: true,
    sku: s.sku,
    fonte: "Query Engine",
    ficha: {
      sku: s.sku,
      descricao: c.descricao ?? null,
      grupo: c.grupo ?? null,
      descricao_grupo: c.descricao_grupo ?? null,
      grupo_venda: c.linha || [],
      categoria: c.categoria ?? null,
      classificacao: c.classificacao ?? null,
      linha: c.linha || [],
      fornecedor: c.fornecedor || "dados_ausentes",
      peso: c.peso ?? null,
      valor_custo_atual: c.valor_custo_atual ?? null,
      valor_venda_atual: c.valor_venda_atual ?? null,
      ncm: c.ncm ?? null,
      identidade_fiscal: c.identidade_fiscal ?? null,
    },
    historico: {
      anos_com_venda: s.historico?.anos_com_venda || [],
      total_vendas: s.historico?.total_vendas || 0,
      qtd_total_vendida: s.historico?.qtd_total_vendida || 0,
      receita_total: s.historico?.receita_total || 0,
      lojas: (s.historico?.lojas || []).map((codigo) => ({
        codigo,
        nome: lojaNomeOf(codigo),
      })),
      ano_maior_venda: anoMaiorVenda(s),
      anos_de_queda: anosDeQueda(s),
    },
    status: {
      giro,
      giro_label: giroLabel(giro),
      tendencia: classifyTendencia(s),
      in_basic: s.in_basic,
      in_sales: s.in_sales,
      flags: s.flags || [],
    },
    estoque_atual: getCurrentStockBySku(s.sku),
  };
}

export interface TimelineResult {
  encontrado: boolean;
  sku: string;
  fonte: "Query Engine";
  mensagem?: string;
  timeline?: {
    ano: number;
    n_vendas: number;
    qtd_vendida: number;
    receita: number;
    custo_medio: number | null;
    venda_medio: number | null;
  }[];
}

export function getSkuTimeline(
  sku: string,
  options?: { de?: number; ate?: number }
): TimelineResult {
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
  const { reference } = getCore();
  const de = options?.de ?? Math.min(...reference.anos);
  const ate = options?.ate ?? Math.max(...reference.anos);
  const timeline = [];
  for (let ano = de; ano <= ate; ano++) {
    const v = s.por_ano?.[String(ano)];
    timeline.push({
      ano,
      n_vendas: v?.n_vendas || 0,
      qtd_vendida: v?.qtd_vendida || 0,
      receita: v?.receita || 0,
      custo_medio: v?.custo_medio ?? null,
      venda_medio: v?.venda_medio ?? null,
    });
  }
  return { encontrado: true, sku: s.sku, fonte: "Query Engine", timeline };
}

export interface SearchHit {
  sku: string;
  descricao: string | null;
  descricao_grupo: string | null;
  categoria: string | null;
  qtd_total_vendida: number;
  receita_total: number;
  ultimo_ano_venda: number | null;
}

/** Busca por SKU (prefixo/substring) ou por texto na descrição. */
export function searchProducts(query: string, limit = 25): {
  fonte: "Query Engine";
  total: number;
  resultados: SearchHit[];
} {
  const { skuList } = getCore();
  const q = (query || "").trim().toUpperCase();
  const hits: SkuProfile[] = [];
  if (!q) return { fonte: "Query Engine", total: 0, resultados: [] };

  for (const s of skuList) {
    const skuMatch = s.sku.toUpperCase().includes(q);
    const descMatch = (s.cadastro?.descricao || "")
      .toUpperCase()
      .includes(q);
    if (skuMatch || descMatch) hits.push(s);
    if (hits.length >= limit * 4) break; // limite de varredura
  }

  // ordena: match exato de sku primeiro, depois por receita
  hits.sort((a, b) => {
    const ax = a.sku.toUpperCase() === q ? 1 : 0;
    const bx = b.sku.toUpperCase() === q ? 1 : 0;
    if (ax !== bx) return bx - ax;
    return (b.historico?.receita_total || 0) - (a.historico?.receita_total || 0);
  });

  const resultados = hits.slice(0, limit).map((s) => ({
    sku: s.sku,
    descricao: s.cadastro?.descricao ?? null,
    descricao_grupo: s.cadastro?.descricao_grupo ?? null,
    categoria: s.cadastro?.categoria ?? null,
    qtd_total_vendida: s.historico?.qtd_total_vendida || 0,
    receita_total: s.historico?.receita_total || 0,
    ultimo_ano_venda: s.historico?.anos_com_venda?.length
      ? Math.max(...s.historico.anos_com_venda)
      : null,
  }));

  return { fonte: "Query Engine", total: hits.length, resultados };
}
