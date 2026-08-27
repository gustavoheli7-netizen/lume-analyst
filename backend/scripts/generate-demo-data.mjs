// Gera um dataset 100% sintético (data/*.json) no schema do Query Engine.
// Nenhum dado real de negócio é usado — nomes, lojas, produtos e valores
// são todos fictícios, gerados por um PRNG com seed fixa (reprodutível).
//
// Uso (a partir de backend/):  node scripts/generate-demo-data.mjs

import fs from "node:fs";
import path from "node:path";

const DATA_DIR = path.resolve(process.cwd(), "..", "data");

// --- PRNG determinístico (mulberry32) ---------------------------------
function mulberry32(seed) {
  let a = seed;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(20260826);
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const int = (min, max) => Math.floor(rnd() * (max - min + 1)) + min;
const round2 = (n) => Math.round(n * 100) / 100;

// --- Domínio fictício ---------------------------------------------------
const LOJAS = [
  { codigo: "201", nome: "Loja Centro" },
  { codigo: "202", nome: "Loja Norte" },
  { codigo: "203", nome: "Loja Sul" },
  { codigo: "204", nome: "Loja Leste" },
  { codigo: "205", nome: "Loja Oeste" },
  { codigo: "206", nome: "Loja Litoral" },
];

const CATEGORIAS = [
  { nome: "JOIAS", cgrupo: "JOI" },
  { nome: "RELOGIOS", cgrupo: "REL" },
  { nome: "GEMAS", cgrupo: "GEM" },
  { nome: "METAIS", cgrupo: "MET" },
  { nome: "ACESSORIOS", cgrupo: "ACS" },
  { nome: "INSUMOS", cgrupo: "INS" },
];

const GRUPOS = [
  { codigo: "01", descricao_grupo: "ANEL", categoria: "JOIAS" },
  { codigo: "02", descricao_grupo: "ALIANCA", categoria: "JOIAS" },
  { codigo: "03", descricao_grupo: "BRINCO", categoria: "JOIAS" },
  { codigo: "04", descricao_grupo: "COLAR", categoria: "JOIAS" },
  { codigo: "05", descricao_grupo: "PINGENTE", categoria: "JOIAS" },
  { codigo: "06", descricao_grupo: "PULSEIRA", categoria: "JOIAS" },
  { codigo: "07", descricao_grupo: "CORRENTE", categoria: "JOIAS" },
  { codigo: "08", descricao_grupo: "BROCHE", categoria: "JOIAS" },
  { codigo: "09", descricao_grupo: "BERLOQUE", categoria: "JOIAS" },
  { codigo: "10", descricao_grupo: "RELOGIO MASCULINO", categoria: "RELOGIOS" },
  { codigo: "11", descricao_grupo: "RELOGIO FEMININO", categoria: "RELOGIOS" },
  { codigo: "12", descricao_grupo: "PULSEIRA DE RELOGIO", categoria: "RELOGIOS" },
  { codigo: "13", descricao_grupo: "GEMA AVULSA", categoria: "GEMAS" },
  { codigo: "14", descricao_grupo: "PEROLA AVULSA", categoria: "GEMAS" },
  { codigo: "15", descricao_grupo: "LINGOTE", categoria: "METAIS" },
  { codigo: "16", descricao_grupo: "FIO DE OURO", categoria: "METAIS" },
  { codigo: "17", descricao_grupo: "ESTOJO", categoria: "ACESSORIOS" },
  { codigo: "18", descricao_grupo: "CERTIFICADO", categoria: "ACESSORIOS" },
  { codigo: "19", descricao_grupo: "INSUMO DE MONTAGEM", categoria: "INSUMOS" },
  { codigo: "20", descricao_grupo: "INSUMO DE ACABAMENTO", categoria: "INSUMOS" },
];

const CLASSIFICACOES = [
  "SOLITARIO",
  "CRAVACAO PAVE",
  "PEDRAS COLORIDAS",
  "PEROLAS",
  "LISO",
  "TEXTURIZADO",
  "FE GERAL",
  "SIMBOLISMO",
  "CLASSICO",
  "CONTEMPORANEO",
];

const LINHAS_VENDA = [
  { nome: "Linha Essential", subtipo: "linha" },
  { nome: "Linha Prestige", subtipo: "linha" },
  { nome: "Linha Clássica", subtipo: "linha" },
  { nome: "Grupo Padrão", subtipo: "linha" },
  { nome: "Campanha Natal", subtipo: "campanha" },
  { nome: "Campanha Dia das Mães", subtipo: "campanha" },
  { nome: "Coleção Verão", subtipo: "campanha" },
  { nome: "Coleção Noivas", subtipo: "campanha" },
];

const MATERIAIS = ["Ouro 18k", "Ouro 750", "Prata 925", "Ouro Rosé", "Ouro Branco", "Folheado"];
const FORNECEDORES = ["Fornecedor A", "Fornecedor B", "Fornecedor C", "Fornecedor D", "Fornecedor E"];
const NCMS = ["71131900", "71161000", "71179000", "91011900", "71031000"];

const ANOS = [2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026];

// --- Geração de SKUs ------------------------------------------------------
const N_SKUS = 600;
const skus = {};

for (let i = 0; i < N_SKUS; i++) {
  const grupo = pick(GRUPOS);
  const categoriaObj = CATEGORIAS.find((c) => c.nome === grupo.categoria);
  const material = pick(MATERIAIS);
  const classificacao = pick(CLASSIFICACOES);
  const skuCode = `${categoriaObj.cgrupo}${1000 + i}`;
  const peso = round2(rnd() * 20 + 1);
  const custoBase = round2(peso * int(180, 420) + int(30, 900));
  const margem = 1.6 + rnd() * 1.2;
  const vendaBase = round2(custoBase * margem);

  const primeiroAnoIdx = int(0, ANOS.length - 3);
  const anosAtivos = ANOS.slice(primeiroAnoIdx).filter(() => rnd() > 0.15);
  const anosComVenda = anosAtivos.filter(() => rnd() > 0.25);

  const lojasAtivas = LOJAS.filter(() => rnd() > 0.35);
  const lojasFinal = lojasAtivas.length ? lojasAtivas : [pick(LOJAS)];

  const por_ano = {};
  const por_loja = {};
  for (const l of lojasFinal) por_loja[l.codigo] = { qtd_total: 0, anos: [] };

  let qtdTotalVendida = 0;
  let receitaTotal = 0;
  const custoHistorico = [];

  for (const ano of anosComVenda) {
    const nVendasAno = int(1, 40);
    const variacaoPreco = 0.85 + rnd() * 0.5;
    const custoMedio = round2(custoBase * variacaoPreco);
    const vendaMedio = round2(vendaBase * variacaoPreco);
    const qtdAno = int(nVendasAno, nVendasAno + 15);
    const receitaAno = round2(qtdAno * vendaMedio);

    por_ano[ano] = {
      n_vendas: nVendasAno,
      qtd_vendida: qtdAno,
      custo_medio: custoMedio,
      venda_medio: vendaMedio,
      receita: receitaAno,
    };
    custoHistorico.push({ ano, custo_medio: custoMedio, venda_medio: vendaMedio, n_vendas: nVendasAno });

    qtdTotalVendida += qtdAno;
    receitaTotal += receitaAno;

    let restante = qtdAno;
    for (const l of lojasFinal) {
      const parte = l === lojasFinal[lojasFinal.length - 1] ? restante : int(0, Math.ceil(restante / lojasFinal.length));
      restante -= parte;
      por_loja[l.codigo].qtd_total += parte;
      if (parte > 0 && !por_loja[l.codigo].anos.includes(ano)) por_loja[l.codigo].anos.push(ano);
    }
  }

  skus[skuCode] = {
    sku: skuCode,
    status: anosComVenda.length ? "ativo" : "sem_movimento",
    flags: [],
    cadastro: {
      descricao: `${grupo.descricao_grupo} ${material} ${classificacao}`.trim(),
      grupo: grupo.codigo,
      descricao_grupo: grupo.descricao_grupo,
      categoria: categoriaObj.nome,
      subcategoria: material,
      classificacao,
      linha: [pick(LINHAS_VENDA).nome],
      peso,
      valor_custo_atual: custoBase,
      valor_venda_atual: vendaBase,
      identidade_fiscal: `${skuCode}-DEMO`,
      ncm: pick(NCMS),
      fornecedor: pick(FORNECEDORES),
    },
    historico: {
      anos_com_venda: anosComVenda,
      total_vendas: anosComVenda.reduce((s, a) => s + por_ano[a].n_vendas, 0),
      qtd_total_vendida: qtdTotalVendida,
      receita_total: round2(receitaTotal),
      lojas: lojasFinal.map((l) => l.codigo),
      custo_historico: custoHistorico,
    },
    por_ano,
    por_loja,
    in_basic: true,
    in_sales: anosComVenda.length > 0,
  };
}

const skuList = Object.values(skus);

// --- reference.json ---------------------------------------------------
const grupoCount = {};
const classificacaoCount = {};
const linhaCount = {};
for (const s of skuList) {
  const g = s.cadastro.grupo;
  grupoCount[g] = (grupoCount[g] || 0) + 1;
  const c = s.cadastro.classificacao;
  classificacaoCount[c] = (classificacaoCount[c] || 0) + 1;
  for (const l of s.cadastro.linha || []) linhaCount[l] = (linhaCount[l] || 0) + 1;
}

const reference = {
  lojas: LOJAS,
  grupos: GRUPOS.map((g) => ({ codigo: g.codigo, descricao_grupo: g.descricao_grupo })),
  categorias: CATEGORIAS,
  classificacoes: Object.entries(classificacaoCount).map(([nome, total_skus]) => ({ nome, total_skus })),
  grupos_venda: LINHAS_VENDA.map((l) => ({ nome: l.nome, subtipo: l.subtipo, total_skus: linhaCount[l.nome] || 0 })),
  anos: ANOS,
};

// --- aggregates.json ----------------------------------------------------
const receitaPorAno = {};
for (const ano of ANOS) receitaPorAno[ano] = 0;
for (const s of skuList) {
  for (const [ano, dados] of Object.entries(s.por_ano)) {
    receitaPorAno[ano] = round2((receitaPorAno[ano] || 0) + dados.receita);
  }
}

const lojaAgg = {};
for (const l of LOJAS) lojaAgg[l.codigo] = { qtd: 0, receita: 0, skus: new Set() };
for (const s of skuList) {
  for (const [codigo, dados] of Object.entries(s.por_loja)) {
    lojaAgg[codigo].qtd += dados.qtd_total;
    lojaAgg[codigo].skus.add(s.sku);
    const parteReceita = s.historico.receita_total * (dados.qtd_total / (s.historico.qtd_total_vendida || 1));
    lojaAgg[codigo].receita += parteReceita;
  }
}

const topLojas = LOJAS.map((l) => ({
  codigo: l.codigo,
  nome: l.nome,
  qtd: lojaAgg[l.codigo].qtd,
  receita_estimada: round2(lojaAgg[l.codigo].receita),
  skus: lojaAgg[l.codigo].skus.size,
})).sort((a, b) => b.receita_estimada - a.receita_estimada);

const grupoAgg = {};
for (const g of GRUPOS) grupoAgg[g.codigo] = { qtd: 0, receita: 0, skus: 0 };
for (const s of skuList) {
  const g = s.cadastro.grupo;
  grupoAgg[g].qtd += s.historico.qtd_total_vendida;
  grupoAgg[g].receita += s.historico.receita_total;
  grupoAgg[g].skus += 1;
}
const topGrupos = GRUPOS.map((g) => ({
  grupo: g.codigo,
  descricao_grupo: g.descricao_grupo,
  qtd: grupoAgg[g.codigo].qtd,
  receita: round2(grupoAgg[g.codigo].receita),
  skus: grupoAgg[g.codigo].skus,
})).sort((a, b) => b.receita - a.receita);

const receitaTotalHistorica = round2(Object.values(receitaPorAno).reduce((s, v) => s + v, 0));
const qtdTotalVendida = skuList.reduce((s, sk) => s + sk.historico.qtd_total_vendida, 0);

const aggregates = {
  gerado_em: new Date().toISOString(),
  core_path: "demo-data",
  totais: {
    skus: skuList.length,
    skus_com_cadastro: skuList.length,
    skus_com_venda: skuList.filter((s) => s.in_sales).length,
    skus_sem_venda: skuList.filter((s) => !s.in_sales).length,
    receita_total_historica: receitaTotalHistorica,
    qtd_total_vendida: qtdTotalVendida,
    n_lojas: LOJAS.length,
    n_grupos: GRUPOS.length,
    n_grupos_venda: LINHAS_VENDA.length,
    n_classificacoes: CLASSIFICACOES.length,
    anos: ANOS,
  },
  receita_por_ano: receitaPorAno,
  top_lojas: topLojas,
  top_grupos: topGrupos,
};

// --- estoque atual (imported/current-stock.json) -------------------------
const porSku = {};
let totalLinhas = 0;
let qtdTotalEstoque = 0;
const skusComEstoque = skuList.filter(() => rnd() > 0.3);
for (const s of skusComEstoque) {
  const porLoja = {};
  let total = 0;
  for (const l of LOJAS) {
    if (rnd() > 0.5) {
      const q = int(1, 8);
      porLoja[l.codigo] = q;
      total += q;
      totalLinhas += 1;
    }
  }
  if (total > 0) {
    porSku[s.sku] = { total, por_loja: porLoja };
    qtdTotalEstoque += total;
  }
}

const versao = "stock-20260101120000";
const currentStock = {
  fonte: "Estoque Atual Importado",
  importado_em: "2026-01-01T12:00:00.000Z",
  arquivo_origem: "estoque_demo.xlsx",
  versao,
  mapeamento: { sku: "SKU", loja: "loja", quantidade: "Quantidade" },
  totais: {
    linhas: totalLinhas,
    skus: Object.keys(porSku).length,
    qtd_total: qtdTotalEstoque,
    lojas: LOJAS.map((l) => l.codigo),
    skus_nao_encontrados: 0,
  },
  por_sku: porSku,
};

const importLog = [
  {
    versao,
    tipo: "estoque",
    arquivo: "estoque_demo.xlsx",
    importado_em: "2026-01-01T12:00:00.000Z",
    total_linhas: totalLinhas,
    skus_distintos: Object.keys(porSku).length,
    qtd_total: qtdTotalEstoque,
    skus_nao_encontrados: 0,
    lojas: LOJAS.map((l) => l.codigo),
    status: "ok",
    avisos: [],
  },
];

// --- grava tudo -----------------------------------------------------------
fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(path.join(DATA_DIR, "imported", "versions"), { recursive: true });

fs.writeFileSync(path.join(DATA_DIR, "skus.json"), JSON.stringify(skus));
fs.writeFileSync(path.join(DATA_DIR, "reference.json"), JSON.stringify(reference, null, 2));
fs.writeFileSync(path.join(DATA_DIR, "aggregates.json"), JSON.stringify(aggregates, null, 2));
fs.writeFileSync(path.join(DATA_DIR, "imported", "current-stock.json"), JSON.stringify(currentStock));
fs.writeFileSync(path.join(DATA_DIR, "imported", "import-log.json"), JSON.stringify(importLog, null, 2));
fs.writeFileSync(path.join(DATA_DIR, "imported", "versions", `${versao}.json`), JSON.stringify(currentStock));

console.log(`✓ Dataset sintético gerado em ${DATA_DIR}`);
console.log(`  ${skuList.length} SKUs, ${LOJAS.length} lojas, ${ANOS.length} anos (${ANOS[0]}–${ANOS[ANOS.length - 1]})`);
console.log(`  Receita total histórica sintética: R$ ${receitaTotalHistorica.toLocaleString("pt-BR")}`);
