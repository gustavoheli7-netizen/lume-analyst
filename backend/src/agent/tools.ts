// Ferramentas do agente = funções determinísticas do Query Engine.
// Cada tool tem schema (JSON Schema) e um executor. O agente NÃO acessa nada
// fora daqui — é a única ponte para os dados do Lume Core.

import * as QE from "../query-engine/index.js";

export interface ToolDef {
  name: string;
  description: string;
  parameters: Record<string, any>; // JSON Schema (estilo OpenAI/Anthropic input_schema)
  execute: (args: any) => unknown;
}

const num = (v: any): number | undefined =>
  v === undefined || v === null || v === "" ? undefined : Number(v);

export const TOOLS: ToolDef[] = [
  {
    name: "buscar_produto",
    description:
      "Busca peças por SKU (parcial/total) ou por texto na descrição. Use quando o usuário não der um SKU exato ou quiser encontrar peças por nome.",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "SKU ou termo de busca" },
        limit: { type: "number", description: "máximo de resultados (default 25)" },
      },
      required: ["query"],
    },
    execute: (a) => QE.searchProducts(String(a.query), num(a.limit) ?? 25),
  },
  {
    name: "ficha_peca",
    description:
      "Ficha completa de uma peça por SKU: cadastro (descrição, grupo, categoria, classificação, linha, peso, custo/venda atual, NCM), histórico de vendas, lojas, giro e tendência.",
    parameters: {
      type: "object",
      properties: { sku: { type: "string" } },
      required: ["sku"],
    },
    execute: (a) => QE.getSkuProfile(String(a.sku)),
  },
  {
    name: "timeline_peca",
    description:
      "Linha do tempo de vendas de um SKU por ano (qtd, receita, custo/venda médios). Opcionalmente filtra intervalo de anos.",
    parameters: {
      type: "object",
      properties: {
        sku: { type: "string" },
        de: { type: "number" },
        ate: { type: "number" },
      },
      required: ["sku"],
    },
    execute: (a) =>
      QE.getSkuTimeline(String(a.sku), { de: num(a.de), ate: num(a.ate) }),
  },
  {
    name: "desempenho_por_loja",
    description:
      "Desempenho de um SKU por loja: quantidade total e anos em que vendeu em cada loja, ordenado por volume.",
    parameters: {
      type: "object",
      properties: { sku: { type: "string" } },
      required: ["sku"],
    },
    execute: (a) => QE.getSkuStorePerformance(String(a.sku)),
  },
  {
    name: "melhor_loja_para_peca",
    description:
      "Recomenda a melhor loja para uma peça com base no histórico (recência + volume + consistência). Retorna recomendação, motivos, ressalvas e ranking. Use para perguntas do tipo 'a ref X é melhor ir para qual loja?'.",
    parameters: {
      type: "object",
      properties: { sku: { type: "string" } },
      required: ["sku"],
    },
    execute: (a) => QE.getBestStoreForSku(String(a.sku)),
  },
  {
    name: "comparar_peca_entre_lojas",
    description:
      "Compara um SKU entre lojas (quantidade total e anos por loja). Aceita lista de lojas (códigos 201-206) e anos.",
    parameters: {
      type: "object",
      properties: {
        sku: { type: "string" },
        lojas: { type: "array", items: { type: "string" } },
        anos: { type: "array", items: { type: "number" } },
      },
      required: ["sku"],
    },
    execute: (a) =>
      QE.compareSkuAcrossStores(
        String(a.sku),
        a.lojas?.map(String),
        a.anos?.map(Number)
      ),
  },
  {
    name: "comparar_grupo_entre_lojas",
    description:
      "Compara um grupo (ex.: ANEL ou código 03), categoria (JOIAS) ou linha (Linha Prestige) entre lojas, por quantidade. Use para 'compare anéis entre Loja Centro e Loja Norte'.",
    parameters: {
      type: "object",
      properties: {
        grupo: { type: "string", description: "código ou nome do grupo (ANEL/03)" },
        categoria: { type: "string" },
        linha: { type: "string" },
        lojas: { type: "array", items: { type: "string" } },
      },
    },
    execute: (a) =>
      QE.compareGroupAcrossStores({
        grupo: a.grupo,
        categoria: a.categoria,
        linha: a.linha,
        stores: a.lojas?.map(String),
      }),
  },
  {
    name: "desempenho_grupo",
    description:
      "Desempenho agregado de um grupo (por nome ou código) ao longo dos anos: qtd e receita por ano.",
    parameters: {
      type: "object",
      properties: {
        grupo: { type: "string" },
        de: { type: "number" },
        ate: { type: "number" },
      },
      required: ["grupo"],
    },
    execute: (a) =>
      QE.getGroupPerformance(String(a.grupo), { de: num(a.de), ate: num(a.ate) }),
  },
  {
    name: "comparar_grupo_entre_anos",
    description:
      "Compara um grupo entre anos específicos, com variação percentual de qtd e receita.",
    parameters: {
      type: "object",
      properties: {
        grupo: { type: "string" },
        anos: { type: "array", items: { type: "number" } },
      },
      required: ["grupo", "anos"],
    },
    execute: (a) =>
      QE.compareGroupAcrossYears(String(a.grupo), (a.anos || []).map(Number)),
  },
  {
    name: "grupos_crescimento_entre_anos",
    description:
      "Ranking de TODOS os grupos por crescimento/queda de receita entre dois anos. Use para 'quais grupos cresceram de 2023 para 2024?' ou 'maior queda depois de 2024'.",
    parameters: {
      type: "object",
      properties: { de: { type: "number" }, ate: { type: "number" } },
      required: ["de", "ate"],
    },
    execute: (a) => QE.groupsGrowthBetween(Number(a.de), Number(a.ate)),
  },
  {
    name: "pecas_que_pararam",
    description:
      "Peças que vendiam e pararam (último ano de venda <= ano de corte). Filtros opcionais por grupo, categoria, classificação, linha e volume mínimo.",
    parameters: {
      type: "object",
      properties: {
        ano_corte: { type: "number" },
        grupo: { type: "string" },
        categoria: { type: "string" },
        classificacao: { type: "string" },
        linha: { type: "string" },
        min_qtd: { type: "number" },
        limit: { type: "number" },
      },
    },
    execute: (a) =>
      QE.getProductsThatSoldUntilThenStopped({
        ano_corte: num(a.ano_corte),
        grupo: a.grupo,
        categoria: a.categoria,
        classificacao: a.classificacao,
        linha: a.linha,
        min_qtd: num(a.min_qtd),
        limit: num(a.limit),
      }),
  },
  {
    name: "pecas_que_comecaram_depois",
    description:
      "Peças que só começaram a vender depois de um ano (primeiro ano de venda > ano). Use para 'quais peças começaram a sair depois de 2024?'.",
    parameters: {
      type: "object",
      properties: {
        ano: { type: "number" },
        grupo: { type: "string" },
        categoria: { type: "string" },
        limit: { type: "number" },
      },
      required: ["ano"],
    },
    execute: (a) =>
      QE.getProductsThatStartedSellingAfterYear({
        ano: Number(a.ano),
        grupo: a.grupo,
        categoria: a.categoria,
        limit: num(a.limit),
      }),
  },
  {
    name: "top_produtos_por_loja",
    description:
      "Top produtos vendidos numa loja (código 201-206), por quantidade na loja. Filtros opcionais por grupo, categoria e ano.",
    parameters: {
      type: "object",
      properties: {
        loja: { type: "string" },
        grupo: { type: "string" },
        categoria: { type: "string" },
        ano: { type: "number" },
        limit: { type: "number" },
      },
      required: ["loja"],
    },
    execute: (a) =>
      QE.getTopProductsByStore(String(a.loja), {
        grupo: a.grupo,
        categoria: a.categoria,
        ano: num(a.ano),
        limit: num(a.limit),
      }),
  },
  {
    name: "estoque_atual_peca",
    description:
      "Estoque ATUAL de uma peça por SKU (quantidade total e por loja), com base no último arquivo de estoque importado. Use quando perguntarem 'quanto tem em estoque', 'onde tem a peça' ou para recomendar remanejamento. Se nenhum estoque foi importado, retorna disponivel=false — NUNCA invente estoque.",
    parameters: {
      type: "object",
      properties: { sku: { type: "string" } },
      required: ["sku"],
    },
    execute: (a) => QE.getCurrentStockBySku(String(a.sku)),
  },
  {
    name: "resumo_estoque_atual",
    description:
      "Resumo do estoque atual importado: quantidade total, SKUs distintos, quebra por loja e quando foi importado. Retorna disponivel=false se ainda não houve importação.",
    parameters: { type: "object", properties: {} },
    execute: () => QE.getCurrentStockSummary(),
  },
  {
    name: "sugestoes_remanejamento",
    description:
      "Lista, EM UMA CHAMADA, as melhores sugestões de remanejamento entre lojas: peças paradas numa loja com estoque que vendem bem em outra com pouco/zero estoque. Use para 'quais mudanças/remanejamento de peça entre lojas me recomenda'. NÃO varra loja por loja — esta tool já cruza tudo.",
    parameters: {
      type: "object",
      properties: {
        grupo: { type: "string", description: "filtra por grupo (ANEL/03) — opcional" },
        limit: { type: "number" },
      },
    },
    execute: (a) => QE.sugestoesRemanejamento({ grupo: a.grupo, limit: num(a.limit) }),
  },
  {
    name: "sugestao_reposicao",
    description:
      "O que repor numa loja: peças que venderam bem recentemente nessa loja mas estão com estoque baixo/zero agora (com prioridade e onde há estoque em outras lojas). Use para 'o que compensa repor na Loja Norte'.",
    parameters: {
      type: "object",
      properties: {
        loja: { type: "string", description: "código da loja (201-206)" },
        janela_anos: { type: "number", description: "janela recente, default 2" },
        limit: { type: "number" },
      },
      required: ["loja"],
    },
    execute: (a) =>
      QE.sugestaoReposicao(String(a.loja), { janela_anos: num(a.janela_anos), limit: num(a.limit) }),
  },
  {
    name: "pecas_em_loja_sem_em_outra",
    description:
      "Peças que TÊM estoque na loja 'de' mas NÃO têm na loja 'para', ordenadas pelo potencial de venda em 'para' (histórico). Use para 'quais peças tem na 106 que não tem na 105 e têm chance de vender na 105'.",
    parameters: {
      type: "object",
      properties: {
        de: { type: "string", description: "loja que tem estoque (201-206)" },
        para: { type: "string", description: "loja que não tem (201-206)" },
        so_com_potencial: { type: "boolean", description: "só as que já venderam em 'para'" },
        limit: { type: "number" },
      },
      required: ["de", "para"],
    },
    execute: (a) =>
      QE.pecasEmLojaSemEmOutra(String(a.de), String(a.para), {
        so_com_potencial: !!a.so_com_potencial,
        limit: num(a.limit),
      }),
  },
  {
    name: "top_skus_do_grupo",
    description:
      "Top SKUs mais vendidos de um grupo, agregando TODAS as lojas (ou um subconjunto) em UMA chamada. Use para 'os 5 anéis que mais saíram das lojas'. Não chame top_produtos_por_loja várias vezes para isso.",
    parameters: {
      type: "object",
      properties: {
        grupo: { type: "string", description: "nome ou código (ANEL/03)" },
        lojas: { type: "array", items: { type: "string" }, description: "subconjunto opcional" },
        limit: { type: "number", description: "default 5" },
      },
      required: ["grupo"],
    },
    execute: (a) => QE.topSkusDoGrupo(String(a.grupo), { lojas: a.lojas?.map(String), limit: num(a.limit) }),
  },
  {
    name: "risco_ruptura",
    description:
      "Peças com venda recente relevante e estoque atual baixo/zero (risco de ruptura). Opcionalmente por loja. Indicador heurístico (sem estoque mínimo na fonte). Use para 'o que está acabando' ou 'sem estoque que vendeu bem'.",
    parameters: {
      type: "object",
      properties: {
        loja: { type: "string", description: "opcional (201-206)" },
        janela_anos: { type: "number" },
        limit: { type: "number" },
      },
    },
    execute: (a) => QE.riscoRuptura({ loja: a.loja, janela_anos: num(a.janela_anos), limit: num(a.limit) }),
  },
  {
    name: "dead_stock",
    description:
      "Peças que TÊM estoque atual mas não vendem há tempo (parado/encalhe), candidatas a promoção ou remanejamento. Use para 'o que está parado com estoque'.",
    parameters: {
      type: "object",
      properties: {
        anos_parado: { type: "number", description: "sem venda há N anos, default 2" },
        limit: { type: "number" },
      },
    },
    execute: (a) => QE.deadStock({ anos_parado: num(a.anos_parado), limit: num(a.limit) }),
  },
  {
    name: "top_grupo_na_loja",
    description:
      "Top SKUs de um grupo VENDIDOS numa loja específica, com janela de anos opcional. Use para 'qual relógio teve mais saída na Loja Sul nos últimos 2 anos' (grupo=RELOGIO MASCULINO, loja=203, de=2025, ate=2026).",
    parameters: {
      type: "object",
      properties: {
        grupo: { type: "string" },
        loja: { type: "string", description: "código (201-206)" },
        de: { type: "number" },
        ate: { type: "number" },
        limit: { type: "number" },
      },
      required: ["grupo", "loja"],
    },
    execute: (a) =>
      QE.topGrupoLoja(String(a.grupo), String(a.loja), { de: num(a.de), ate: num(a.ate), limit: num(a.limit) }),
  },
  {
    name: "resumo_dashboard",
    description:
      "Resumo geral do negócio: totais (SKUs, receita histórica, lojas, grupos), receita por ano, top lojas, top grupos e contagem de peças em queda/retomada/paradas.",
    parameters: { type: "object", properties: {} },
    execute: () => QE.getDashboardSummary(),
  },
  {
    name: "listar_lojas",
    description: "Lista as lojas (código e nome).",
    parameters: { type: "object", properties: {} },
    execute: () => QE.getStores(),
  },
];

export const TOOLS_BY_NAME: Record<string, ToolDef> = Object.fromEntries(
  TOOLS.map((t) => [t.name, t])
);

export function runTool(name: string, args: any): unknown {
  const t = TOOLS_BY_NAME[name];
  if (!t) return { erro: `Ferramenta desconhecida: ${name}` };
  try {
    return t.execute(args || {});
  } catch (e: any) {
    return { erro: `Falha ao executar ${name}: ${e?.message || String(e)}` };
  }
}
