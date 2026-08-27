// Versão STREAMING do agente (SSE). Mesmo loop de tool-calling do provider.ts,
// mas o texto é emitido incrementalmente via onChunk(). As ferramentas
// determinísticas rodam normalmente; onTool() avisa cada chamada.
// Timeout de 90s por chamada de modelo (igual ao provider.ts não-stream).

import OpenAI from "openai";
import Anthropic from "@anthropic-ai/sdk";
import { SYSTEM_PROMPT } from "./prompts.js";
import { TOOLS, runTool } from "./tools.js";
import {
  type AgentResult,
  type ChatTurn,
  type Budget,
  CONFIRMAR_MSG,
  DESISTIR_MSG,
  TIMEOUT_MSG,
  AGENT_TIMEOUT_MS,
} from "./provider.js";
import type { Provider, ProviderConfig } from "../config.js";

export type OnChunk = (text: string) => void;
export type OnTool = (name: string) => void;

function timeoutResult(provider: Provider, model: string, tools_used: AgentResult["tools_used"]): AgentResult {
  return { reply: TIMEOUT_MSG, provider, model, tools_used, fonte: "Query Engine" };
}

// --------------------------------------------------------------------------
// Anthropic (Claude) — streaming
// --------------------------------------------------------------------------
export async function streamAnthropic(
  message: string,
  history: ChatTurn[],
  cfg: ProviderConfig,
  modelOverride: string | undefined,
  budget: Budget,
  onChunk: OnChunk,
  onTool: OnTool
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
  const tools_used: AgentResult["tools_used"] = [];

  for (let step = 0; step < budget.maxSteps; step++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), AGENT_TIMEOUT_MS);
    let msg: Anthropic.Message;
    try {
      const stream = client.messages.stream(
        { model, max_tokens: budget.maxTokens, system: SYSTEM_PROMPT, messages, tools },
        { signal: controller.signal }
      );
      stream.on("text", (delta) => onChunk(delta));
      msg = await stream.finalMessage();
    } catch (e: any) {
      if (controller.signal.aborted) return timeoutResult("anthropic", model, tools_used);
      throw e;
    } finally {
      clearTimeout(timer);
    }

    messages.push({ role: "assistant", content: msg.content });

    if (msg.stop_reason === "tool_use") {
      const toolResults: Anthropic.ToolResultBlockParam[] = [];
      for (const block of msg.content) {
        if (block.type === "tool_use") {
          const result = runTool(block.name, block.input);
          tools_used.push({ name: block.name, args: block.input });
          onTool(block.name);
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

    const text = msg.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text)
      .join("\n");
    return { reply: text, provider: "anthropic", model, tools_used, fonte: "Query Engine" };
  }

  // Estourou o orçamento ainda querendo ferramentas — emite o aviso como texto
  // (pra aparecer no chat) e sinaliza precisa_confirmar no resultado.
  const aviso = budget.allowConfirm ? CONFIRMAR_MSG : DESISTIR_MSG;
  onChunk(aviso);
  return {
    reply: aviso,
    provider: "anthropic",
    model,
    tools_used,
    fonte: "Query Engine",
    precisa_confirmar: budget.allowConfirm,
  };
}

// --------------------------------------------------------------------------
// OpenAI (GPT) — streaming
// --------------------------------------------------------------------------
export async function streamOpenAI(
  message: string,
  history: ChatTurn[],
  cfg: ProviderConfig,
  modelOverride: string | undefined,
  budget: Budget,
  onChunk: OnChunk,
  onTool: OnTool
): Promise<AgentResult> {
  const client = new OpenAI({ apiKey: cfg.openai.api_key });
  const model = modelOverride || cfg.openai.model;
  const tools = TOOLS.map((t) => ({
    type: "function" as const,
    function: { name: t.name, description: t.description, parameters: t.parameters },
  }));
  const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [
    { role: "system", content: SYSTEM_PROMPT },
    ...history.map((h) => ({ role: h.role, content: h.content })),
    { role: "user", content: message },
  ];
  const tools_used: AgentResult["tools_used"] = [];

  for (let step = 0; step < budget.maxSteps; step++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), AGENT_TIMEOUT_MS);

    // Acumuladores do streaming
    let content = "";
    const toolCalls: { id: string; name: string; args: string }[] = [];
    let finishReason: string | null = null;

    try {
      const stream = await client.chat.completions.create(
        { model, messages, tools, tool_choice: "auto", temperature: 0.2, max_tokens: budget.maxTokens, stream: true },
        { signal: controller.signal }
      );
      for await (const part of stream) {
        const choice = part.choices[0];
        if (!choice) continue;
        const delta = choice.delta;
        if (delta?.content) {
          content += delta.content;
          onChunk(delta.content);
        }
        for (const tc of delta?.tool_calls || []) {
          const i = tc.index ?? 0;
          if (!toolCalls[i]) toolCalls[i] = { id: "", name: "", args: "" };
          if (tc.id) toolCalls[i].id = tc.id;
          if (tc.function?.name) toolCalls[i].name += tc.function.name;
          if (tc.function?.arguments) toolCalls[i].args += tc.function.arguments;
        }
        if (choice.finish_reason) finishReason = choice.finish_reason;
      }
    } catch (e: any) {
      if (controller.signal.aborted) return timeoutResult("openai", model, tools_used);
      throw e;
    } finally {
      clearTimeout(timer);
    }

    if (finishReason === "tool_calls" && toolCalls.length) {
      messages.push({
        role: "assistant",
        content: content || null,
        tool_calls: toolCalls.map((c) => ({
          id: c.id,
          type: "function" as const,
          function: { name: c.name, arguments: c.args || "{}" },
        })),
      });
      for (const c of toolCalls) {
        let args: any = {};
        try {
          args = JSON.parse(c.args || "{}");
        } catch {
          /* args inválidos */
        }
        const result = runTool(c.name, args);
        tools_used.push({ name: c.name, args });
        onTool(c.name);
        messages.push({ role: "tool", tool_call_id: c.id, content: JSON.stringify(result) });
      }
      continue;
    }

    return { reply: content, provider: "openai", model, tools_used, fonte: "Query Engine" };
  }

  const aviso = budget.allowConfirm ? CONFIRMAR_MSG : DESISTIR_MSG;
  onChunk(aviso);
  return {
    reply: aviso,
    provider: "openai",
    model,
    tools_used,
    fonte: "Query Engine",
    precisa_confirmar: budget.allowConfirm,
  };
}
