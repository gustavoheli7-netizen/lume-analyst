// Abstração de provedores de IA com loop de tool-calling.
// Suporta OpenAI (GPT) e Anthropic (Claude). Cada loop executa as ferramentas
// determinísticas do Query Engine e devolve a resposta final + rastro de tools.

import OpenAI from "openai";
import Anthropic from "@anthropic-ai/sdk";
import { SYSTEM_PROMPT } from "./prompts.js";
import { TOOLS, runTool } from "./tools.js";
import type { Provider, ProviderConfig } from "../config.js";

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

export interface ToolTrace {
  name: string;
  args: any;
}

export interface AgentResult {
  reply: string;
  provider: Provider | "local";
  model: string;
  tools_used: ToolTrace[];
  fonte: "Query Engine";
  // true quando a análise estourou o orçamento padrão e precisa de confirmação
  // do usuário (custo maior) para continuar com orçamento ampliado.
  precisa_confirmar?: boolean;
}

// Orçamento de execução do agente. O padrão é rápido/barato; o "aprofundado"
// (após o usuário confirmar o custo) permite mais passos e respostas maiores.
export interface Budget {
  maxSteps: number;
  maxTokens: number;
  allowConfirm: boolean; // se estourar, pede confirmação (em vez de desistir)
}

export const BUDGET_PADRAO: Budget = { maxSteps: 4, maxTokens: 2500, allowConfirm: true };
// "Profundo" é limitado a 6 passos: mais que isso o contexto cresce e cada
// passo fica lento demais (chega a minutos). O fim de verdade para perguntas
// amplas é a Fase 2 (ferramentas agregadas que respondem em 1 chamada).
export const BUDGET_PROFUNDO: Budget = { maxSteps: 6, maxTokens: 4000, allowConfirm: false };

export const CONFIRMAR_MSG =
  "Essa pergunta exige uma **análise mais ampla** (várias consultas e mais tokens), o que tem **custo maior**. Deseja continuar mesmo assim?";
export const DESISTIR_MSG =
  "Mesmo em análise profunda, a pergunta ficou ampla demais para concluir com segurança. Tente **especificar** (uma loja, um grupo ou alguns SKUs).";
export const TIMEOUT_MSG =
  "⏱️ A análise demorou mais do que o esperado. Tente uma pergunta mais específica ou use uma loja/grupo concreto.";
export const AGENT_TIMEOUT_MS = 90_000;

// --------------------------------------------------------------------------
// OpenAI (GPT)
// --------------------------------------------------------------------------
export async function runOpenAI(
  message: string,
  history: ChatTurn[],
  cfg: ProviderConfig,
  modelOverride?: string,
  budget: Budget = BUDGET_PADRAO
): Promise<AgentResult> {
  const client = new OpenAI({ apiKey: cfg.openai.api_key });
  const model = modelOverride || cfg.openai.model;
  const tools = TOOLS.map((t) => ({
    type: "function" as const,
    function: {
      name: t.name,
      description: t.description,
      parameters: t.parameters,
    },
  }));

  const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [
    { role: "system", content: SYSTEM_PROMPT },
    ...history.map((h) => ({ role: h.role, content: h.content })),
    { role: "user", content: message },
  ];

  const tools_used: ToolTrace[] = [];

  for (let step = 0; step < budget.maxSteps; step++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), AGENT_TIMEOUT_MS);
    let resp: OpenAI.Chat.ChatCompletion;
    try {
      resp = await client.chat.completions.create(
        {
          model,
          messages,
          tools,
          tool_choice: "auto",
          temperature: 0.2,
          max_tokens: budget.maxTokens,
        },
        { signal: controller.signal }
      );
    } catch (e: any) {
      if (controller.signal.aborted)
        return { reply: TIMEOUT_MSG, provider: "openai", model, tools_used, fonte: "Query Engine" };
      throw e;
    } finally {
      clearTimeout(timer);
    }
    const choice = resp.choices[0].message;
    messages.push(choice as any);

    if (choice.tool_calls && choice.tool_calls.length) {
      for (const call of choice.tool_calls) {
        let args: any = {};
        try {
          args = JSON.parse(call.function.arguments || "{}");
        } catch {
          /* args inválidos */
        }
        const result = runTool(call.function.name, args);
        tools_used.push({ name: call.function.name, args });
        messages.push({
          role: "tool",
          tool_call_id: call.id,
          content: JSON.stringify(result),
        });
      }
      continue;
    }
    return {
      reply: choice.content || "",
      provider: "openai",
      model,
      tools_used,
      fonte: "Query Engine",
    };
  }
  // estourou o orçamento ainda querendo chamar ferramentas
  return {
    reply: budget.allowConfirm ? CONFIRMAR_MSG : DESISTIR_MSG,
    provider: "openai",
    model,
    tools_used,
    fonte: "Query Engine",
    precisa_confirmar: budget.allowConfirm,
  };
}

// --------------------------------------------------------------------------
// Anthropic (Claude)
// --------------------------------------------------------------------------
export async function runAnthropic(
  message: string,
  history: ChatTurn[],
  cfg: ProviderConfig,
  modelOverride?: string,
  budget: Budget = BUDGET_PADRAO
): Promise<AgentResult> {
  const client = new Anthropic({ apiKey: cfg.anthropic.api_key });
  const model = modelOverride || cfg.anthropic.model;
  const tools = TOOLS.map((t) => ({
    name: t.name,
    description: t.description,
    input_schema: t.parameters as Anthropic.Tool.InputSchema,
  }));

  const messages: Anthropic.MessageParam[] = [
    ...history.map((h) => ({ role: h.role, content: h.content })),
    { role: "user" as const, content: message },
  ];

  const tools_used: ToolTrace[] = [];

  for (let step = 0; step < budget.maxSteps; step++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), AGENT_TIMEOUT_MS);
    let resp: Anthropic.Message;
    try {
      resp = await client.messages.create(
        { model, max_tokens: budget.maxTokens, system: SYSTEM_PROMPT, messages, tools },
        { signal: controller.signal }
      );
    } catch (e: any) {
      if (controller.signal.aborted)
        return { reply: TIMEOUT_MSG, provider: "anthropic", model, tools_used, fonte: "Query Engine" };
      throw e;
    } finally {
      clearTimeout(timer);
    }

    messages.push({ role: "assistant", content: resp.content });

    if (resp.stop_reason === "tool_use") {
      const toolResults: Anthropic.ToolResultBlockParam[] = [];
      for (const block of resp.content) {
        if (block.type === "tool_use") {
          const result = runTool(block.name, block.input);
          tools_used.push({ name: block.name, args: block.input });
          toolResults.push({
            type: "tool_result",
            tool_use_id: block.id,
            content: JSON.stringify(result),
          });
        }
      }
      messages.push({ role: "user", content: toolResults });
      continue;
    }

    const text = resp.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text)
      .join("\n");
    return {
      reply: text,
      provider: "anthropic",
      model,
      tools_used,
      fonte: "Query Engine",
    };
  }
  // estourou o orçamento ainda querendo chamar ferramentas
  return {
    reply: budget.allowConfirm ? CONFIRMAR_MSG : DESISTIR_MSG,
    provider: "anthropic",
    model,
    tools_used,
    fonte: "Query Engine",
    precisa_confirmar: budget.allowConfirm,
  };
}
