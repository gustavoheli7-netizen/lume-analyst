// Análises derivadas determinísticas: giro, tendência ("vendeu e parou",
// "retomada", "queda"), e janelas de venda. Tudo recalculável a partir do índice.

import { getCore } from "./loadCore.js";
import type { Giro, SkuProfile, Tendencia } from "./types.js";

/** Quantidade vendida em um ano (0 se não houver). */
export function qtdNoAno(s: SkuProfile, ano: number): number {
  return s.por_ano?.[String(ano)]?.qtd_vendida || 0;
}

/** Receita em um ano (0 se não houver). */
export function receitaNoAno(s: SkuProfile, ano: number): number {
  return s.por_ano?.[String(ano)]?.receita || 0;
}

/** Soma de quantidade num intervalo [de, ate]. */
export function qtdNoIntervalo(s: SkuProfile, de: number, ate: number): number {
  let total = 0;
  for (let a = de; a <= ate; a++) total += qtdNoAno(s, a);
  return total;
}

/**
 * Classificação de giro a partir do histórico.
 * Sem posição de estoque na fonte, "giro" = intensidade/recência de venda.
 */
export function classifyGiro(s: SkuProfile): Giro {
  const { anoAtual } = getCore();
  const anos = s.historico?.anos_com_venda || [];
  if (!anos.length || s.historico.total_vendas === 0) return "sem_historico";

  const ultimo = Math.max(...anos);
  const semVendaRecente = anoAtual - ultimo;
  if (semVendaRecente >= 3) return "possivel_parada";

  // média anual de unidades nos últimos 3 anos com dado
  const total = s.historico.qtd_total_vendida || 0;
  const span = Math.max(1, anoAtual - Math.min(...anos) + 1);
  const mediaAnual = total / span;

  if (semVendaRecente >= 2) return "baixo";
  if (mediaAnual >= 4) return "alto";
  if (mediaAnual >= 1.2) return "medio";
  return "baixo";
}

const GIRO_LABEL: Record<Giro, string> = {
  alto: "Giro alto",
  medio: "Giro médio",
  baixo: "Giro baixo",
  sem_historico: "Sem histórico de vendas",
  possivel_parada: "Possível peça parada",
};
export function giroLabel(g: Giro): string {
  return GIRO_LABEL[g];
}

/**
 * Detecta o padrão temporal de venda.
 * Janela recente = últimos 2 anos; janela anterior = 2 anos antes disso.
 */
export function classifyTendencia(s: SkuProfile): Tendencia {
  const { anoAtual } = getCore();
  const anos = (s.historico?.anos_com_venda || []).slice().sort((a, b) => a - b);

  if (!anos.length || s.historico.total_vendas === 0) {
    return {
      tipo: "sem_historico",
      descricao: "Sem histórico de vendas registrado.",
      ultimo_ano_venda: null,
      primeiro_ano_venda: null,
      anos_sem_venda_recentes: 0,
    };
  }

  const primeiro = anos[0];
  const ultimo = anos[anos.length - 1];
  const semVendaRecente = anoAtual - ultimo;

  // detecta retomada: houve um intervalo de >=2 anos sem venda e voltou a vender
  let maiorGap = 0;
  for (let i = 1; i < anos.length; i++) {
    const gap = anos[i] - anos[i - 1] - 1;
    if (gap > maiorGap) maiorGap = gap;
  }
  const voltouRecentemente = semVendaRecente <= 1;

  // janelas de quantidade
  const recente = qtdNoIntervalo(s, anoAtual - 1, anoAtual);
  const anterior = qtdNoIntervalo(s, anoAtual - 3, anoAtual - 2);

  if (semVendaRecente >= 2) {
    return {
      tipo: "vendeu_e_parou",
      descricao: `Vendia até ${ultimo} e não registra venda há ${semVendaRecente} ano(s).`,
      ultimo_ano_venda: ultimo,
      primeiro_ano_venda: primeiro,
      anos_sem_venda_recentes: semVendaRecente,
    };
  }

  if (maiorGap >= 2 && voltouRecentemente) {
    return {
      tipo: "retomada",
      descricao: `Teve um período sem venda (gap de ${maiorGap} ano(s)) e voltou a vender recentemente (último em ${ultimo}).`,
      ultimo_ano_venda: ultimo,
      primeiro_ano_venda: primeiro,
      anos_sem_venda_recentes: semVendaRecente,
    };
  }

  if (anterior > 0 && recente < anterior * 0.6) {
    return {
      tipo: "queda",
      descricao: `Queda recente: ${recente} un. nos últimos 2 anos vs ${anterior} un. no período anterior.`,
      ultimo_ano_venda: ultimo,
      primeiro_ano_venda: primeiro,
      anos_sem_venda_recentes: semVendaRecente,
    };
  }

  if (recente > anterior * 1.2) {
    return {
      tipo: "crescimento",
      descricao: `Crescimento recente: ${recente} un. nos últimos 2 anos vs ${anterior} un. no período anterior.`,
      ultimo_ano_venda: ultimo,
      primeiro_ano_venda: primeiro,
      anos_sem_venda_recentes: semVendaRecente,
    };
  }

  return {
    tipo: "estavel",
    descricao: `Venda relativamente estável; último registro em ${ultimo}.`,
    ultimo_ano_venda: ultimo,
    primeiro_ano_venda: primeiro,
    anos_sem_venda_recentes: semVendaRecente,
  };
}

/** Contadores para o dashboard: peças com queda, retomada e paradas. */
let _trendCounts: {
  queda: number;
  retomada: number;
  paradas: number;
  crescimento: number;
} | null = null;

export function dashboardTrendCounts() {
  if (_trendCounts) return _trendCounts;
  const { skuList } = getCore();
  let queda = 0,
    retomada = 0,
    paradas = 0,
    crescimento = 0;
  for (const s of skuList) {
    const t = classifyTendencia(s);
    if (t.tipo === "queda") queda++;
    else if (t.tipo === "retomada") retomada++;
    else if (t.tipo === "vendeu_e_parou") paradas++;
    else if (t.tipo === "crescimento") crescimento++;
  }
  _trendCounts = { queda, retomada, paradas, crescimento };
  return _trendCounts;
}
