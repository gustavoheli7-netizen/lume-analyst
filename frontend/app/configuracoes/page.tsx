"use client";
import { useEffect, useState } from "react";
import { Settings, Check, X, KeyRound, Bot, Plug } from "lucide-react";
import { Card, SectionTitle, Spinner, Button, Input, Select } from "@/components/ui";
import { api } from "@/lib/api";

export default function Configuracoes() {
  const [cfg, setCfg] = useState<any>(null);
  const [provider, setProvider] = useState<"openai" | "anthropic">("anthropic");
  const [openaiKey, setOpenaiKey] = useState("");
  const [openaiModel, setOpenaiModel] = useState("");
  const [anthropicKey, setAnthropicKey] = useState("");
  const [anthropicModel, setAnthropicModel] = useState("");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [testing, setTesting] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<Record<string, { ok: boolean; text: string }>>({});

  function load() {
    api.getProviders().then((c) => {
      setCfg(c);
      setProvider(c.default_provider);
      setOpenaiModel(c.openai.model);
      setAnthropicModel(c.anthropic.model);
    });
  }
  useEffect(load, []);

  async function save() {
    setSaving(true);
    setMsg(null);
    try {
      await api.saveProviders({
        default_provider: provider,
        openai: { api_key: openaiKey, model: openaiModel },
        anthropic: { api_key: anthropicKey, model: anthropicModel },
      });
      setMsg({ ok: true, text: "Configuração salva com sucesso." });
      setOpenaiKey("");
      setAnthropicKey("");
      load();
    } catch (e: any) {
      setMsg({ ok: false, text: e.message });
    } finally {
      setSaving(false);
    }
  }

  async function test(p: "openai" | "anthropic") {
    setTesting(p);
    setTestResult((r) => ({ ...r, [p]: undefined as any }));
    try {
      const r = await api.testProvider(p);
      setTestResult((s) => ({
        ...s,
        [p]: { ok: true, text: `Conectado · ${r.model}` },
      }));
    } catch (e: any) {
      setTestResult((s) => ({ ...s, [p]: { ok: false, text: e.message } }));
    } finally {
      setTesting(null);
    }
  }

  if (!cfg) return <Spinner label="Carregando configurações…" />;

  return (
    <div className="mx-auto max-w-3xl">
      <SectionTitle
        title="Configurações"
        subtitle="Provedor de IA, modelo e chaves de API. As chaves ficam só no backend."
      />

      <Card className="p-6">
        <label className="mb-2 block text-xs uppercase tracking-wider text-grafite-soft">
          Provedor padrão
        </label>
        <div className="grid grid-cols-2 gap-3">
          <ProviderCard
            active={provider === "anthropic"}
            onClick={() => setProvider("anthropic")}
            name="Anthropic Claude"
            set={cfg.anthropic.api_key_set}
          />
          <ProviderCard
            active={provider === "openai"}
            onClick={() => setProvider("openai")}
            name="OpenAI GPT"
            set={cfg.openai.api_key_set}
          />
        </div>
      </Card>

      <ProviderForm
        title="Anthropic Claude"
        keyPlaceholder={
          cfg.anthropic.api_key_set
            ? `Chave salva (${cfg.anthropic.api_key_preview}) — deixe vazio para manter`
            : "sk-ant-…"
        }
        keyValue={anthropicKey}
        onKey={setAnthropicKey}
        model={anthropicModel}
        onModel={setAnthropicModel}
        modelHint="ex.: claude-3-5-sonnet-latest"
        onTest={() => test("anthropic")}
        testing={testing === "anthropic"}
        result={testResult["anthropic"]}
      />

      <ProviderForm
        title="OpenAI GPT"
        keyPlaceholder={
          cfg.openai.api_key_set
            ? `Chave salva (${cfg.openai.api_key_preview}) — deixe vazio para manter`
            : "sk-…"
        }
        keyValue={openaiKey}
        onKey={setOpenaiKey}
        model={openaiModel}
        onModel={setOpenaiModel}
        modelHint="ex.: gpt-4.1-mini"
        onTest={() => test("openai")}
        testing={testing === "openai"}
        result={testResult["openai"]}
      />

      <div className="mt-6 flex items-center gap-3">
        <Button onClick={save} disabled={saving}>
          {saving ? "Salvando…" : "Salvar configurações"}
        </Button>
        {msg && (
          <span
            className={`inline-flex items-center gap-1 text-sm ${
              msg.ok ? "text-emerald-600" : "text-red-600"
            }`}
          >
            {msg.ok ? <Check size={15} /> : <X size={15} />} {msg.text}
          </span>
        )}
      </div>

      <p className="mt-6 rounded-xl border border-bege-dark bg-bege/50 p-4 text-xs text-grafite-soft">
        Sem nenhuma chave configurada, o chat funciona em <strong>modo
        local</strong> (determinístico, consultando o Query Engine direto).
        Configure GPT ou Claude para respostas em linguagem natural mais ricas.
        As chaves nunca são expostas ao navegador.
      </p>
    </div>
  );
}

function ProviderCard({
  active,
  onClick,
  name,
  set,
}: {
  active: boolean;
  onClick: () => void;
  name: string;
  set: boolean;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-3 rounded-xl border p-4 text-left transition ${
        active
          ? "border-gold bg-champagne/50 shadow-sm"
          : "border-bege-dark hover:border-gold-soft"
      }`}
    >
      <Bot size={22} className={active ? "text-gold" : "text-grafite-soft"} />
      <div>
        <div className="font-medium text-grafite">{name}</div>
        <div className="text-xs text-grafite-soft">
          {set ? "🔑 chave configurada" : "sem chave"}
        </div>
      </div>
    </button>
  );
}

function ProviderForm({
  title,
  keyPlaceholder,
  keyValue,
  onKey,
  model,
  onModel,
  modelHint,
  onTest,
  testing,
  result,
}: {
  title: string;
  keyPlaceholder: string;
  keyValue: string;
  onKey: (v: string) => void;
  model: string;
  onModel: (v: string) => void;
  modelHint: string;
  onTest: () => void;
  testing: boolean;
  result?: { ok: boolean; text: string };
}) {
  return (
    <Card className="mt-4 p-6">
      <h3 className="mb-4 flex items-center gap-2 font-serif text-lg text-grafite">
        <Settings size={18} className="text-gold" /> {title}
      </h3>
      <div className="space-y-3">
        <div>
          <label className="mb-1 flex items-center gap-1 text-xs uppercase tracking-wider text-grafite-soft">
            <KeyRound size={12} /> API Key
          </label>
          <Input
            type="password"
            value={keyValue}
            onChange={(e) => onKey(e.target.value)}
            placeholder={keyPlaceholder}
          />
        </div>
        <div>
          <label className="mb-1 block text-xs uppercase tracking-wider text-grafite-soft">
            Modelo
          </label>
          <Input
            value={model}
            onChange={(e) => onModel(e.target.value)}
            placeholder={modelHint}
          />
        </div>
        <div className="flex items-center gap-3">
          <Button variant="outline" onClick={onTest} disabled={testing}>
            <Plug size={15} /> {testing ? "Testando…" : "Testar conexão"}
          </Button>
          {result && (
            <span
              className={`inline-flex items-center gap-1 text-sm ${
                result.ok ? "text-emerald-600" : "text-red-600"
              }`}
            >
              {result.ok ? <Check size={15} /> : <X size={15} />} {result.text}
            </span>
          )}
        </div>
      </div>
    </Card>
  );
}
