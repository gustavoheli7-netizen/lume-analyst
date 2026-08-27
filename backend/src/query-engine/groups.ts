// Desempenho de grupo e comparação de grupo entre anos.

import { getCore } from "./loadCore.js";
import type { SkuProfile } from "./types.js";

/** Resolve um grupo por código ("03") ou por nome ("ANEL"). */
function resolveGrupo(groupId: string): { skuIds: string[]; label: string } {
  const { porGrupo, porDescricaoGrupo } = getCore();
  const g = String(groupId).trim();
  if (porGrupo.has(g)) return { skuIds: porGrupo.get(g)!, label: g };
  const up = g.toUpperCase();
  if (porDescricaoGrupo.has(up))
    return { skuIds: porDescricaoGrupo.get(up)!, label: up };
  return { skuIds: [], label: g };
}

export function getGroupPerformance(
  groupId: string,
  filters?: { de?: number; ate?: number }
) {
  const { skus, reference } = getCore();
  const { skuIds, label } = resolveGrupo(groupId);
  if (!skuIds.length) {
    return {
      fonte: "Query Engine" as const,
      encontrado: false,
      grupo: groupId,
      mensagem: `Grupo "${groupId}" não encontrado no cadastro.`,
    };
  }
  const de = filters?.de ?? Math.min(...reference.anos);
  const ate = filters?.ate ?? Math.max(...reference.anos);

  let receita = 0;
  let qtd = 0;
  const porAno: Record<number, { qtd: number; receita: number }> = {};
  for (let a = de; a <= ate; a++) porAno[a] = { qtd: 0, receita: 0 };

  const membros = skuIds.map((id) => skus[id]).filter(Boolean) as SkuProfile[];
  for (const s of membros) {
    for (let a = de; a <= ate; a++) {
      const v = s.por_ano?.[String(a)];
      if (v) {
        porAno[a].qtd += v.qtd_vendida || 0;
        porAno[a].receita += v.receita || 0;
        qtd += v.qtd_vendida || 0;
        receita += v.receita || 0;
      }
    }
  }

  const descricao_grupo = membros[0]?.cadastro?.descricao_grupo || label;

  return {
    fonte: "Query Engine" as const,
    encontrado: true,
    grupo: label,
    descricao_grupo,
    n_skus: membros.length,
    periodo: { de, ate },
    qtd_total: Math.round(qtd * 100) / 100,
    receita_total: Math.round(receita * 100) / 100,
    por_ano: Object.entries(porAno).map(([ano, v]) => ({
      ano: Number(ano),
      qtd: Math.round(v.qtd * 100) / 100,
      receita: Math.round(v.receita * 100) / 100,
    })),
  };
}

/** Compara um grupo entre dois (ou mais) anos, com variação. */
export function compareGroupAcrossYears(groupId: string, years: number[]) {
  const perf = getGroupPerformance(groupId, {
    de: Math.min(...years),
    ate: Math.max(...years),
  });
  if (!perf.encontrado) return perf;
  const byYear = new Map(perf.por_ano!.map((p) => [p.ano, p]));
  const pontos = years.map((y) => ({
    ano: y,
    qtd: byYear.get(y)?.qtd || 0,
    receita: byYear.get(y)?.receita || 0,
  }));
  const variacoes = [];
  for (let i = 1; i < pontos.length; i++) {
    const a = pontos[i - 1];
    const b = pontos[i];
    variacoes.push({
      de: a.ano,
      para: b.ano,
      var_qtd_pct:
        a.qtd > 0 ? Math.round(((b.qtd - a.qtd) / a.qtd) * 1000) / 10 : null,
      var_receita_pct:
        a.receita > 0
          ? Math.round(((b.receita - a.receita) / a.receita) * 1000) / 10
          : null,
    });
  }
  return {
    fonte: "Query Engine" as const,
    encontrado: true,
    grupo: perf.grupo,
    descricao_grupo: perf.descricao_grupo,
    n_skus: perf.n_skus,
    pontos,
    variacoes,
  };
}

/** Crescimento/queda de TODOS os grupos entre dois anos (para o dashboard/comparativos). */
export function groupsGrowthBetween(de: number, ate: number) {
  const { porGrupo, skus } = getCore();
  const rows = [];
  for (const [grupo, ids] of porGrupo.entries()) {
    let qDe = 0,
      qAte = 0,
      rDe = 0,
      rAte = 0;
    let descricao_grupo = grupo;
    for (const id of ids) {
      const s = skus[id];
      if (!s) continue;
      descricao_grupo = s.cadastro?.descricao_grupo || grupo;
      const vDe = s.por_ano?.[String(de)];
      const vAte = s.por_ano?.[String(ate)];
      if (vDe) {
        qDe += vDe.qtd_vendida || 0;
        rDe += vDe.receita || 0;
      }
      if (vAte) {
        qAte += vAte.qtd_vendida || 0;
        rAte += vAte.receita || 0;
      }
    }
    rows.push({
      grupo,
      descricao_grupo,
      n_skus: ids.length,
      qtd_de: Math.round(qDe),
      qtd_ate: Math.round(qAte),
      receita_de: Math.round(rDe),
      receita_ate: Math.round(rAte),
      var_receita_pct:
        rDe > 0 ? Math.round(((rAte - rDe) / rDe) * 1000) / 10 : null,
    });
  }
  rows.sort((a, b) => (b.var_receita_pct ?? -999) - (a.var_receita_pct ?? -999));
  return {
    fonte: "Query Engine" as const,
    de,
    ate,
    grupos: rows.filter((r) => r.grupo !== "dados_ausentes"),
  };
}
