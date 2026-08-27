// Build a compact, query-ready index from the Lume Core.
// Reads ONLY from the Core (read-only) and writes ffo/data/*.json.
// Run: node scripts/build-index.mjs  (from backend/)  or via `npm run build:index`.
//
// Mandatory rule: nothing is invented. Fields absent in the source stay absent
// or "dados_ausentes". This script only merges + aggregates existing facts.

import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";

const CORE_PATH =
  process.env.CORE_PATH ||
  path.resolve(process.cwd(), "..", "lume-core");

const ONT = path.join(CORE_PATH, "Ontology");
const OUT = path.resolve(process.cwd(), "..", "data");

function log(...a) {
  console.log("[build-index]", ...a);
}

if (!fs.existsSync(ONT)) {
  console.error(
    `\n[build-index] ERRO: não encontrei a Ontology em:\n  ${ONT}\n` +
      `Defina a variável de ambiente CORE_PATH apontando para a pasta do Lume Core.\n`
  );
  process.exit(1);
}
fs.mkdirSync(OUT, { recursive: true });

function readJson(rel) {
  const p = path.join(ONT, rel);
  return JSON.parse(fs.readFileSync(p, "utf-8"));
}

// ---------------------------------------------------------------------------
// 1) Base profiles from sku_profiles.jsonl  (one Produto per line)
// ---------------------------------------------------------------------------
const skus = {}; // sku -> enriched profile

async function loadProfiles() {
  const p = path.join(ONT, "graph", "sku_profiles.jsonl");
  const rl = readline.createInterface({
    input: fs.createReadStream(p, { encoding: "utf-8" }),
    crlfDelay: Infinity,
  });
  let n = 0;
  for await (const line of rl) {
    const t = line.trim();
    if (!t) continue;
    const prof = JSON.parse(t);
    skus[prof.sku] = {
      sku: prof.sku,
      status: prof.status,
      flags: prof.flags || [],
      cadastro: prof.cadastro || {},
      historico: {
        anos_com_venda: prof.historico?.anos_com_venda || [],
        total_vendas: prof.historico?.total_vendas || 0,
        qtd_total_vendida: prof.historico?.qtd_total_vendida || 0,
        receita_total: prof.historico?.receita_total || 0,
        lojas: prof.historico?.lojas || [],
        custo_historico: prof.historico?.custo_historico || [],
      },
      por_ano: {}, // filled from foi_vendido_em
      por_loja: {}, // filled from foi_vendido_na_loja
      in_basic: !!prof.in_basic,
      in_sales: !!prof.in_sales,
    };
    n++;
  }
  log(`perfis carregados: ${n}`);
}

// ---------------------------------------------------------------------------
// 2) Enrich per-year (receita) from FOI_VENDIDO_EM
// ---------------------------------------------------------------------------
function skuFromId(id) {
  // "produto:AN2597BB" -> "AN2597BB"
  const i = id.indexOf(":");
  return i >= 0 ? id.slice(i + 1) : id;
}
function codeFromId(id) {
  const i = id.indexOf(":");
  return i >= 0 ? id.slice(i + 1) : id;
}

function enrichPorAno() {
  const rels = readJson(path.join("relations", "foi_vendido_em.json"));
  let n = 0;
  for (const r of rels) {
    const sku = skuFromId(r.origem);
    const ano = parseInt(codeFromId(r.destino), 10);
    const s = skus[sku];
    if (!s) continue;
    s.por_ano[ano] = {
      n_vendas: r.propriedades?.n_vendas ?? 0,
      qtd_vendida: r.propriedades?.qtd_vendida ?? 0,
      custo_medio: r.propriedades?.custo_medio ?? null,
      venda_medio: r.propriedades?.venda_medio ?? null,
      receita: r.propriedades?.receita ?? 0,
    };
    n++;
  }
  log(`FOI_VENDIDO_EM aplicadas: ${n}`);
}

// ---------------------------------------------------------------------------
// 3) Enrich per-store from FOI_VENDIDO_NA_LOJA
// ---------------------------------------------------------------------------
function enrichPorLoja() {
  const rels = readJson(path.join("relations", "foi_vendido_na_loja.json"));
  let n = 0;
  for (const r of rels) {
    const sku = skuFromId(r.origem);
    const loja = codeFromId(r.destino);
    const s = skus[sku];
    if (!s) continue;
    s.por_loja[loja] = {
      qtd_total: r.propriedades?.qtd_total ?? 0,
      anos: r.propriedades?.anos ?? [],
    };
    n++;
  }
  log(`FOI_VENDIDO_NA_LOJA aplicadas: ${n}`);
}

// ---------------------------------------------------------------------------
// 4) Reference data (entities) — small lookup tables for the UI/filters
// ---------------------------------------------------------------------------
function buildReference() {
  const lojasRaw = readJson(path.join("entities", "loja.json"));
  const lojas = lojasRaw
    .map((e) => ({
      codigo: e.metadados?.codigo || codeFromId(e.id),
      nome: e.nome,
    }))
    .sort((a, b) => a.codigo.localeCompare(b.codigo));

  const gruposRaw = readJson(path.join("entities", "grupo.json"));
  const grupos = gruposRaw
    .map((e) => ({
      codigo: e.metadados?.codigo || codeFromId(e.id),
      descricao_grupo: e.metadados?.descricao_grupo || e.nome,
    }))
    .sort((a, b) => a.codigo.localeCompare(b.codigo));

  const catRaw = readJson(path.join("entities", "categoria.json"));
  const categorias = catRaw.map((e) => ({
    nome: e.nome,
    cgrupo: e.metadados?.cgrupo || null,
  }));

  const classRaw = readJson(path.join("entities", "classificacao.json"));
  const classificacoes = classRaw
    .map((e) => ({ nome: e.nome, total_skus: Number(e.metadados?.total_skus || 0) }))
    .sort((a, b) => b.total_skus - a.total_skus);

  const gvRaw = readJson(path.join("entities", "grupovenda.json"));
  const grupos_venda = gvRaw
    .map((e) => ({
      nome: e.nome,
      subtipo: e.metadados?.subtipo || null,
      total_skus: Number(e.metadados?.total_skus || 0),
    }))
    .sort((a, b) => b.total_skus - a.total_skus);

  const anosRaw = readJson(path.join("entities", "ano.json"));
  const anos = anosRaw.map((e) => e.metadados?.ano).sort((a, b) => a - b);

  return { lojas, grupos, categorias, classificacoes, grupos_venda, anos };
}

// ---------------------------------------------------------------------------
// 5) Static aggregates for the dashboard (cheap, qty/receita based)
// ---------------------------------------------------------------------------
function buildAggregates(reference) {
  const lojaNome = Object.fromEntries(
    reference.lojas.map((l) => [l.codigo, l.nome])
  );
  const all = Object.values(skus);

  let receita_total = 0;
  let qtd_total = 0;
  let com_venda = 0;
  let com_cadastro = 0;
  const receita_por_ano = {};
  for (const a of reference.anos) receita_por_ano[a] = 0;

  const lojaStats = {}; // codigo -> {qtd, receita_est, skus:Set}
  const grupoStats = {}; // grupo -> {descricao_grupo, qtd, receita, skus}

  for (const s of all) {
    if (s.in_basic) com_cadastro++;
    const rt = s.historico.receita_total || 0;
    const qt = s.historico.qtd_total_vendida || 0;
    receita_total += rt;
    qtd_total += qt;
    if (qt > 0 || s.historico.total_vendas > 0) com_venda++;

    // receita por ano (exact, from por_ano)
    for (const [ano, v] of Object.entries(s.por_ano)) {
      if (receita_por_ano[ano] == null) receita_por_ano[ano] = 0;
      receita_por_ano[ano] += v.receita || 0;
    }

    // preço médio para estimar receita por loja (não temos receita por loja na fonte)
    const precoMedio = qt > 0 ? rt / qt : 0;
    for (const [loja, v] of Object.entries(s.por_loja)) {
      if (!lojaStats[loja])
        lojaStats[loja] = { qtd: 0, receita_est: 0, skus: new Set() };
      lojaStats[loja].qtd += v.qtd_total || 0;
      lojaStats[loja].receita_est += (v.qtd_total || 0) * precoMedio;
      lojaStats[loja].skus.add(s.sku);
    }

    // grupo
    const g = s.cadastro.grupo;
    if (g) {
      if (!grupoStats[g])
        grupoStats[g] = {
          grupo: g,
          descricao_grupo: s.cadastro.descricao_grupo || g,
          qtd: 0,
          receita: 0,
          skus: 0,
        };
      grupoStats[g].qtd += qt;
      grupoStats[g].receita += rt;
      grupoStats[g].skus += 1;
    }
  }

  const top_lojas = Object.entries(lojaStats)
    .map(([codigo, v]) => ({
      codigo,
      nome: lojaNome[codigo] || codigo,
      qtd: round(v.qtd),
      receita_estimada: round(v.receita_est),
      skus: v.skus.size,
    }))
    .sort((a, b) => b.receita_estimada - a.receita_estimada);

  const top_grupos = Object.values(grupoStats)
    .map((v) => ({
      grupo: v.grupo,
      descricao_grupo: v.descricao_grupo,
      qtd: round(v.qtd),
      receita: round(v.receita),
      skus: v.skus,
    }))
    .sort((a, b) => b.receita - a.receita);

  for (const k of Object.keys(receita_por_ano))
    receita_por_ano[k] = round(receita_por_ano[k]);

  return {
    gerado_em: new Date().toISOString(),
    core_path: CORE_PATH,
    totais: {
      skus: all.length,
      skus_com_cadastro: com_cadastro,
      skus_com_venda: com_venda,
      skus_sem_venda: all.length - com_venda,
      receita_total_historica: round(receita_total),
      qtd_total_vendida: round(qtd_total),
      n_lojas: reference.lojas.length,
      n_grupos: reference.grupos.length,
      n_grupos_venda: reference.grupos_venda.length,
      n_classificacoes: reference.classificacoes.length,
      anos: reference.anos,
    },
    receita_por_ano,
    top_lojas,
    top_grupos,
  };
}

function round(n) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
(async () => {
  const t0 = Date.now();
  log(`CORE_PATH = ${CORE_PATH}`);
  await loadProfiles();
  enrichPorAno();
  enrichPorLoja();
  const reference = buildReference();
  const aggregates = buildAggregates(reference);

  fs.writeFileSync(
    path.join(OUT, "skus.json"),
    JSON.stringify(skus),
    "utf-8"
  );
  fs.writeFileSync(
    path.join(OUT, "reference.json"),
    JSON.stringify(reference, null, 2),
    "utf-8"
  );
  fs.writeFileSync(
    path.join(OUT, "aggregates.json"),
    JSON.stringify(aggregates, null, 2),
    "utf-8"
  );

  const sizeMB = (
    fs.statSync(path.join(OUT, "skus.json")).size /
    1024 /
    1024
  ).toFixed(1);
  log(`escrito data/skus.json (${sizeMB} MB), reference.json, aggregates.json`);
  log(`totais: ${JSON.stringify(aggregates.totais)}`);
  log(`concluído em ${((Date.now() - t0) / 1000).toFixed(1)}s`);
})();
