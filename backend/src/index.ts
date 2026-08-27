// Lume Analyst — API REST (Express + TypeScript).
// Camada fina sobre o Query Engine + Agente. Somente leitura sobre o Lume Core.

import express from "express";
import cors from "cors";
import "dotenv/config";
import multer from "multer";
import path from "node:path";

import * as QE from "./query-engine/index.js";
import { ask } from "./agent/analystAgent.js";
import { streamAnthropic, streamOpenAI } from "./agent/streamProvider.js";
import { BUDGET_PADRAO, BUDGET_PROFUNDO } from "./agent/provider.js";
import {
  previewStock,
  commitStock,
  getImportHistory,
  type FieldMapping,
} from "./importer/stockImporter.js";
import { getConfig, saveConfig, maskedConfig, type Provider } from "./config.js";
import { authEnabled, verifyLogin, issueToken, verifyToken } from "./auth.js";
import OpenAI from "openai";
import Anthropic from "@anthropic-ai/sdk";

const app = express();
app.use(cors());
app.use(express.json({ limit: "1mb" }));

const PORT = Number(process.env.PORT || 4000);

const ok = (res: express.Response, data: unknown) => res.json(data);
const fail = (res: express.Response, code: number, msg: string) =>
  res.status(code).json({ erro: msg });

// --------------------------------------------------------------------------
// Autenticação — trava toda a API atrás de login (exceto o próprio login).
// O frontend manda o token em "Authorization: Bearer <token>".
// --------------------------------------------------------------------------
app.post("/api/auth/login", (req, res) => {
  const { username, password } = req.body || {};
  if (!verifyLogin(username, password))
    return fail(res, 401, "Usuário ou senha inválidos.");
  ok(res, { ok: true, token: issueToken(), username });
});

app.use("/api", (req, res, next) => {
  if (!authEnabled()) return next(); // sem config de auth -> não trava
  if (req.path === "/auth/login") return next();
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (verifyToken(token)) return next();
  return fail(res, 401, "Não autenticado.");
});

// Carrega o índice na subida (falha cedo se faltar build).
try {
  const core = QE.loadCore();
  console.log(
    `[lume] índice carregado: ${core.skuList.length} SKUs, ${core.reference.lojas.length} lojas, anos ${core.anoAtual}`
  );
} catch (e: any) {
  console.error(`[lume] ERRO ao carregar índice: ${e.message}`);
}

// --------------------------------------------------------------------------
// Health
// --------------------------------------------------------------------------
app.get("/api/health", (_req, res) => {
  try {
    const core = QE.getCore();
    ok(res, {
      status: "ok",
      indice_gerado_em: core.aggregates.gerado_em,
      skus: core.skuList.length,
      lojas: core.reference.lojas.length,
      anos: core.reference.anos,
      estoque: QE.getStockMeta(),
    });
  } catch (e: any) {
    fail(res, 500, e.message);
  }
});

// --------------------------------------------------------------------------
// Importação manual (XLSX/CSV) + Estoque atual
// Segurança: somente leitura sobre o Core. Aceita só planilhas, limita tamanho,
// processa em memória e grava cópia versionada em data/imported/.
// --------------------------------------------------------------------------
const ALLOWED_EXT = new Set([".xlsx", ".xls", ".csv"]);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 }, // 15 MB
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ALLOWED_EXT.has(ext)) cb(null, true);
    else cb(new Error("Tipo de arquivo não permitido. Use .xlsx, .xls ou .csv."));
  },
});

// Prévia: detecta colunas e sugere mapeamento (não persiste nada).
app.post("/api/import/preview", upload.single("arquivo"), (req, res) => {
  if (!req.file) return fail(res, 400, "Envie um arquivo no campo 'arquivo'.");
  try {
    ok(res, previewStock(req.file.buffer, req.file.originalname));
  } catch (e: any) {
    fail(res, 500, `Falha ao ler o arquivo: ${e?.message || e}`);
  }
});

// Confirmação: processa, casa SKUs com o Core e persiste o snapshot.
// O cache do Query Engine (dashboard/totais) é invalidado automaticamente:
// commitStock() chama reloadStock(), que chama queryCache.invalidate().
app.post("/api/import/commit", upload.single("arquivo"), (req, res) => {
  if (!req.file) return fail(res, 400, "Envie um arquivo no campo 'arquivo'.");
  let mapping: FieldMapping;
  try {
    mapping =
      typeof req.body.mapeamento === "string"
        ? JSON.parse(req.body.mapeamento)
        : req.body.mapeamento;
  } catch {
    return fail(res, 400, "Campo 'mapeamento' inválido (JSON esperado).");
  }
  if (!mapping?.sku || !mapping?.quantidade)
    return fail(res, 400, "Mapeamento requer ao menos 'sku' e 'quantidade'.");
  try {
    ok(res, commitStock(req.file.buffer, req.file.originalname, mapping));
  } catch (e: any) {
    fail(res, 500, `Falha ao importar: ${e?.message || e}`);
  }
});

app.get("/api/import/history", (_req, res) => ok(res, getImportHistory()));

app.get("/api/current-stock/summary", (_req, res) =>
  ok(res, QE.getCurrentStockSummary())
);
app.get("/api/current-stock/sku/:sku", (req, res) =>
  ok(res, QE.getCurrentStockBySku(req.params.sku))
);
app.get("/api/current-stock/store/:storeId", (req, res) =>
  ok(res, QE.getCurrentStockByStore(req.params.storeId))
);

// --------------------------------------------------------------------------
// Operações (Fase 2): cruzamento estoque × vendas
// --------------------------------------------------------------------------
const lim = (q: any) => (q ? Number(q) : undefined);
app.get("/api/operations/transfers", (req, res) =>
  ok(res, QE.sugestoesRemanejamento({ grupo: req.query.grupo as string, limit: lim(req.query.limit) }))
);
app.get("/api/operations/restock/:loja", (req, res) =>
  ok(
    res,
    QE.sugestaoReposicao(req.params.loja, {
      janela_anos: lim(req.query.janela_anos),
      limit: lim(req.query.limit),
    })
  )
);
app.get("/api/operations/exclusivas", (req, res) => {
  const { de, para } = req.query;
  if (!de || !para) return fail(res, 400, "parâmetros 'de' e 'para' obrigatórios");
  ok(
    res,
    QE.pecasEmLojaSemEmOutra(String(de), String(para), {
      so_com_potencial: req.query.so_com_potencial === "true",
      limit: lim(req.query.limit),
    })
  );
});
app.get("/api/operations/rupture", (req, res) =>
  ok(res, QE.riscoRuptura({ loja: req.query.loja as string, limit: lim(req.query.limit) }))
);
app.get("/api/operations/dead-stock", (req, res) =>
  ok(res, QE.deadStock({ anos_parado: lim(req.query.anos_parado), limit: lim(req.query.limit) }))
);
app.get("/api/groups/:groupId/top-skus", (req, res) =>
  ok(
    res,
    QE.topSkusDoGrupo(req.params.groupId, {
      lojas: req.query.lojas ? String(req.query.lojas).split(",") : undefined,
      limit: lim(req.query.limit),
    })
  )
);

// --------------------------------------------------------------------------
// Dashboard + referência (úteis para o front)
// --------------------------------------------------------------------------
app.get("/api/dashboard", (_req, res) => ok(res, QE.getDashboardSummary()));
app.get("/api/reference", (_req, res) => ok(res, QE.getReference()));
app.get("/api/search", (req, res) => {
  const q = String(req.query.q || "");
  if (!q) return fail(res, 400, "parâmetro 'q' obrigatório");
  ok(res, QE.searchProducts(q, Number(req.query.limit) || 25));
});

// --------------------------------------------------------------------------
// SKU
// --------------------------------------------------------------------------
app.get("/api/sku/:sku", (req, res) => ok(res, QE.getSkuProfile(req.params.sku)));
app.get("/api/sku/:sku/timeline", (req, res) =>
  ok(
    res,
    QE.getSkuTimeline(req.params.sku, {
      de: req.query.de ? Number(req.query.de) : undefined,
      ate: req.query.ate ? Number(req.query.ate) : undefined,
    })
  )
);
app.get("/api/sku/:sku/stores", (req, res) =>
  ok(res, QE.getStoreRankingForSku(req.params.sku))
);
app.get("/api/sku/:sku/best-store", (req, res) =>
  ok(res, QE.getBestStoreForSku(req.params.sku))
);

// --------------------------------------------------------------------------
// Grupos / Lojas
// --------------------------------------------------------------------------
app.get("/api/groups", (_req, res) => ok(res, QE.getGroups()));
app.get("/api/groups/:groupId", (req, res) =>
  ok(
    res,
    QE.getGroupPerformance(req.params.groupId, {
      de: req.query.de ? Number(req.query.de) : undefined,
      ate: req.query.ate ? Number(req.query.ate) : undefined,
    })
  )
);
app.get("/api/groups-growth", (req, res) => {
  const de = Number(req.query.de);
  const ate = Number(req.query.ate);
  if (!de || !ate) return fail(res, 400, "parâmetros 'de' e 'ate' obrigatórios");
  ok(res, QE.groupsGrowthBetween(de, ate));
});

app.get("/api/stores", (_req, res) => ok(res, QE.getStores()));
app.get("/api/stores/:storeId", (req, res) =>
  ok(res, QE.getStoreById(req.params.storeId))
);
app.get("/api/stores/:storeId/top", (req, res) =>
  ok(
    res,
    QE.getTopProductsByStore(req.params.storeId, {
      grupo: req.query.grupo as string,
      categoria: req.query.categoria as string,
      ano: req.query.ano ? Number(req.query.ano) : undefined,
      limit: req.query.limit ? Number(req.query.limit) : undefined,
    })
  )
);

// --------------------------------------------------------------------------
// Comparações
// --------------------------------------------------------------------------
app.post("/api/compare", (req, res) => {
  const { tipo, sku, lojas, anos, grupo, categoria, linha } = req.body || {};
  // 'tipo' explícito tem precedência sobre a inferência por campos presentes.
  if (tipo === "grupo_anos") {
    if (!grupo || !anos?.length)
      return fail(res, 400, "grupo_anos requer 'grupo' e 'anos'.");
    return ok(res, QE.compareGroupAcrossYears(grupo, anos));
  }
  if (tipo === "grupo_lojas") {
    return ok(
      res,
      QE.compareGroupAcrossStores({ grupo, categoria, linha, stores: lojas })
    );
  }
  if (tipo === "sku_lojas" || sku) {
    return ok(res, QE.compareSkuAcrossStores(sku, lojas, anos));
  }
  if (grupo || categoria || linha) {
    return ok(
      res,
      QE.compareGroupAcrossStores({ grupo, categoria, linha, stores: lojas })
    );
  }
  fail(res, 400, "informe 'sku' (entre lojas) ou 'grupo/categoria/linha'.");
});

// --------------------------------------------------------------------------
// Análises (padrões temporais)
// --------------------------------------------------------------------------
app.post("/api/analyze", (req, res) => {
  const { tipo, ...f } = req.body || {};
  switch (tipo) {
    case "vendeu_e_parou":
      return ok(res, QE.getProductsThatSoldUntilThenStopped(f));
    case "comecou_depois":
      return ok(res, QE.getProductsThatStartedSellingAfterYear(f));
    case "retomada":
      return ok(res, QE.getProductsWithComeback(f));
    case "grupos_crescimento":
      return ok(res, QE.groupsGrowthBetween(Number(f.de), Number(f.ate)));
    default:
      return fail(
        res,
        400,
        "tipo inválido. Use: vendeu_e_parou | comecou_depois | retomada | grupos_crescimento"
      );
  }
});

// --------------------------------------------------------------------------
// Chat (Agente)
// --------------------------------------------------------------------------
app.post("/api/chat", async (req, res) => {
  const { message, history, provider, model, aprofundar } = req.body || {};
  if (!message || typeof message !== "string")
    return fail(res, 400, "campo 'message' obrigatório");
  try {
    const result = await ask({ message, history, provider, model, aprofundar: !!aprofundar });
    ok(res, result);
  } catch (e: any) {
    fail(res, 500, e.message || "erro no agente");
  }
});

// Versão STREAMING (SSE) do chat. Mantém /api/chat intacta como fallback.
app.post("/api/chat/stream", async (req, res) => {
  const { message, history, provider, model, aprofundar } = req.body || {};
  if (!message || typeof message !== "string")
    return fail(res, 400, "campo 'message' obrigatório");

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  (res as any).flushHeaders?.();
  const send = (obj: unknown) => res.write(`data: ${JSON.stringify(obj)}\n\n`);

  try {
    const cfg = getConfig();
    const prov: Provider = (provider as Provider) || cfg.default_provider;
    const budget = aprofundar ? BUDGET_PROFUNDO : BUDGET_PADRAO;
    const hasKey =
      prov === "openai" ? !!cfg.openai.api_key : !!cfg.anthropic.api_key;

    // Sem chave -> modo local (não-stream): manda a resposta inteira como 1 chunk.
    if (!hasKey) {
      const local = await ask({ message, history, provider, model, aprofundar: !!aprofundar });
      send({ type: "chunk", text: local.reply });
      send({
        type: "done",
        provider: local.provider,
        model: local.model,
        tools_used: local.tools_used,
        precisa_confirmar: local.precisa_confirmar,
      });
      return res.end();
    }

    const onChunk = (text: string) => send({ type: "chunk", text });
    const onTool = (name: string) => send({ type: "tool", name });
    const run = prov === "openai" ? streamOpenAI : streamAnthropic;
    const result = await run(message, history || [], cfg, model, budget, onChunk, onTool);

    send({
      type: "done",
      provider: result.provider,
      model: result.model,
      tools_used: result.tools_used,
      precisa_confirmar: result.precisa_confirmar,
    });
    res.end();
  } catch (e: any) {
    send({ type: "error", message: e?.message || "erro no agente" });
    res.end();
  }
});

// Catálogo de modelos disponíveis para o seletor do chat (não expõe chaves).
// Lista curada validada para a conta do usuário (família que funciona com o agente).
const MODEL_CATALOG: Record<string, { id: string; label: string }[]> = {
  anthropic: [
    { id: "claude-sonnet-4-5-20250929", label: "Claude Sonnet 4.5 (equilibrado)" },
    { id: "claude-opus-4-1-20250805", label: "Claude Opus 4.1 (mais potente)" },
  ],
  openai: [
    { id: "gpt-4.1", label: "GPT-4.1 (recomendado)" },
    { id: "gpt-4o", label: "GPT-4o" },
    { id: "gpt-4.1-mini", label: "GPT-4.1 mini (rápido/barato)" },
    { id: "gpt-4o-mini", label: "GPT-4o mini" },
  ],
};

app.get("/api/config/models", (_req, res) => {
  const cfg = getConfig();
  const providers = [
    {
      id: "anthropic" as const,
      label: "Anthropic Claude",
      enabled: !!cfg.anthropic.api_key,
      default_model: cfg.anthropic.model,
      models: MODEL_CATALOG.anthropic,
    },
    {
      id: "openai" as const,
      label: "OpenAI GPT",
      enabled: !!cfg.openai.api_key,
      default_model: cfg.openai.model,
      models: MODEL_CATALOG.openai,
    },
  ];
  ok(res, { default_provider: cfg.default_provider, providers });
});

// --------------------------------------------------------------------------
// Config de provedores
// --------------------------------------------------------------------------
app.get("/api/config/providers", (_req, res) => ok(res, maskedConfig()));

app.post("/api/config/providers", (req, res) => {
  const { default_provider, openai, anthropic } = req.body || {};
  const saved = saveConfig({ default_provider, openai, anthropic });
  // devolve mascarado
  ok(res, { ok: true, config: maskedConfig(), default_provider: saved.default_provider });
});

// Testar conexão com o provedor (uma chamada mínima).
app.post("/api/config/test", async (req, res) => {
  const provider: Provider = (req.body?.provider as Provider) || getConfig().default_provider;
  const cfg = getConfig();
  try {
    if (provider === "openai") {
      if (!cfg.openai.api_key) return fail(res, 400, "OpenAI sem API Key.");
      const client = new OpenAI({ apiKey: cfg.openai.api_key });
      const r = await client.chat.completions.create({
        model: cfg.openai.model,
        max_tokens: 5,
        messages: [{ role: "user", content: "ping" }],
      });
      return ok(res, { ok: true, provider, model: cfg.openai.model, id: r.id });
    } else {
      if (!cfg.anthropic.api_key) return fail(res, 400, "Anthropic sem API Key.");
      const client = new Anthropic({ apiKey: cfg.anthropic.api_key });
      const r = await client.messages.create({
        model: cfg.anthropic.model,
        max_tokens: 5,
        messages: [{ role: "user", content: "ping" }],
      });
      return ok(res, { ok: true, provider, model: cfg.anthropic.model, id: r.id });
    }
  } catch (e: any) {
    return fail(res, 502, `Falha ao conectar (${provider}): ${e?.message || e}`);
  }
});

// Handler de erro (captura multer: tamanho/tipo de arquivo) -> JSON.
app.use(
  (
    err: any,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction
  ) => {
    if (err?.code === "LIMIT_FILE_SIZE")
      return fail(res, 413, "Arquivo muito grande (máx. 15 MB).");
    return fail(res, 400, err?.message || "Erro no upload.");
  }
);

app.listen(PORT, () => {
  console.log(`[lume] Lume Analyst API ouvindo em http://localhost:${PORT}`);
});
