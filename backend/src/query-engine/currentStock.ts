// Estoque atual importado — camada SEPARADA do índice gerado do Core.
// Regra: o Core é somente leitura e NÃO contém estoque atual. O estoque vem de
// um arquivo XLSX/CSV exportado do ERP/PDV e importado manualmente; vive em
// data/imported/current-stock.json (nunca misturado com data/skus.json, que é
// regenerado pelo build-index). Aqui só LEMOS esse snapshot e cruzamos por SKU.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { lojaNomeOf, normSku } from "./loadCore.js";
import { queryCache } from "./cache.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// backend/src/query-engine -> ../../../data/imported
const DATA_DIR =
  process.env.DATA_DIR || path.resolve(__dirname, "..", "..", "..", "data");
export const IMPORTED_DIR = path.join(DATA_DIR, "imported");
export const STOCK_FILE = path.join(IMPORTED_DIR, "current-stock.json");

/** Estoque de um SKU: total e quebra por loja. */
export interface StockBySku {
  total: number;
  por_loja: Record<string, number>; // codigo da loja -> qtd
}

/** Snapshot completo do estoque atual importado. */
export interface StockSnapshot {
  fonte: "Estoque Atual Importado";
  importado_em: string; // ISO
  arquivo_origem: string;
  versao: string;
  mapeamento: Record<string, string>; // campo padrão -> coluna do arquivo
  totais: {
    linhas: number;
    skus: number;
    qtd_total: number;
    lojas: string[];
    skus_nao_encontrados: number;
  };
  por_sku: Record<string, StockBySku>;
  nao_encontrados: string[]; // SKUs do arquivo que não existem no Core
}

// undefined = ainda não tentamos carregar; null = carregado e não existe.
let cache: StockSnapshot | null | undefined;

function load(): StockSnapshot | null {
  if (cache !== undefined) return cache;
  try {
    cache = fs.existsSync(STOCK_FILE)
      ? (JSON.parse(fs.readFileSync(STOCK_FILE, "utf-8")) as StockSnapshot)
      : null;
  } catch {
    cache = null;
  }
  return cache;
}

/** Invalida o cache (chamar após uma nova importação no mesmo processo).
 *  Também limpa o cache do Query Engine (dashboard/totais mudam após importar). */
export function reloadStock(): void {
  cache = undefined;
  queryCache.invalidate(); // os números agregados mudam após uma importação
}

/** Há estoque atual importado? */
export function hasStock(): boolean {
  return load() != null;
}

/** Mapa cru do estoque (sku -> {total, por_loja}) para análises agregadas.
 *  Retorna null se não há estoque importado. Use nas funções de operations. */
export function getStockEntries(): {
  importado_em: string;
  por_sku: Record<string, StockBySku>;
} | null {
  const s = load();
  return s ? { importado_em: s.importado_em, por_sku: s.por_sku } : null;
}

/** Estoque de um SKU numa loja específica (0 se sem estoque/sem import). */
export function stockOf(sku: string, loja: string): number {
  const s = load();
  return s?.por_sku[normSku(sku)]?.por_loja[loja] || 0;
}

/** Estoque total de um SKU (todas as lojas). */
export function stockTotalOf(sku: string): number {
  const s = load();
  return s?.por_sku[normSku(sku)]?.total || 0;
}

/** Metadados do snapshot atual (sem o mapa pesado por_sku). */
export function getStockMeta(): {
  disponivel: boolean;
  fonte: "Estoque Atual Importado";
  importado_em?: string;
  arquivo_origem?: string;
  versao?: string;
  totais?: StockSnapshot["totais"];
} {
  const s = load();
  if (!s) return { disponivel: false, fonte: "Estoque Atual Importado" };
  return {
    disponivel: true,
    fonte: "Estoque Atual Importado",
    importado_em: s.importado_em,
    arquivo_origem: s.arquivo_origem,
    versao: s.versao,
    totais: s.totais,
  };
}

const SEM_ESTOQUE_MSG =
  "Estoque atual ainda não foi importado. Importe um XLSX/CSV de estoque na tela 'Importar'.";

export interface StockSkuResult {
  disponivel: boolean;
  fonte: "Estoque Atual Importado";
  sku: string;
  mensagem?: string;
  importado_em?: string;
  total?: number;
  por_loja?: { codigo: string; nome: string; qtd: number }[];
}

/** Estoque atual de um SKU específico, com quebra por loja. */
export function getCurrentStockBySku(sku: string): StockSkuResult {
  const skuNorm = normSku(sku);
  const s = load();
  if (!s) {
    return {
      disponivel: false,
      fonte: "Estoque Atual Importado",
      sku: skuNorm,
      mensagem: SEM_ESTOQUE_MSG,
    };
  }
  const e = s.por_sku[skuNorm];
  if (!e) {
    return {
      disponivel: true,
      fonte: "Estoque Atual Importado",
      sku: skuNorm,
      importado_em: s.importado_em,
      total: 0,
      por_loja: [],
    };
  }
  const por_loja = Object.entries(e.por_loja)
    .map(([codigo, qtd]) => ({ codigo, nome: lojaNomeOf(codigo), qtd }))
    .sort((a, b) => b.qtd - a.qtd);
  return {
    disponivel: true,
    fonte: "Estoque Atual Importado",
    sku: skuNorm,
    importado_em: s.importado_em,
    total: e.total,
    por_loja,
  };
}

export interface StockStoreResult {
  disponivel: boolean;
  fonte: "Estoque Atual Importado";
  loja?: { codigo: string; nome: string };
  mensagem?: string;
  importado_em?: string;
  qtd_total?: number;
  skus_distintos?: number;
}

/** Estoque atual agregado de uma loja. */
export function getCurrentStockByStore(storeId: string): StockStoreResult {
  const s = load();
  const codigo = String(storeId).trim();
  if (!s) {
    return {
      disponivel: false,
      fonte: "Estoque Atual Importado",
      mensagem: SEM_ESTOQUE_MSG,
    };
  }
  let qtd = 0;
  let skus = 0;
  for (const e of Object.values(s.por_sku)) {
    const q = e.por_loja[codigo];
    if (q) {
      qtd += q;
      skus++;
    }
  }
  return {
    disponivel: true,
    fonte: "Estoque Atual Importado",
    loja: { codigo, nome: lojaNomeOf(codigo) },
    importado_em: s.importado_em,
    qtd_total: qtd,
    skus_distintos: skus,
  };
}

export interface StockSummaryResult {
  disponivel: boolean;
  fonte: "Estoque Atual Importado";
  mensagem?: string;
  importado_em?: string;
  arquivo_origem?: string;
  versao?: string;
  qtd_total?: number;
  skus_distintos?: number;
  skus_nao_encontrados?: number;
  por_loja?: { codigo: string; nome: string; qtd: number; skus: number }[];
}

/** Resumo do estoque atual: total e quebra por loja. */
export function getCurrentStockSummary(): StockSummaryResult {
  const s = load();
  if (!s) {
    return {
      disponivel: false,
      fonte: "Estoque Atual Importado",
      mensagem: SEM_ESTOQUE_MSG,
    };
  }
  const porLoja = new Map<string, { qtd: number; skus: number }>();
  let qtdTotal = 0;
  for (const e of Object.values(s.por_sku)) {
    for (const [codigo, q] of Object.entries(e.por_loja)) {
      if (!q) continue;
      const acc = porLoja.get(codigo) || { qtd: 0, skus: 0 };
      acc.qtd += q;
      acc.skus += 1;
      porLoja.set(codigo, acc);
      qtdTotal += q;
    }
  }
  const por_loja = [...porLoja.entries()]
    .map(([codigo, v]) => ({
      codigo,
      nome: lojaNomeOf(codigo),
      qtd: v.qtd,
      skus: v.skus,
    }))
    .sort((a, b) => b.qtd - a.qtd);
  return {
    disponivel: true,
    fonte: "Estoque Atual Importado",
    importado_em: s.importado_em,
    arquivo_origem: s.arquivo_origem,
    versao: s.versao,
    qtd_total: qtdTotal,
    skus_distintos: Object.keys(s.por_sku).length,
    skus_nao_encontrados: s.totais.skus_nao_encontrados,
    por_loja,
  };
}
