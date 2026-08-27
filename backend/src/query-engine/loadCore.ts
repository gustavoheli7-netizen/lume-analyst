// Carrega o índice compacto do Lume Core em memória (uma vez) e constrói
// índices invertidos por SKU, loja, grupo, ano, linha, classificação e categoria.
// Regra: somente leitura. O engine NUNCA lê os arquivos brutos do Core em runtime;
// ele lê o índice pré-computado em data/ (gerado por scripts/build-index.mjs).

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Aggregates, Reference, SkuProfile } from "./types.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// backend/src/query-engine -> ../../../data
const DATA_DIR =
  process.env.DATA_DIR || path.resolve(__dirname, "..", "..", "..", "data");

interface Core {
  skus: Record<string, SkuProfile>;
  skuList: SkuProfile[];
  reference: Reference;
  aggregates: Aggregates;
  lojaNome: Record<string, string>;
  // índices invertidos (sku ids)
  porGrupo: Map<string, string[]>;
  porDescricaoGrupo: Map<string, string[]>;
  porCategoria: Map<string, string[]>;
  porClassificacao: Map<string, string[]>;
  porLinha: Map<string, string[]>;
  porLoja: Map<string, string[]>;
  porAno: Map<number, string[]>;
  anoAtual: number;
}

let core: Core | null = null;

function readJson<T>(file: string): T {
  const p = path.join(DATA_DIR, file);
  if (!fs.existsSync(p)) {
    throw new Error(
      `Índice não encontrado: ${p}\nRode "npm run build:index" no backend para gerar o índice a partir do Lume Core.`
    );
  }
  return JSON.parse(fs.readFileSync(p, "utf-8")) as T;
}

function pushIndex(map: Map<string, string[]>, key: string, sku: string) {
  if (!key) return;
  const arr = map.get(key);
  if (arr) arr.push(sku);
  else map.set(key, [sku]);
}

export function loadCore(): Core {
  if (core) return core;

  const skus = readJson<Record<string, SkuProfile>>("skus.json");
  const reference = readJson<Reference>("reference.json");
  const aggregates = readJson<Aggregates>("aggregates.json");

  const skuList = Object.values(skus);
  const lojaNome: Record<string, string> = Object.fromEntries(
    reference.lojas.map((l) => [l.codigo, l.nome])
  );

  const porGrupo = new Map<string, string[]>();
  const porDescricaoGrupo = new Map<string, string[]>();
  const porCategoria = new Map<string, string[]>();
  const porClassificacao = new Map<string, string[]>();
  const porLinha = new Map<string, string[]>();
  const porLoja = new Map<string, string[]>();
  const porAno = new Map<number, string[]>();

  for (const s of skuList) {
    const c = s.cadastro || {};
    if (c.grupo) pushIndex(porGrupo, c.grupo, s.sku);
    if (c.descricao_grupo)
      pushIndex(porDescricaoGrupo, c.descricao_grupo.toUpperCase(), s.sku);
    if (c.categoria) pushIndex(porCategoria, c.categoria.toUpperCase(), s.sku);
    if (c.classificacao)
      pushIndex(porClassificacao, c.classificacao.toUpperCase(), s.sku);
    for (const linha of c.linha || [])
      pushIndex(porLinha, linha.toUpperCase(), s.sku);
    for (const loja of Object.keys(s.por_loja || {})) {
      const arr = porLoja.get(loja);
      if (arr) arr.push(s.sku);
      else porLoja.set(loja, [s.sku]);
    }
    for (const ano of s.historico?.anos_com_venda || []) {
      const arr = porAno.get(ano);
      if (arr) arr.push(s.sku);
      else porAno.set(ano, [s.sku]);
    }
  }

  const anoAtual = Math.max(...reference.anos);

  core = {
    skus,
    skuList,
    reference,
    aggregates,
    lojaNome,
    porGrupo,
    porDescricaoGrupo,
    porCategoria,
    porClassificacao,
    porLinha,
    porLoja,
    porAno,
    anoAtual,
  };
  return core;
}

/** Normaliza SKU para busca (uppercase, sem espaços). */
export function normSku(sku: string): string {
  return (sku || "").trim().toUpperCase();
}

export function getCore(): Core {
  return loadCore();
}

export function getSku(sku: string): SkuProfile | null {
  const c = loadCore();
  return c.skus[normSku(sku)] || null;
}

export function lojaNomeOf(codigo: string): string {
  return loadCore().lojaNome[codigo] || codigo;
}
