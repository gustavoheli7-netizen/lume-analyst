// Configuração de provedores de IA (OpenAI GPT / Anthropic Claude).
// Prioridade: config local (data/provider-config.json) > .env.
// A API Key NUNCA é exposta ao frontend (ver maskedConfig).

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import "dotenv/config";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR =
  process.env.DATA_DIR || path.resolve(__dirname, "..", "..", "data");
const CONFIG_FILE = path.join(DATA_DIR, "provider-config.json");

export type Provider = "openai" | "anthropic";

export interface ProviderConfig {
  default_provider: Provider;
  openai: { api_key: string; model: string };
  anthropic: { api_key: string; model: string };
}

function envDefaults(): ProviderConfig {
  return {
    default_provider:
      (process.env.DEFAULT_PROVIDER as Provider) || "anthropic",
    openai: {
      api_key: process.env.OPENAI_API_KEY || "",
      model: process.env.OPENAI_MODEL || "gpt-4.1-mini",
    },
    anthropic: {
      api_key: process.env.ANTHROPIC_API_KEY || "",
      model: process.env.ANTHROPIC_MODEL || "claude-3-5-sonnet-latest",
    },
  };
}

function readLocal(): Partial<ProviderConfig> | null {
  try {
    if (fs.existsSync(CONFIG_FILE)) {
      return JSON.parse(fs.readFileSync(CONFIG_FILE, "utf-8"));
    }
  } catch {
    /* ignora config corrompida e cai no .env */
  }
  return null;
}

export function getConfig(): ProviderConfig {
  const base = envDefaults();
  const local = readLocal();
  if (!local) return base;
  return {
    default_provider: local.default_provider || base.default_provider,
    openai: {
      api_key: local.openai?.api_key || base.openai.api_key,
      model: local.openai?.model || base.openai.model,
    },
    anthropic: {
      api_key: local.anthropic?.api_key || base.anthropic.api_key,
      model: local.anthropic?.model || base.anthropic.model,
    },
  };
}

export function saveConfig(patch: {
  default_provider?: Provider;
  openai?: { api_key?: string; model?: string };
  anthropic?: { api_key?: string; model?: string };
}): ProviderConfig {
  const current = getConfig();
  const next: ProviderConfig = {
    default_provider: patch.default_provider || current.default_provider,
    openai: {
      // string vazia ("") significa "não alterar a chave existente"
      api_key:
        patch.openai?.api_key !== undefined && patch.openai.api_key !== ""
          ? patch.openai.api_key
          : current.openai.api_key,
      model: patch.openai?.model || current.openai.model,
    },
    anthropic: {
      api_key:
        patch.anthropic?.api_key !== undefined &&
        patch.anthropic.api_key !== ""
          ? patch.anthropic.api_key
          : current.anthropic.api_key,
      model: patch.anthropic?.model || current.anthropic.model,
    },
  };
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(next, null, 2), "utf-8");
  return next;
}

function mask(key: string): string {
  if (!key) return "";
  if (key.length <= 8) return "****";
  return `${key.slice(0, 4)}…${key.slice(-4)}`;
}

/** Versão segura para o frontend: nunca devolve a chave em claro. */
export function maskedConfig() {
  const c = getConfig();
  return {
    default_provider: c.default_provider,
    openai: {
      model: c.openai.model,
      api_key_set: !!c.openai.api_key,
      api_key_preview: mask(c.openai.api_key),
    },
    anthropic: {
      model: c.anthropic.model,
      api_key_set: !!c.anthropic.api_key,
      api_key_preview: mask(c.anthropic.api_key),
    },
  };
}
