// Análise operacional (Fase 2): cruza ESTOQUE ATUAL importado × HISTÓRICO de
// vendas do Core, em uma passada determinística. Cada função responde em uma
// chamada (o agente não precisa varrer loja por loja).
//
// Honestidade: vendas são ANUAIS (sem mês), histórico não garante futuro, e não
// há estoque mínimo/lead time — então recomendações saem com confiança/ressalva.

import { getCore, lojaNomeOf, normSku } from "./loadCore.js";
import { getStockEntries, stockOf, stockTotalOf } from "./currentStock.js";
import type { SkuProfile } from "./types.js";

const FONTE = "Query Engine" as const;
const SEM_ESTOQUE = {
  disponivel: false as const,
  fonte: FONTE,
  mensagem:
    "Estoque atual ainda não foi importado — esta análise cruza estoque com vendas. Importe um XLSX em 'Importar'.",
};
const RESSALVA_BASE =
  "Baseado em histórico de vendas anuais (sem mês/sazonalidade) e no último estoque importado. Histórico não garante venda futura.";

/** Resolve grupo por código ("03") ou nome ("ANEL"). */
function resolveGrupo(groupId: string): { skuIds: string[]; label: string } {
  const { porGrupo, porDescricaoGrupo } = getCore();
  const g = String(groupId || "").trim();
  if (porGrupo.has(g)) return { skuIds: porGrupo.get(g)!, label: g };
  const up = g.toUpperCase();
  if (porDescricaoGrupo.has(up)) return { skuIds: porDescricaoGrupo.get(up)!, label: up };
  return { skuIds: [], label: g };
}

function vendaNaLoja(s: SkuProfile, loja: string): number {
  return s.por_loja?.[loja]?.qtd_total || 0;
}
function melhorLojaHist(s: SkuProfile): { loja: string; qtd: number } | null {
  let best: string | null = null;
  let max = -1;
  for (const [lj, v] of Object.entries(s.por_loja || {})) {
    if ((v.qtd_total || 0) > max) {
      max = v.qtd_total || 0;
      best = lj;
    }
  }
  return best ? { loja: best, qtd: max } : null;
}
function ultimoAnoVenda(s: SkuProfile): number | null {
  const anos = s.historico?.anos_com_venda || [];
  return anos.length ? Math.max(...anos) : null;
}

// ==========================================================================
// 1) Sugestões de remanejamento entre lojas
// ==========================================================================
export function sugestoesRemanejamento(opts?: { limit?: number; grupo?: string }) {
  const stock = getStockEntries();
  if (!stock) return SEM_ESTOQUE;
  const { skus } = getCore();
  const limit = opts?.limit ?? 50;
  const filtro = opts?.grupo ? resolveGrupo(opts.grupo) : null;
  const filtroSet = filtro ? new Set(filtro.skuIds.map((id) => skus[id]?.sku)) : null;

  const cands: any[] = [];
  for (const [sku, e] of Object.entries(stock.por_sku)) {
    const s = skus[normSku(sku)];
    if (!s) continue;
    if (filtroSet && !filtroSet.has(s.sku)) continue;
    const best = melhorLojaHist(s);
    if (!best || best.qtd < 8) continue;
    for (const [lojaEst, qtd] of Object.entries(e.por_loja)) {
      if (lojaEst === "SEM_LOJA" || qtd < 1 || lojaEst === best.loja) continue;
      const vendaAqui = vendaNaLoja(s, lojaEst);
      const estNaMelhor = e.por_loja[best.loja] || 0;
      if (vendaAqui > 2 || estNaMelhor >= qtd) continue;
      let confianca: "alta" | "media" | "baixa" = "baixa";
      if (best.qtd >= 20 && vendaAqui === 0 && estNaMelhor === 0) confianca = "alta";
      else if (best.qtd >= 12 && vendaAqui <= 1) confianca = "media";
      cands.push({
        sku: s.sku,
        descricao: s.cadastro?.descricao ?? null,
        grupo: s.cadastro?.descricao_grupo ?? null,
        de: { codigo: lojaEst, nome: lojaNomeOf(lojaEst), estoque: qtd, venda_historica: vendaAqui },
        para: {
          codigo: best.loja,
          nome: lojaNomeOf(best.loja),
          venda_historica: best.qtd,
          estoque_atual: estNaMelhor,
        },
        confianca,
        motivo: `Parada em ${lojaNomeOf(lojaEst)} (vendeu ${vendaAqui}) e ${lojaNomeOf(
          best.loja
        )} vendeu ${best.qtd} historicamente com apenas ${estNaMelhor} em estoque.`,
      });
    }
  }
  const ordem: Record<string, number> = { alta: 0, media: 1, baixa: 2 };
  cands.sort(
    (a, b) => ordem[a.confianca] - ordem[b.confianca] || b.para.venda_historica - a.para.venda_historica
  );
  return {
    disponivel: true as const,
    fonte: FONTE,
    importado_em: stock.importado_em,
    total: cands.length,
    sugestoes: cands.slice(0, limit),
    ressalva: RESSALVA_BASE + " Remanejamento de joia tem custo/segurança — avalie caso a caso.",
  };
}

// ==========================================================================
// 2) O que repor numa loja (vendeu bem recente × estoque baixo)
// ==========================================================================
export function sugestaoReposicao(
  storeId: string,
  opts?: { limit?: number; janela_anos?: number }
) {
  const stock = getStockEntries();
  if (!stock) return SEM_ESTOQUE;
  const { porLoja, skus, anoAtual } = getCore();
  const loja = String(storeId).trim();
  const limit = opts?.limit ?? 20;
  const janela = opts?.janela_anos ?? 2;
  const corte = anoAtual - janela + 1; // ex.: 2025 e 2026

  const rows: any[] = [];
  for (const id of porLoja.get(loja) || []) {
    const s = skus[id];
    if (!s) continue;
    const v = s.por_loja?.[loja];
    if (!v) continue;
    const ultimo = v.anos?.length ? Math.max(...v.anos) : 0;
    if (ultimo < corte) continue; // não vendeu na janela recente
    const qtdHist = v.qtd_total || 0;
    if (qtdHist < 3) continue; // volume relevante
    const estLoja = stockOf(s.sku, loja);
    if (estLoja > 2) continue; // já tem estoque suficiente
    // estoque em outras lojas (para remanejamento como alternativa à compra)
    const outras = Object.entries(stock.por_sku[s.sku]?.por_loja || {})
      .filter(([lj, q]) => lj !== loja && lj !== "SEM_LOJA" && q > 0)
      .map(([lj, q]) => ({ codigo: lj, nome: lojaNomeOf(lj), qtd: q }));
    let prioridade: "critico" | "urgente" | "atencao" = "atencao";
    if (estLoja === 0 && qtdHist >= 10) prioridade = "critico";
    else if (estLoja === 0 || qtdHist >= 15) prioridade = "urgente";
    rows.push({
      sku: s.sku,
      descricao: s.cadastro?.descricao ?? null,
      venda_historica_loja: qtdHist,
      ultimo_ano_loja: ultimo,
      estoque_atual_loja: estLoja,
      estoque_outras_lojas: outras,
      prioridade,
    });
  }
  const ordem: Record<string, number> = { critico: 0, urgente: 1, atencao: 2 };
  rows.sort(
    (a, b) => ordem[a.prioridade] - ordem[b.prioridade] || b.venda_historica_loja - a.venda_historica_loja
  );
  return {
    disponivel: true as const,
    fonte: FONTE,
    loja: { codigo: loja, nome: lojaNomeOf(loja) },
    importado_em: stock.importado_em,
    janela_anos: janela,
    total: rows.length,
    resultados: rows.slice(0, limit),
    ressalva: RESSALVA_BASE,
  };
}

// ==========================================================================
// 3) Peças com estoque na loja A mas não na loja B (com potencial em B)
// ==========================================================================
export function pecasEmLojaSemEmOutra(
  de: string,
  para: string,
  opts?: { limit?: number; so_com_potencial?: boolean }
) {
  const stock = getStockEntries();
  if (!stock) return SEM_ESTOQUE;
  const { skus } = getCore();
  const lojaDe = String(de).trim();
  const lojaPara = String(para).trim();
  const limit = opts?.limit ?? 30;

  const rows: any[] = [];
  for (const [sku, e] of Object.entries(stock.por_sku)) {
    const estDe = e.por_loja[lojaDe] || 0;
    const estPara = e.por_loja[lojaPara] || 0;
    if (estDe < 1 || estPara > 0) continue; // tem em A e não tem em B
    const s = skus[normSku(sku)];
    if (!s) continue;
    const vendaPara = vendaNaLoja(s, lojaPara);
    if (opts?.so_com_potencial && vendaPara <= 0) continue;
    rows.push({
      sku: s.sku,
      descricao: s.cadastro?.descricao ?? null,
      estoque_em_de: estDe,
      venda_historica_em_para: vendaPara,
      vendeu_em_para: vendaPara > 0,
    });
  }
  rows.sort((a, b) => b.venda_historica_em_para - a.venda_historica_em_para);
  return {
    disponivel: true as const,
    fonte: FONTE,
    de: { codigo: lojaDe, nome: lojaNomeOf(lojaDe) },
    para: { codigo: lojaPara, nome: lojaNomeOf(lojaPara) },
    importado_em: stock.importado_em,
    total: rows.length,
    resultados: rows.slice(0, limit),
    ressalva: RESSALVA_BASE,
  };
}

// ==========================================================================
// 4) Top SKUs de um grupo (agrega todas as lojas ou um subconjunto)
// ==========================================================================
export function topSkusDoGrupo(
  grupo: string,
  opts?: { lojas?: string[]; limit?: number }
) {
  const { skus } = getCore();
  const { skuIds, label } = resolveGrupo(grupo);
  if (!skuIds.length)
    return { fonte: FONTE, encontrado: false as const, grupo, mensagem: `Grupo "${grupo}" não encontrado.` };
  const limit = opts?.limit ?? 5;
  const lojas = opts?.lojas?.length ? opts.lojas.map((l) => String(l).trim()) : null;

  const rows = skuIds
    .map((id) => skus[id])
    .filter(Boolean)
    .map((s) => {
      const qtd = lojas
        ? lojas.reduce((acc, l) => acc + (s.por_loja?.[l]?.qtd_total || 0), 0)
        : s.historico?.qtd_total_vendida || 0;
      return {
        sku: s.sku,
        descricao: s.cadastro?.descricao ?? null,
        qtd_vendida: qtd,
        receita_total: s.historico?.receita_total || 0,
        estoque_atual_total: stockTotalOf(s.sku),
      };
    })
    .filter((r) => r.qtd_vendida > 0)
    .sort((a, b) => b.qtd_vendida - a.qtd_vendida)
    .slice(0, limit);

  return {
    fonte: FONTE,
    encontrado: true as const,
    grupo: label,
    escopo: lojas ? lojas.map((l) => lojaNomeOf(l)) : "todas as lojas",
    resultados: rows,
  };
}

// ==========================================================================
// 5) Risco de ruptura: vendeu bem recente × estoque baixo/zero
// ==========================================================================
export function riscoRuptura(opts?: { loja?: string; limit?: number; janela_anos?: number }) {
  const stock = getStockEntries();
  if (!stock) return SEM_ESTOQUE;
  const { skus, porLoja, anoAtual } = getCore();
  const limit = opts?.limit ?? 30;
  const janela = opts?.janela_anos ?? 2;
  const corte = anoAtual - janela + 1;
  const loja = opts?.loja ? String(opts.loja).trim() : null;

  const ids = loja ? porLoja.get(loja) || [] : Object.keys(skus);
  const rows: any[] = [];
  for (const id of ids) {
    const s = skus[id];
    if (!s) continue;
    const ultimo = ultimoAnoVenda(s);
    if (!ultimo || ultimo < corte) continue; // sem venda recente
    const vendaRef = loja ? vendaNaLoja(s, loja) : s.historico?.qtd_total_vendida || 0;
    if (vendaRef < 5) continue; // precisa ter giro relevante
    const est = loja ? stockOf(s.sku, loja) : stockTotalOf(s.sku);
    if (est > 2) continue; // estoque ainda confortável
    rows.push({
      sku: s.sku,
      descricao: s.cadastro?.descricao ?? null,
      venda_historica: vendaRef,
      ultimo_ano_venda: ultimo,
      estoque_atual: est,
      risco: est === 0 ? "alto" : "medio",
    });
  }
  rows.sort((a, b) => (a.estoque_atual - b.estoque_atual) || b.venda_historica - a.venda_historica);
  return {
    disponivel: true as const,
    fonte: FONTE,
    escopo: loja ? lojaNomeOf(loja) : "todas as lojas",
    importado_em: stock.importado_em,
    total: rows.length,
    resultados: rows.slice(0, limit),
    ressalva:
      RESSALVA_BASE +
      " Sem estoque mínimo/lead time na fonte, este é um indicador heurístico (confiança limitada).",
  };
}

// ==========================================================================
// 6) Dead stock: tem estoque mas NÃO vende há tempo
// ==========================================================================
export function deadStock(opts?: { limit?: number; anos_parado?: number }) {
  const stock = getStockEntries();
  if (!stock) return SEM_ESTOQUE;
  const { skus, anoAtual } = getCore();
  const limit = opts?.limit ?? 30;
  const anosParado = opts?.anos_parado ?? 2;
  const corte = anoAtual - anosParado; // ex.: último ano de venda <= 2024

  const rows: any[] = [];
  for (const [sku, e] of Object.entries(stock.por_sku)) {
    if (e.total < 1) continue;
    const s = skus[normSku(sku)];
    if (!s) continue;
    const ultimo = ultimoAnoVenda(s);
    if (ultimo && ultimo > corte) continue; // ainda vendeu recentemente
    rows.push({
      sku: s.sku,
      descricao: s.cadastro?.descricao ?? null,
      estoque_atual_total: e.total,
      ultimo_ano_venda: ultimo,
      por_loja: Object.entries(e.por_loja)
        .filter(([lj, q]) => lj !== "SEM_LOJA" && q > 0)
        .map(([lj, q]) => ({ codigo: lj, nome: lojaNomeOf(lj), qtd: q })),
    });
  }
  rows.sort((a, b) => b.estoque_atual_total - a.estoque_atual_total);
  return {
    disponivel: true as const,
    fonte: FONTE,
    importado_em: stock.importado_em,
    total: rows.length,
    resultados: rows.slice(0, limit),
    ressalva: RESSALVA_BASE + " 'Parada' considera o último ano de venda registrado.",
  };
}

// ==========================================================================
// 7) Top de um grupo numa loja, com janela de anos
// ==========================================================================
export function topGrupoLoja(
  grupo: string,
  storeId: string,
  opts?: { de?: number; ate?: number; limit?: number }
) {
  const { skus } = getCore();
  const { skuIds, label } = resolveGrupo(grupo);
  if (!skuIds.length)
    return { fonte: FONTE, encontrado: false as const, grupo, mensagem: `Grupo "${grupo}" não encontrado.` };
  const loja = String(storeId).trim();
  const limit = opts?.limit ?? 10;
  const de = opts?.de;
  const ate = opts?.ate;

  const rows = skuIds
    .map((id) => skus[id])
    .filter(Boolean)
    .map((s) => {
      const v = s.por_loja?.[loja];
      if (!v) return null;
      const anos = (v.anos || []).filter(
        (a) => (de == null || a >= de) && (ate == null || a <= ate)
      );
      if (!anos.length) return null; // não vendeu na janela nessa loja
      return {
        sku: s.sku,
        descricao: s.cadastro?.descricao ?? null,
        qtd_na_loja: v.qtd_total || 0,
        anos_na_loja: anos.sort((a, b) => a - b),
        estoque_atual_loja: stockOf(s.sku, loja),
      };
    })
    .filter(Boolean) as any[];
  rows.sort((a, b) => b.qtd_na_loja - a.qtd_na_loja);

  return {
    fonte: FONTE,
    encontrado: true as const,
    grupo: label,
    loja: { codigo: loja, nome: lojaNomeOf(loja) },
    janela: de || ate ? { de: de ?? null, ate: ate ?? null } : "todo o histórico",
    resultados: rows.slice(0, limit),
    nota: "Quantidade por loja é o total histórico; o filtro de anos seleciona quem vendeu na janela (a fonte não tem qtd por loja por ano).",
  };
}
