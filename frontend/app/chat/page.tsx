"use client";
import { useEffect, useRef, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Send, Sparkles, Cpu, Wrench, AlertTriangle, X, Trash2 } from "lucide-react";
import { Logo } from "@/components/Logo";
import { Badge } from "@/components/ui";
import { api, chatStream } from "@/lib/api";

interface Msg {
  role: "user" | "assistant";
  content: string;
  provider?: string;
  model?: string;
  tools?: { name: string }[];
  streaming?: boolean; // resposta ainda chegando via SSE
  // pedido de confirmação de custo (análise estourou o orçamento padrão)
  precisaConfirmar?: boolean;
  pergunta?: string; // texto a reenviar ao confirmar
  historico?: { role: string; content: string }[]; // snapshot p/ reenviar
}

const HISTORY_KEY = "lume_chat_history";

// Carrega o histórico salvo (validando o mínimo contra dados corrompidos).
function loadHistory(): Msg[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return arr.filter(
      (m) =>
        m &&
        (m.role === "user" || m.role === "assistant") &&
        typeof m.content === "string"
    );
  } catch {
    return [];
  }
}

const SUGESTOES = [
  "A peça JOI1006 vale mandar para qual loja?",
  "Compare anéis entre Loja Centro e Loja Norte",
  "Quais peças vendiam até 2023 e pararam?",
  "Resumo geral do negócio",
];

function ChatInner() {
  const params = useSearchParams();
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [catalog, setCatalog] = useState<any | null>(null);
  const [provider, setProvider] = useState<string>("");
  const [model, setModel] = useState<string>("");
  const endRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<null | (() => void)>(null);

  useEffect(() => {
    setMessages(loadHistory()); // restaura conversa salva
    api
      .getModels()
      .then((c) => {
        setCatalog(c);
        const def =
          c.providers.find((p: any) => p.id === c.default_provider && p.enabled) ||
          c.providers.find((p: any) => p.enabled);
        if (def) {
          setProvider(def.id);
          setModel(def.default_model || def.models?.[0]?.id || "");
        }
      })
      .catch(() => {});
    const q = params.get("q");
    if (q) send(q);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const providerObj = catalog?.providers?.find((p: any) => p.id === provider);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  // Persiste o histórico (sem cards de confirmação e sem msgs em streaming),
  // limitado às últimas 40 para não estourar o localStorage.
  // Não salva quando vazio — evita que o mount (antes da hidratação) apague o
  // histórico salvo; "Limpar conversa" remove o storage explicitamente.
  useEffect(() => {
    if (messages.length === 0) return;
    try {
      const toSave = messages
        .filter((m) => !m.precisaConfirmar && !m.streaming)
        .slice(-40);
      localStorage.setItem(HISTORY_KEY, JSON.stringify(toSave));
    } catch {
      /* storage cheio/indisponível — ignora */
    }
  }, [messages]);

  function limparConversa() {
    abortRef.current?.();
    abortRef.current = null;
    setLoading(false);
    setMessages([]);
    try {
      localStorage.removeItem(HISTORY_KEY);
    } catch {}
  }

  function cancelar() {
    abortRef.current?.();
    abortRef.current = null;
    setLoading(false);
    // fecha a mensagem em streaming no que já chegou
    setMessages((m) => {
      if (!m.length) return m;
      const last = m[m.length - 1];
      if (last.role === "assistant" && last.streaming) {
        const copy = [...m];
        copy[copy.length - 1] = {
          ...last,
          streaming: false,
          content: last.content || "_(cancelado)_",
        };
        return copy;
      }
      return m;
    });
  }

  async function send(text: string) {
    const msg = text.trim();
    if (!msg || loading) return;
    setInput("");
    // histórico exclui cards de confirmação (não são mensagens reais)
    const history = messages
      .filter((m) => !m.precisaConfirmar)
      .map((m) => ({ role: m.role, content: m.content }));
    setMessages((m) => [...m, { role: "user", content: msg }]);
    setLoading(true);
    await runChat(msg, history, false);
  }

  // Reenvia a mesma pergunta com orçamento ampliado (após confirmar o custo).
  async function confirmar(pergunta: string, historico: any[]) {
    if (loading) return;
    // remove o card de confirmação pendente
    setMessages((m) => m.filter((x) => !x.precisaConfirmar));
    setLoading(true);
    await runChat(pergunta, historico, true);
  }

  async function runChat(msg: string, history: any[], aprofundar: boolean) {
    // placeholder da resposta que vai sendo preenchida pelos chunks
    setMessages((m) => [...m, { role: "assistant", content: "", streaming: true, tools: [] }]);
    let acc = "";
    const tools: { name: string }[] = [];
    let finished = false;

    const patchLast = (patch: Partial<Msg>) =>
      setMessages((m) => {
        const c = [...m];
        c[c.length - 1] = { ...c[c.length - 1], ...patch };
        return c;
      });

    const finalize = (meta: any) => {
      if (finished) return;
      finished = true;
      patchLast({
        content: acc || meta?.reply || "",
        streaming: false,
        provider: meta?.provider,
        model: meta?.model,
        tools: meta?.tools_used || tools,
        precisaConfirmar: meta?.precisa_confirmar,
        pergunta: meta?.precisa_confirmar ? msg : undefined,
        historico: meta?.precisa_confirmar ? history : undefined,
      });
      setLoading(false);
      abortRef.current = null;
    };

    // Fallback não-stream (caso o SSE falhe antes de qualquer chunk).
    const fallback = async (errMsg: string) => {
      if (finished) return;
      if (acc !== "") {
        // já veio conteúdo parcial — encerra com o que temos + nota
        patchLast({ content: acc + `\n\n_(conexão interrompida: ${errMsg})_`, streaming: false });
        setLoading(false);
        abortRef.current = null;
        finished = true;
        return;
      }
      try {
        const r = await api.chat({
          message: msg,
          history,
          provider: provider || undefined,
          model: model || undefined,
          aprofundar,
        });
        acc = r.reply;
        finalize({
          provider: r.provider,
          model: r.model,
          tools_used: r.tools_used,
          precisa_confirmar: r.precisa_confirmar,
        });
      } catch (e: any) {
        patchLast({
          content: `❌ Erro ao consultar o agente: ${e.message}. Verifique se o backend está rodando.`,
          streaming: false,
        });
        setLoading(false);
        abortRef.current = null;
        finished = true;
      }
    };

    abortRef.current = chatStream(
      { message: msg, history, provider: provider || undefined, model: model || undefined, aprofundar },
      (chunk) => {
        acc += chunk;
        patchLast({ content: acc });
      },
      (toolName) => {
        tools.push({ name: toolName });
        patchLast({ tools: [...tools] });
      },
      (meta) => finalize(meta),
      (errMsg) => fallback(errMsg)
    );
  }

  const empty = messages.length === 0;

  return (
    <div className="mx-auto flex h-[calc(100vh-7rem)] max-w-3xl flex-col md:h-[calc(100vh-4rem)]">
      <div className="flex items-center justify-between pb-4">
        <div>
          <h1 className="font-serif text-2xl text-grafite">Chat</h1>
          <p className="text-sm text-grafite-soft">
            Pergunte sobre peças, lojas, anos e giro.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {messages.length > 0 && (
            <button
              onClick={limparConversa}
              title="Limpar conversa"
              className="inline-flex items-center gap-1.5 rounded-xl border border-bege-dark px-2.5 py-1.5 text-xs text-grafite-soft transition hover:border-red-200 hover:bg-red-50 hover:text-red-600"
            >
              <Trash2 size={14} /> Limpar
            </button>
          )}
          <Badge tone="gold">
            <Sparkles size={12} /> Lume Analyst
          </Badge>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto rounded-2xl border border-bege-dark bg-white/60 p-5">
        {empty && (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <div className="text-gold">
              <Logo size={52} withWordmark={false} />
            </div>
            <p className="mt-4 max-w-sm text-grafite-soft">
              Digite uma referência (SKU) ou faça uma pergunta. As respostas vêm
              do Query Engine — nunca inventadas.
            </p>
            <div className="mt-5 grid w-full max-w-lg gap-2">
              {SUGESTOES.map((s) => (
                <button
                  key={s}
                  onClick={() => send(s)}
                  className="rounded-xl border border-bege-dark bg-bege/50 px-4 py-2.5 text-left text-sm text-grafite-light transition hover:border-gold-soft hover:bg-champagne/40"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m, i) => (
          <Bubble
            key={i}
            msg={m}
            onConfirm={
              m.precisaConfirmar
                ? () => confirmar(m.pergunta || "", m.historico || [])
                : undefined
            }
            loading={loading}
          />
        ))}
        <div ref={endRef} />
      </div>

      {catalog && (
        <div className="mt-3 flex items-center gap-2 text-xs text-grafite-soft">
          <Cpu size={13} className="text-gold" />
          <span>Responder com:</span>
          <select
            value={provider}
            onChange={(e) => {
              const p = catalog.providers.find(
                (x: any) => x.id === e.target.value
              );
              setProvider(e.target.value);
              setModel(p?.default_model || p?.models?.[0]?.id || "");
            }}
            className="rounded-lg border border-bege-dark bg-white px-2 py-1 text-grafite outline-none focus:border-gold"
          >
            {catalog.providers.map((p: any) => (
              <option key={p.id} value={p.id} disabled={!p.enabled}>
                {p.label}
                {p.enabled ? "" : " (sem chave)"}
              </option>
            ))}
          </select>
          <select
            value={model}
            onChange={(e) => setModel(e.target.value)}
            className="rounded-lg border border-bege-dark bg-white px-2 py-1 text-grafite outline-none focus:border-gold"
          >
            {(providerObj?.models || []).map((m: any) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
        className="mt-2 flex items-center gap-2"
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Digite uma referência ou pergunta…"
          className="flex-1 rounded-2xl border border-bege-dark bg-white px-5 py-3.5 text-sm text-grafite outline-none transition focus:border-gold focus:ring-2 focus:ring-gold/20"
        />
        {loading ? (
          <button
            type="button"
            onClick={cancelar}
            title="Cancelar"
            className="inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-bege-dark bg-white text-grafite-soft transition hover:border-red-200 hover:bg-red-50 hover:text-red-600"
          >
            <X size={18} />
          </button>
        ) : (
          <button
            type="submit"
            disabled={!input.trim()}
            className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-b from-gold-light to-gold text-white shadow-gold transition hover:opacity-95 disabled:opacity-40"
          >
            <Send size={18} />
          </button>
        )}
      </form>
    </div>
  );
}

function Bubble({
  msg,
  onConfirm,
  loading,
}: {
  msg: Msg;
  onConfirm?: () => void;
  loading?: boolean;
}) {
  if (msg.role === "user") {
    return (
      <div className="mb-4 flex justify-end animate-fade-up">
        <div className="max-w-[80%] rounded-2xl rounded-br-md bg-gradient-to-b from-gold-light to-gold px-4 py-2.5 text-sm text-white shadow-gold">
          {msg.content}
        </div>
      </div>
    );
  }
  // Card de confirmação de custo (análise estourou o orçamento padrão)
  if (msg.precisaConfirmar) {
    return (
      <div className="mb-5 flex justify-start animate-fade-up">
        <div className="max-w-[88%] rounded-2xl rounded-bl-md border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-800">
          <div className="flex items-start gap-2">
            <AlertTriangle size={18} className="mt-0.5 shrink-0" />
            <div>
              <ReactMarkdown remarkPlugins={[remarkGfm]}>
                {msg.content}
              </ReactMarkdown>
              <button
                onClick={onConfirm}
                disabled={loading}
                className="mt-3 inline-flex items-center gap-2 rounded-xl bg-gradient-to-b from-gold-light to-gold px-4 py-2 text-sm font-medium text-white shadow-gold transition hover:opacity-95 disabled:opacity-50"
              >
                Continuar mesmo assim
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="mb-5 flex justify-start animate-fade-up">
      <div className="max-w-[88%]">
        <div className="prose-lume rounded-2xl rounded-bl-md border border-bege-dark bg-white px-5 py-3.5 text-sm text-grafite">
          {msg.streaming && !msg.content ? (
            <span className="inline-flex items-center gap-1.5 text-grafite-soft">
              <span className="h-2 w-2 animate-bounce rounded-full bg-gold" />
              <span className="h-2 w-2 animate-bounce rounded-full bg-gold [animation-delay:0.15s]" />
              <span className="h-2 w-2 animate-bounce rounded-full bg-gold [animation-delay:0.3s]" />
              Analisando o Lume Core…
            </span>
          ) : (
            <ReactMarkdown remarkPlugins={[remarkGfm]}>
              {msg.content + (msg.streaming ? " ▌" : "")}
            </ReactMarkdown>
          )}
        </div>
        {(msg.provider || msg.tools?.length) && (
          <div className="mt-1.5 flex flex-wrap items-center gap-2 pl-1 text-[11px] text-grafite-soft">
            {msg.provider && (
              <span className="inline-flex items-center gap-1">
                <Cpu size={11} />
                {msg.provider === "local"
                  ? "modo local"
                  : `${msg.provider} · ${msg.model}`}
              </span>
            )}
            {msg.tools?.map((t, i) => (
              <span
                key={i}
                className="inline-flex items-center gap-1 rounded-full bg-bege px-2 py-0.5"
              >
                <Wrench size={10} /> {t.name}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default function ChatPage() {
  return (
    <Suspense fallback={null}>
      <ChatInner />
    </Suspense>
  );
}
