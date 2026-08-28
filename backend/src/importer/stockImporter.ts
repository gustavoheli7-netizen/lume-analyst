// Importador manual de ESTOQUE ATUAL a partir de XLSX/CSV exportado do ERP/PDV.
// Somente leitura sobre o Core: nada aqui toca data/skus.json nem o Core. O
// resultado é gravado em data/imported/ (snapshot ativo + versões + log).
//
// Fluxo: preview(arquivo) -> usuário confirma o mapeamento -> commit(arquivo).
// O commit casa cada SKU do arquivo com o índice do Core e reporta os que não
// foram encontrados (ponto crítico de integração — nunca escondemos o que sobrou).

import fs from "node:fs";
import path from "node:path";
import * as XLSX from "xlsx";
import { getCore, normSku } from "../query-engine/loadCore.js";
import {
  IMPORTED_DIR,
  STOCK_FILE,
  reloadStock,
  type StockSnapshot,
} from "../query-engine/currentStock.js";

const VERSIONS_DIR = path.join(IMPORTED_DIR, "versions");
const LOG_FILE = path.join(IMPORTED_DIR, "import-log.json");

// Campos padrão que o estoque precisa e sinônimos comuns de cabeçalho (PT-BR).
// A detecção é tolerante: minúsculas, sem acento, ignora pontuação.
const FIELD_SYNONYMS: Record<"sku" | "loja" | "quantidade", string[]> = {
  sku: ["sku", "referencia", "ref", "codigo", "cod", "produto", "item"],
  loja: ["loja", "filial", "unidade", "estabelecimento", "local", "deposito"],
  quantidade: [
    "qtd",
    "quantidade",
    "qtde",
    "saldo",
    "estoque",
    "qty",
    "quant",
    "saldo atual",
    "estoque atual",
  ],
};

export type FieldMapping = { sku: string; loja: string; quantidade: string };

function deburr(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "") // remove acentos (marcas combinantes)
    .toLowerCase()
    .trim();
}

/** Lê o buffer (xlsx ou csv) na primeira planilha, como matriz de objetos. */
function readRows(buffer: Buffer): { headers: string[]; rows: any[] } {
  const wb = XLSX.read(buffer, { type: "buffer" });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) return { headers: [], rows: [] };
  const sheet = wb.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json<any>(sheet, { defval: null });
  const headers = rows.length ? Object.keys(rows[0]) : [];
  return { headers, rows };
}

/** Sugere qual coluna do arquivo corresponde a cada campo padrão. */
function suggestMapping(headers: string[]): Partial<FieldMapping> {
  const map: Partial<FieldMapping> = {};
  for (const field of ["sku", "loja", "quantidade"] as const) {
    const syns = FIELD_SYNONYMS[field];
    // 1) match exato (deburrado); 2) header que contém o sinônimo
    let hit = headers.find((h) => syns.includes(deburr(h)));
    if (!hit)
      hit = headers.find((h) => syns.some((s) => deburr(h).includes(s)));
    if (hit) map[field] = hit;
  }
  return map;
}

export interface PreviewResult {
  ok: boolean;
  arquivo: string;
  total_linhas: number;
  colunas: string[];
  mapeamento_sugerido: Partial<FieldMapping>;
  amostra: any[];
  avisos: string[];
}

/** Gera prévia: cabeçalhos, mapeamento sugerido, amostra e avisos. */
export function previewStock(buffer: Buffer, filename: string): PreviewResult {
  const { headers, rows } = readRows(buffer);
  const mapeamento = suggestMapping(headers);
  const avisos: string[] = [];
  if (!rows.length) avisos.push("Arquivo sem linhas de dados.");
  if (!mapeamento.sku)
    avisos.push(
      "Não identifiquei a coluna de SKU/Referência — selecione manualmente."
    );
  if (!mapeamento.quantidade)
    avisos.push(
      "Não identifiquei a coluna de Quantidade/Saldo — selecione manualmente."
    );
  if (!mapeamento.loja)
    avisos.push(
      "Não identifiquei a coluna de Loja — o estoque será tratado sem quebra por loja."
    );
  return {
    ok: headers.length > 0,
    arquivo: filename,
    total_linhas: rows.length,
    colunas: headers,
    mapeamento_sugerido: mapeamento,
    amostra: rows.slice(0, 8),
    avisos,
  };
}

// Resolve o valor de loja do arquivo para um código do Core (102..108).
function buildStoreResolver() {
  const { reference } = getCore();
  const byCode = new Map<string, string>();
  const byName = new Map<string, string>();
  for (const l of reference.lojas) {
    byCode.set(deburr(l.codigo), l.codigo);
    byName.set(deburr(l.nome), l.codigo);
  }
  return (raw: any): string | null => {
    if (raw == null) return null;
    const v = deburr(String(raw));
    if (!v) return null;
    if (byCode.has(v)) return byCode.get(v)!;
    // código embutido em texto tipo "Loja 203 - Loja Sul"
    const codeMatch = v.match(/\b(10[2-8])\b/);
    if (codeMatch) return codeMatch[1];
    if (byName.has(v)) return byName.get(v)!;
    for (const [name, code] of byName) if (v.includes(name)) return code;
    return null;
  };
}

function toQty(raw: any): number {
  if (raw == null) return 0;
  const n = Number(String(raw).replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
}

export interface CommitResult {
  ok: boolean;
  versao: string;
  arquivo: string;
  importado_em: string;
  total_linhas: number;
  skus_distintos: number;
  qtd_total: number;
  lojas: string[];
  skus_nao_encontrados: number;
  amostra_nao_encontrados: string[];
  lojas_nao_resolvidas: number;
  avisos: string[];
}

/**
 * Processa e persiste o estoque. Casa cada SKU com o Core, agrega por loja,
 * grava o snapshot ativo + uma versão imutável + entrada no log.
 */
export function commitStock(
  buffer: Buffer,
  filename: string,
  mapping: FieldMapping
): CommitResult {
  const { rows } = readRows(buffer);
  const core = getCore();
  const resolveStore = buildStoreResolver();

  const por_sku: Record<string, { total: number; por_loja: Record<string, number> }> =
    {};
  const naoEncontrados = new Set<string>();
  const lojas = new Set<string>();
  let lojasNaoResolvidas = 0;
  let qtdTotal = 0;

  for (const row of rows) {
    const skuRaw = row[mapping.sku];
    if (skuRaw == null || String(skuRaw).trim() === "") continue;
    const sku = normSku(String(skuRaw));
    const qtd = toQty(row[mapping.quantidade]);
    if (qtd === 0) continue;

    // casamento com o Core — o SKU precisa existir no índice
    if (!core.skus[sku]) {
      naoEncontrados.add(sku);
      continue;
    }

    let loja = "SEM_LOJA";
    if (mapping.loja) {
      const resolved = resolveStore(row[mapping.loja]);
      if (resolved) loja = resolved;
      else lojasNaoResolvidas++;
    }
    if (loja !== "SEM_LOJA") lojas.add(loja);

    const acc = por_sku[sku] || { total: 0, por_loja: {} };
    acc.total += qtd;
    acc.por_loja[loja] = (acc.por_loja[loja] || 0) + qtd;
    por_sku[sku] = acc;
    qtdTotal += qtd;
  }

  const importado_em = new Date().toISOString();
  const versao = `stock-${importado_em.replace(/[-:T.Z]/g, "").slice(0, 14)}`;

  const snapshot: StockSnapshot = {
    fonte: "Estoque Atual Importado",
    importado_em,
    arquivo_origem: filename,
    versao,
    mapeamento: mapping,
    totais: {
      linhas: rows.length,
      skus: Object.keys(por_sku).length,
      qtd_total: qtdTotal,
      lojas: [...lojas].sort(),
      skus_nao_encontrados: naoEncontrados.size,
    },
    por_sku,
    nao_encontrados: [...naoEncontrados].sort(),
  };

  // Persistência: snapshot ativo + versão imutável + log.
  fs.mkdirSync(VERSIONS_DIR, { recursive: true });
  fs.writeFileSync(STOCK_FILE, JSON.stringify(snapshot), "utf-8");
  fs.writeFileSync(
    path.join(VERSIONS_DIR, `${versao}.json`),
    JSON.stringify(snapshot),
    "utf-8"
  );
  reloadStock();

  const avisos: string[] = [];
  if (naoEncontrados.size)
    avisos.push(
      `${naoEncontrados.size} SKU(s) do arquivo não existem no Core e foram ignorados.`
    );
  if (lojasNaoResolvidas)
    avisos.push(
      `${lojasNaoResolvidas} linha(s) com loja não reconhecida (agrupadas como SEM_LOJA).`
    );
  if (!Object.keys(por_sku).length)
    avisos.push("Nenhuma linha válida foi importada — confira o mapeamento.");

  const entry = {
    versao,
    tipo: "estoque" as const,
    arquivo: filename,
    importado_em,
    total_linhas: rows.length,
    skus_distintos: Object.keys(por_sku).length,
    qtd_total: qtdTotal,
    skus_nao_encontrados: naoEncontrados.size,
    lojas: [...lojas].sort(),
    status: Object.keys(por_sku).length ? "ok" : "vazio",
    avisos,
  };
  appendLog(entry);

  return {
    ok: Object.keys(por_sku).length > 0,
    versao,
    arquivo: filename,
    importado_em,
    total_linhas: rows.length,
    skus_distintos: Object.keys(por_sku).length,
    qtd_total: qtdTotal,
    lojas: [...lojas].sort(),
    skus_nao_encontrados: naoEncontrados.size,
    amostra_nao_encontrados: [...naoEncontrados].slice(0, 20),
    lojas_nao_resolvidas: lojasNaoResolvidas,
    avisos,
  };
}

function appendLog(entry: unknown): void {
  let log: unknown[] = [];
  try {
    if (fs.existsSync(LOG_FILE))
      log = JSON.parse(fs.readFileSync(LOG_FILE, "utf-8"));
  } catch {
    log = [];
  }
  log.unshift(entry); // mais recente primeiro
  fs.mkdirSync(IMPORTED_DIR, { recursive: true });
  fs.writeFileSync(LOG_FILE, JSON.stringify(log, null, 2), "utf-8");
}

/** Histórico de importações (mais recente primeiro). */
export function getImportHistory(): unknown[] {
  try {
    if (fs.existsSync(LOG_FILE))
      return JSON.parse(fs.readFileSync(LOG_FILE, "utf-8"));
  } catch {
    /* log corrompido -> vazio */
  }
  return [];
}
