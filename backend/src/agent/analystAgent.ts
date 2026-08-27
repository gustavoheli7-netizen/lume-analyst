// Lume Analyst — orquestrador do agente.
// Escolhe o provedor (GPT/Claude). Se não houver API key ou ocorrer erro,
// cai no MODO LOCAL determinístico, que responde direto pelo Query Engine
// (sem inventar dados). Assim o chat funciona mesmo sem chave configurada.

import { getConfig, type Provider } from "../config.js";
import {
  runOpenAI,
  runAnthropic,
  BUDGET_PADRAO,
  BUDGET_PROFUNDO,
  type AgentResult,
  type ChatTurn,
} from "./provider.js";
import * as QE from "../query-engine/index.js";

export interface AskInput {
  message: string;
  history?: ChatTurn[];
  provider?: Provider; // override do default
  model?: string; // override do modelo (por mensagem)
  aprofundar?: boolean; // usuário confirmou o custo maior -> orçamento ampliado
}

export async function ask(input: AskInput): Promise<AgentResult> {
  const cfg = getConfig();
  const provider = input.provider || cfg.default_provider;
  const history = input.history || [];
  const model = input.model;
  const budget = input.aprofundar ? BUDGET_PROFUNDO : BUDGET_PADRAO;

  const hasKey =
    provider === "openai" ? !!cfg.openai.api_key : !!cfg.anthropic.api_key;

  if (!hasKey) {
    return localAnswer(input.message, "sem_api_key");
  }

  try {
    if (provider === "openai")
      return await runOpenAI(input.message, history, cfg, model, budget);
    return await runAnthropic(input.message, history, cfg, model, budget);
  } catch (e: any) {
    const local = localAnswer(input.message, "erro_provedor");
    local.reply =
      `> ⚠️ Não foi possível usar o provedor **${provider}** (${
        e?.message || "erro"
      }). Respondendo em **modo local** (consulta direta ao Query Engine).\n\n` +
      local.reply;
    return local;
  }
}

// ==========================================================================
// MODO LOCAL — interpretador de intenção determinístico
// ==========================================================================

const SKU_RE = /\b([A-Z]{1,3}\d[A-Z0-9]{2,9}|\d{3,4}[A-Z]{2,6})\b/i;

function extractSku(msg: string): string | null {
  const m = msg.match(SKU_RE);
  return m ? m[1].toUpperCase() : null;
}

function extractYears(msg: string): number[] {
  const anos = (msg.match(/\b(20\d{2})\b/g) || []).map(Number);
  return [...new Set(anos)].sort((a, b) => a - b);
}

function extractGroup(msg: string): string | null {
  const { reference } = QE.getCore();
  const upper = msg.toUpperCase();
  // procura o nome de grupo mais longo contido na mensagem (evita falsos curtos)
  const matches = reference.grupos
    .map((g) => g.descricao_grupo)
    .filter((nome) => nome && nome.length >= 3 && upper.includes(nome))
    .sort((a, b) => b.length - a.length);
  if (matches.length) return matches[0];
  // singular comum: "anéis" -> ANEL, "aneis" -> ANEL
  const SINON: Record<string, string> = {
    "ANEIS": "ANEL",
    "ANÉIS": "ANEL",
    "BRINCOS": "BRINCO",
    "COLARES": "COLAR",
    "PULSEIRAS": "PULSEIRA",
    "PINGENTES": "PINGENTE",
    "ALIANCAS": "ALIANCA DE OURO",
    "ALIANÇAS": "ALIANCA DE OURO",
  };
  for (const [k, v] of Object.entries(SINON))
    if (upper.includes(k)) return v;
  return null;
}

function extractStores(msg: string): string[] {
  const { reference } = QE.getCore();
  const lower = msg.toLowerCase();
  const out: string[] = [];
  for (const l of reference.lojas) {
    if (lower.includes(l.nome.toLowerCase())) out.push(l.codigo);
  }
  // também aceita códigos diretos
  for (const code of msg.match(/\b10[2-8]\b/g) || []) out.push(code);
  return [...new Set(out)];
}

function brl(n: number | null | undefined): string {
  if (n == null) return "—";
  return n.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    maximumFractionDigits: 0,
  });
}

const LOCAL_NOTE =
  "\n\n_Modo local (determinístico). Configure uma API Key de GPT ou Claude em **Configurações** para respostas em linguagem natural mais ricas. Fonte: Query Engine._";

function localAnswer(message: string, motivo: string): AgentResult {
  const msg = message || "";
  const lower = msg.toLowerCase();
  const tools_used: { name: string; args: any }[] = [];
  let reply = "";

  const sku = extractSku(msg);
  const years = extractYears(msg);
  const stores = extractStores(msg);
  const grupo = sku ? null : extractGroup(msg);

  const wantsStock =
    /estoque|quanto tem|tem em|dispon[ií]vel|onde (tem|est[áa])|saldo/i.test(msg);
  const wantsBestStore =
    /(melhor|qual)\s+loja|ir para|mandar para|enviar para|remanej/i.test(msg);
  const wantsCompare = /compar|versus|\bvs\b|entre /i.test(msg);
  const wantsStopped = /parou|pararam|vendia.*(parou|caiu)|deixaram de vender/i.test(
    msg
  );
  const wantsDashboard =
    /resumo|dashboard|vis[aã]o geral|panorama|total de|quantos? (skus|pe[çc]as|lojas)/i.test(
      msg
    );
  const wantsGroupGrowth =
    /(cresc|queda|caiu|aumentou).*(grupo|grupos)|grupos? que (cresc|caiu)/i.test(
      msg
    );

  try {
    if (sku && wantsStock && !wantsBestStore) {
      const r = QE.getCurrentStockBySku(sku);
      tools_used.push({ name: "estoque_atual_peca", args: { sku } });
      reply = renderStock(r);
    } else if (sku && wantsBestStore) {
      const r = QE.getBestStoreForSku(sku);
      const est = QE.getCurrentStockBySku(sku);
      tools_used.push({ name: "melhor_loja_para_peca", args: { sku } });
      if (est.disponivel)
        tools_used.push({ name: "estoque_atual_peca", args: { sku } });
      reply = renderBestStore(r) + renderStockNote(est);
    } else if (sku && wantsCompare) {
      const r = QE.compareSkuAcrossStores(
        sku,
        stores.length ? stores : undefined,
        years.length ? years : undefined
      );
      tools_used.push({ name: "comparar_peca_entre_lojas", args: { sku, stores, years } });
      reply = renderCompareStores(r);
    } else if (sku) {
      const r = QE.getSkuProfile(sku);
      tools_used.push({ name: "ficha_peca", args: { sku } });
      reply = renderFicha(r);
    } else if (grupo && wantsCompare && stores.length) {
      const r = QE.compareGroupAcrossStores({ grupo, stores });
      tools_used.push({ name: "comparar_grupo_entre_lojas", args: { grupo, stores } });
      reply = renderGroupStores(r);
    } else if (grupo && years.length >= 2) {
      const r = QE.compareGroupAcrossYears(grupo, years);
      tools_used.push({ name: "comparar_grupo_entre_anos", args: { grupo, years } });
      reply = renderGroupYears(r);
    } else if (grupo && wantsCompare) {
      const r = QE.compareGroupAcrossStores({ grupo });
      tools_used.push({ name: "comparar_grupo_entre_lojas", args: { grupo } });
      reply = renderGroupStores(r);
    } else if (grupo) {
      const r = QE.getGroupPerformance(grupo, {
        de: years[0],
        ate: years[years.length - 1],
      });
      tools_used.push({ name: "desempenho_grupo", args: { grupo } });
      reply = renderGroupPerf(r);
    } else if (wantsGroupGrowth && years.length >= 1) {
      const de = years[0];
      const ate = years[years.length - 1] !== de ? years[years.length - 1] : de + 1;
      const r = QE.groupsGrowthBetween(de, ate);
      tools_used.push({ name: "grupos_crescimento_entre_anos", args: { de, ate } });
      reply = renderGroupGrowth(r);
    } else if (wantsStopped) {
      const r = QE.getProductsThatSoldUntilThenStopped({
        ano_corte: years.length ? years[years.length - 1] : undefined,
        limit: 15,
      });
      tools_used.push({ name: "pecas_que_pararam", args: {} });
      reply = renderStopped(r);
    } else if (wantsStock) {
      const r = QE.getCurrentStockSummary();
      tools_used.push({ name: "resumo_estoque_atual", args: {} });
      reply = renderStockSummary(r);
    } else if (wantsDashboard) {
      const r = QE.getDashboardSummary();
      tools_used.push({ name: "resumo_dashboard", args: {} });
      reply = renderDashboard(r);
    } else {
      // fallback: tenta busca textual
      const r = QE.searchProducts(msg.trim(), 10);
      tools_used.push({ name: "buscar_produto", args: { query: msg.trim() } });
      reply =
        r.resultados.length > 0
          ? renderSearch(r)
          : "Não identifiquei um SKU ou intenção clara. Você pode:\n\n" +
            "- Informar um **SKU** (ex.: `A0006BT`) para ver a ficha;\n" +
            "- Perguntar **a melhor loja** para um SKU;\n" +
            "- **Comparar** um SKU entre lojas;\n" +
            "- Pedir o **resumo geral** do negócio.";
    }
  } catch (e: any) {
    reply = `Erro ao consultar o Query Engine: ${e?.message || String(e)}`;
  }

  return {
    reply: reply + LOCAL_NOTE,
    provider: "local",
    model: motivo === "sem_api_key" ? "modo-local" : "modo-local-fallback",
    tools_used,
    fonte: "Query Engine",
  };
}

// ---- renderizadores Markdown ----

function renderFicha(r: ReturnType<typeof QE.getSkuProfile>): string {
  if (!r.encontrado) return `❌ ${r.mensagem}`;
  const f = r.ficha!;
  const h = r.historico!;
  const st = r.status!;
  const lojas = h.lojas.map((l) => `${l.nome} (${l.codigo})`).join(", ") || "—";
  return [
    `## 💍 ${f.sku} — ${f.descricao || "sem descrição"}`,
    "",
    `**Grupo:** ${f.descricao_grupo || "—"} · **Categoria:** ${
      f.categoria || "—"
    } · **Classificação:** ${f.classificacao || "—"}`,
    f.linha.length ? `**Linha:** ${f.linha.join(", ")}` : "",
    `**Peso:** ${f.peso ?? "—"} · **NCM:** ${f.ncm || "—"} · **Fornecedor:** ${f.fornecedor}`,
    `**Custo atual:** ${brl(f.valor_custo_atual)} · **Venda atual:** ${brl(
      f.valor_venda_atual
    )}`,
    "",
    `### 📈 Histórico`,
    `- **Receita histórica:** ${brl(h.receita_total)}`,
    `- **Qtd vendida:** ${h.qtd_total_vendida} un. em ${h.total_vendas} venda(s)`,
    `- **Anos com venda:** ${h.anos_com_venda.join(", ") || "—"}`,
    `- **Ano de maior venda:** ${h.ano_maior_venda ?? "—"}`,
    `- **Lojas:** ${lojas}`,
    "",
    `### 🎯 Status`,
    `- **Giro:** ${st.giro_label}`,
    `- **Tendência:** ${st.tendencia.descricao}`,
    !st.in_basic
      ? `- ⚠️ Sem cadastro completo no Basic (alguns atributos podem faltar).`
      : "",
    renderStockNote(r.estoque_atual),
  ]
    .filter(Boolean)
    .join("\n");
}

// Bloco de estoque atual reaproveitado por ficha e recomendação de loja.
function renderStockNote(e?: ReturnType<typeof QE.getCurrentStockBySku>): string {
  if (!e) return "";
  if (!e.disponivel)
    return `\n> 📦 Estoque atual **não importado** — análise apenas com base no histórico. (Importe um XLSX em "Importar".)`;
  if (!e.total)
    return `\n> 📦 **Estoque atual:** sem unidades desta peça no último estoque importado.`;
  const lojas = (e.por_loja || [])
    .map((l) => `${l.nome} (${l.qtd})`)
    .join(" · ");
  return `\n> 📦 **Estoque atual:** ${e.total} un. — ${lojas} _(Fonte: Estoque Atual Importado)_`;
}

function renderStock(e: ReturnType<typeof QE.getCurrentStockBySku>): string {
  if (!e.disponivel)
    return `## 📦 Estoque atual de ${e.sku}\n\n> ⚠️ ${e.mensagem}`;
  if (!e.total)
    return `## 📦 Estoque atual de ${e.sku}\n\nSem unidades desta peça no estoque importado em ${new Date(
      e.importado_em!
    ).toLocaleDateString("pt-BR")}.`;
  const rows = (e.por_loja || [])
    .map((l) => `| ${l.nome} (${l.codigo}) | ${l.qtd} |`)
    .join("\n");
  return [
    `## 📦 Estoque atual de ${e.sku}`,
    `**Total:** ${e.total} un. · importado em ${new Date(
      e.importado_em!
    ).toLocaleDateString("pt-BR")}`,
    "",
    `| Loja | Qtd |`,
    `|------|-----|`,
    rows,
    "",
    `_Fonte: Estoque Atual Importado._`,
  ].join("\n");
}

function renderStockSummary(
  r: ReturnType<typeof QE.getCurrentStockSummary>
): string {
  if (!r.disponivel) return `## 📦 Estoque atual\n\n> ⚠️ ${r.mensagem}`;
  const rows = (r.por_loja || [])
    .map((l) => `| ${l.nome} (${l.codigo}) | ${l.qtd} | ${l.skus} |`)
    .join("\n");
  return [
    `## 📦 Estoque atual (resumo)`,
    `**${r.qtd_total} un.** em **${r.skus_distintos}** SKUs · importado em ${new Date(
      r.importado_em!
    ).toLocaleDateString("pt-BR")} (${r.arquivo_origem})`,
    r.skus_nao_encontrados
      ? `> ⚠️ ${r.skus_nao_encontrados} SKU(s) do arquivo não existem no Core e foram ignorados.`
      : "",
    "",
    `| Loja | Qtd | SKUs |`,
    `|------|-----|------|`,
    rows,
    "",
    `_Fonte: Estoque Atual Importado._`,
  ]
    .filter(Boolean)
    .join("\n");
}

function renderBestStore(r: ReturnType<typeof QE.getBestStoreForSku>): string {
  if (!r.encontrado) return `❌ ${r.mensagem}`;
  if (!r.recomendacao) {
    return [
      `## 🏬 Melhor loja para ${r.sku}`,
      "",
      ...(r.ressalvas || []).map((x) => `> ⚠️ ${x}`),
    ].join("\n");
  }
  const rec = r.recomendacao;
  const rank = (r.ranking || [])
    .slice(0, 6)
    .map(
      (l, i) =>
        `| ${i + 1} | ${l.nome} (${l.codigo}) | ${l.qtd_total} | ${
          l.ultimo_ano ?? "—"
        } | ${l.n_anos_ativos} | ${l.score} |`
    )
    .join("\n");
  return [
    `## 🏬 Recomendação: **${rec.loja_nome}** (loja ${rec.loja_codigo})`,
    `Confiança: **${rec.confianca}**`,
    "",
    `**Motivos:**`,
    ...(r.motivos || []).map((m) => `- ${m}`),
    "",
    `**Ranking de lojas:**`,
    `| # | Loja | Qtd | Último ano | Anos ativos | Score |`,
    `|---|------|-----|-----------|-------------|-------|`,
    rank,
    "",
    ...(r.ressalvas || []).map((x) => `> ⚠️ ${x}`),
  ].join("\n");
}

function renderCompareStores(
  r: ReturnType<typeof QE.compareSkuAcrossStores>
): string {
  if (!r.encontrado || !r.comparativo) return `❌ ${r.mensagem}`;
  const rows = r.comparativo
    .map(
      (l) =>
        `| ${l.nome} (${l.codigo}) | ${l.qtd_total} | ${
          l.anos.join(", ") || "—"
        } | ${l.ultimo_ano ?? "—"} |`
    )
    .join("\n");
  return [
    `## ⚖️ ${r.sku} — comparação entre lojas`,
    r.descricao ? `_${r.descricao}_` : "",
    "",
    `| Loja | Qtd total | Anos | Último |`,
    `|------|-----------|------|--------|`,
    rows,
    "",
    r.melhor_loja
      ? `🏆 **Maior volume:** ${r.melhor_loja.nome} (${r.melhor_loja.qtd} un.)`
      : "",
    ...(r.ressalvas || []).map((x) => `> ⚠️ ${x}`),
  ]
    .filter(Boolean)
    .join("\n");
}

function renderGroupGrowth(r: ReturnType<typeof QE.groupsGrowthBetween>): string {
  const top = r.grupos.slice(0, 8);
  const bottom = r.grupos.slice(-5).reverse();
  const fmt = (g: any) =>
    `| ${g.descricao_grupo} | ${brl(g.receita_de)} | ${brl(g.receita_ate)} | ${
      g.var_receita_pct == null ? "—" : g.var_receita_pct + "%"
    } |`;
  return [
    `## 📊 Variação de grupos: ${r.de} → ${r.ate}`,
    "",
    `**Maiores crescimentos:**`,
    `| Grupo | ${r.de} | ${r.ate} | Var % |`,
    `|-------|------|------|-------|`,
    ...top.map(fmt),
    "",
    `**Maiores quedas:**`,
    `| Grupo | ${r.de} | ${r.ate} | Var % |`,
    `|-------|------|------|-------|`,
    ...bottom.map(fmt),
  ].join("\n");
}

function renderGroupYears(
  r: ReturnType<typeof QE.compareGroupAcrossYears>
): string {
  if (!r.encontrado) return `❌ ${(r as any).mensagem}`;
  const pontos = (r as any).pontos as any[];
  const variacoes = (r as any).variacoes as any[];
  const rows = pontos
    .map((p) => `| ${p.ano} | ${p.qtd} | ${brl(p.receita)} |`)
    .join("\n");
  const vars = variacoes
    .map(
      (v) =>
        `- ${v.de} → ${v.para}: receita ${
          v.var_receita_pct == null ? "—" : (v.var_receita_pct > 0 ? "+" : "") + v.var_receita_pct + "%"
        } · qtd ${
          v.var_qtd_pct == null ? "—" : (v.var_qtd_pct > 0 ? "+" : "") + v.var_qtd_pct + "%"
        }`
    )
    .join("\n");
  return [
    `## 📊 ${(r as any).descricao_grupo} — comparação entre anos`,
    `${(r as any).n_skus} SKUs no grupo.`,
    "",
    `| Ano | Qtd | Receita |`,
    `|-----|-----|---------|`,
    rows,
    "",
    `**Variações:**`,
    vars,
  ].join("\n");
}

function renderGroupStores(
  r: ReturnType<typeof QE.compareGroupAcrossStores>
): string {
  if (!r.encontrado) return `❌ ${(r as any).mensagem}`;
  const comp = (r as any).comparativo as any[];
  const rows = comp
    .map((c) => `| ${c.nome} (${c.codigo}) | ${c.qtd_total} | ${c.n_skus} |`)
    .join("\n");
  const melhor = (r as any).melhor_loja;
  return [
    `## ⚖️ ${(r as any).filtro} — entre lojas`,
    `${(r as any).n_skus_grupo} SKUs no grupo.`,
    "",
    `| Loja | Qtd total | SKUs |`,
    `|------|-----------|------|`,
    rows,
    "",
    melhor ? `🏆 **Maior volume:** ${melhor.nome} (${melhor.qtd_total} un.)` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

function renderGroupPerf(
  r: ReturnType<typeof QE.getGroupPerformance>
): string {
  if (!r.encontrado) return `❌ ${(r as any).mensagem}`;
  const porAno = (r as any).por_ano as any[];
  const rows = porAno
    .filter((p) => p.qtd > 0 || p.receita > 0)
    .map((p) => `| ${p.ano} | ${p.qtd} | ${brl(p.receita)} |`)
    .join("\n");
  return [
    `## 📦 ${(r as any).descricao_grupo} — desempenho`,
    `**${(r as any).n_skus}** SKUs · período ${(r as any).periodo.de}–${(r as any).periodo.ate}`,
    `**Receita total:** ${brl((r as any).receita_total)} · **Qtd:** ${(r as any).qtd_total} un.`,
    "",
    `| Ano | Qtd | Receita |`,
    `|-----|-----|---------|`,
    rows,
  ].join("\n");
}

function renderStopped(
  r: ReturnType<typeof QE.getProductsThatSoldUntilThenStopped>
): string {
  const rows = r.resultados
    .map(
      (p) =>
        `| ${p.sku} | ${p.descricao || "—"} | ${p.ultimo_ano_venda} | ${
          p.qtd_total_vendida
        } | ${brl(p.receita_total)} |`
    )
    .join("\n");
  return [
    `## ⏸️ Peças que vendiam e pararam (corte ${r.criterio.ano_corte})`,
    `Total: **${r.total}** peças. Mostrando ${r.resultados.length}.`,
    "",
    `| SKU | Descrição | Último ano | Qtd | Receita |`,
    `|-----|-----------|-----------|-----|---------|`,
    rows,
  ].join("\n");
}

function renderDashboard(r: ReturnType<typeof QE.getDashboardSummary>): string {
  const t = r.totais;
  const lojas = r.top_lojas
    .map((l) => `| ${l.nome} | ${l.qtd} | ${brl(l.receita_estimada)} |`)
    .join("\n");
  return [
    `## 📊 Resumo Lume`,
    "",
    `- **SKUs:** ${t.skus.toLocaleString("pt-BR")} (${t.skus_com_venda.toLocaleString(
      "pt-BR"
    )} com venda)`,
    `- **Receita histórica:** ${brl(t.receita_total_historica)}`,
    `- **Qtd vendida:** ${t.qtd_total_vendida.toLocaleString("pt-BR")} un.`,
    `- **Lojas:** ${t.n_lojas} · **Grupos:** ${t.n_grupos} · **Anos:** ${t.anos[0]}–${
      t.anos[t.anos.length - 1]
    }`,
    `- **Peças paradas:** ${r.tendencias.pecas_paradas} · **em queda:** ${r.tendencias.pecas_em_queda} · **retomada:** ${r.tendencias.pecas_em_retomada}`,
    "",
    `### 🏬 Top lojas (receita estimada)`,
    `| Loja | Qtd | Receita est. |`,
    `|------|-----|--------------|`,
    lojas,
  ].join("\n");
}

function renderSearch(r: ReturnType<typeof QE.searchProducts>): string {
  const rows = r.resultados
    .map(
      (p) =>
        `| ${p.sku} | ${p.descricao || "—"} | ${p.descricao_grupo || "—"} | ${
          p.qtd_total_vendida
        } | ${brl(p.receita_total)} |`
    )
    .join("\n");
  return [
    `## 🔎 Resultados (${r.total})`,
    "",
    `| SKU | Descrição | Grupo | Qtd | Receita |`,
    `|-----|-----------|-------|-----|---------|`,
    rows,
    "",
    `_Abra um SKU para ver a ficha completa._`,
  ].join("\n");
}
