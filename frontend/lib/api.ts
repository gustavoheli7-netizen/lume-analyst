// Cliente da API do backend Lume.
// Por padrão usa caminho RELATIVO ("") — as chamadas vão para /api/* no mesmo
// host do front, e o Next faz proxy para o backend (ver next.config.mjs).
// Isso faz o acesso via rede (outro PC pelo IP) funcionar sem configurar IP.
export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "";

const TOKEN_KEY = "lume_token";

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(TOKEN_KEY);
}
function setToken(t: string) {
  localStorage.setItem(TOKEN_KEY, t);
}
export function logout() {
  localStorage.removeItem(TOKEN_KEY);
  if (typeof window !== "undefined") window.location.reload();
}
function authHeader(): Record<string, string> {
  const t = getToken();
  return t ? { Authorization: `Bearer ${t}` } : {};
}
// 401 -> sessão expirou/inválida: limpa o token e volta pro login.
function on401() {
  if (typeof window !== "undefined") {
    localStorage.removeItem(TOKEN_KEY);
    window.location.reload();
  }
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...authHeader(),
      ...(init?.headers || {}),
    },
    cache: "no-store",
  });
  if (res.status === 401) {
    on401();
    throw new Error("Sessão expirada. Faça login novamente.");
  }
  if (!res.ok) {
    let msg = `Erro ${res.status}`;
    try {
      const j = await res.json();
      msg = j.erro || msg;
    } catch {}
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export interface ChatStreamBody {
  message: string;
  history?: any[];
  provider?: string;
  model?: string;
  aprofundar?: boolean;
}

/**
 * Chat via SSE. Lê o ReadableStream linha a linha e dispara callbacks.
 * Retorna uma função abort() para cancelar.
 */
export function chatStream(
  body: ChatStreamBody,
  onChunk: (text: string) => void,
  onTool: (name: string) => void,
  onDone: (meta: any) => void,
  onError: (msg: string) => void
): () => void {
  const controller = new AbortController();
  (async () => {
    try {
      const res = await fetch(`${API_URL}/api/chat/stream`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeader() },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      if (res.status === 401) {
        on401();
        onError("Sessão expirada.");
        return;
      }
      if (!res.ok || !res.body) {
        onError(`Erro ${res.status}`);
        return;
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const parts = buf.split("\n\n");
        buf = parts.pop() || ""; // resto incompleto fica no buffer
        for (const part of parts) {
          const line = part.split("\n").find((l) => l.startsWith("data:"));
          if (!line) continue;
          let evt: any;
          try {
            evt = JSON.parse(line.slice(5).trim());
          } catch {
            continue;
          }
          if (evt.type === "chunk") onChunk(evt.text || "");
          else if (evt.type === "tool") onTool(evt.name);
          else if (evt.type === "done") onDone(evt);
          else if (evt.type === "error") onError(evt.message || "erro");
        }
      }
    } catch (e: any) {
      if (controller.signal.aborted) return; // cancelado pelo usuário
      onError(e?.message || "Falha de conexão.");
    }
  })();
  return () => controller.abort();
}

/** Faz login; guarda o token em caso de sucesso. */
export async function login(username: string, password: string): Promise<void> {
  const res = await fetch(`${API_URL}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  if (!res.ok) {
    let msg = "Usuário ou senha inválidos.";
    try {
      const j = await res.json();
      msg = j.erro || msg;
    } catch {}
    throw new Error(msg);
  }
  const j = await res.json();
  setToken(j.token);
}

export const api = {
  health: () => req<any>("/api/health"),
  dashboard: () => req<any>("/api/dashboard"),
  reference: () => req<any>("/api/reference"),
  search: (q: string) => req<any>(`/api/search?q=${encodeURIComponent(q)}`),
  sku: (sku: string) => req<any>(`/api/sku/${encodeURIComponent(sku)}`),
  skuTimeline: (sku: string) =>
    req<any>(`/api/sku/${encodeURIComponent(sku)}/timeline`),
  skuStores: (sku: string) =>
    req<any>(`/api/sku/${encodeURIComponent(sku)}/stores`),
  bestStore: (sku: string) =>
    req<any>(`/api/sku/${encodeURIComponent(sku)}/best-store`),
  stores: () => req<any>("/api/stores"),
  storeTop: (id: string, params = "") =>
    req<any>(`/api/stores/${id}/top${params}`),
  groups: () => req<any>("/api/groups"),
  groupsGrowth: (de: number, ate: number) =>
    req<any>(`/api/groups-growth?de=${de}&ate=${ate}`),
  compare: (body: any) =>
    req<any>("/api/compare", { method: "POST", body: JSON.stringify(body) }),
  analyze: (body: any) =>
    req<any>("/api/analyze", { method: "POST", body: JSON.stringify(body) }),
  chat: (body: {
    message: string;
    history?: any[];
    provider?: string;
    model?: string;
    aprofundar?: boolean;
  }) => req<any>("/api/chat", { method: "POST", body: JSON.stringify(body) }),
  getProviders: () => req<any>("/api/config/providers"),
  getModels: () => req<any>("/api/config/models"),
  saveProviders: (body: any) =>
    req<any>("/api/config/providers", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  testProvider: (provider: string) =>
    req<any>("/api/config/test", {
      method: "POST",
      body: JSON.stringify({ provider }),
    }),
  // Importação (multipart — não usa o req() JSON)
  importPreview: (file: File) => upload("/api/import/preview", file),
  importCommit: (file: File, mapeamento: any) =>
    upload("/api/import/commit", file, { mapeamento: JSON.stringify(mapeamento) }),
  importHistory: () => req<any>("/api/import/history"),
  stockSummary: () => req<any>("/api/current-stock/summary"),
  stockSku: (sku: string) =>
    req<any>(`/api/current-stock/sku/${encodeURIComponent(sku)}`),
  // Operações (cruzamento estoque × vendas) — Fase 2
  operations: {
    transfers: (grupo?: string, limit?: number) =>
      req<any>(`/api/operations/transfers${qs({ grupo, limit })}`),
    rupture: (loja?: string, limit?: number) =>
      req<any>(`/api/operations/rupture${qs({ loja, limit })}`),
    deadStock: (anos_parado?: number, limit?: number) =>
      req<any>(`/api/operations/dead-stock${qs({ anos_parado, limit })}`),
    restock: (loja: string, limit?: number) =>
      req<any>(`/api/operations/restock/${encodeURIComponent(loja)}${qs({ limit })}`),
  },
};

// monta ?a=1&b=2 ignorando undefined/null/""
function qs(params: Record<string, string | number | undefined | null>): string {
  const parts = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== "")
    .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`);
  return parts.length ? `?${parts.join("&")}` : "";
}

// Upload multipart/form-data (sem Content-Type manual — o browser põe o boundary).
async function upload<T = any>(
  path: string,
  file: File,
  extra: Record<string, string> = {}
): Promise<T> {
  const fd = new FormData();
  fd.append("arquivo", file);
  for (const [k, v] of Object.entries(extra)) fd.append(k, v);
  const res = await fetch(`${API_URL}${path}`, {
    method: "POST",
    body: fd,
    headers: authHeader(), // sem Content-Type: o browser põe o boundary
  });
  if (res.status === 401) {
    on401();
    throw new Error("Sessão expirada.");
  }
  if (!res.ok) {
    let msg = `Erro ${res.status}`;
    try {
      const j = await res.json();
      msg = j.erro || msg;
    } catch {}
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export function brl(n: number | null | undefined, max = 0): string {
  if (n == null) return "—";
  return n.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    maximumFractionDigits: max,
  });
}

export function num(n: number | null | undefined): string {
  if (n == null) return "—";
  return n.toLocaleString("pt-BR");
}
