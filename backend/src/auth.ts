// Autenticação simples (1 usuário fixo) para travar o app atrás de login.
// A senha é guardada como HASH (scrypt) em data/auth-config.json — nunca em texto.
// O token de sessão é assinado com HMAC (não dá pra forjar sem o segredo).
// Obs.: em HTTP local o tráfego não é criptografado em trânsito (use HTTPS p/ rede).

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR =
  process.env.DATA_DIR || path.resolve(__dirname, "..", "..", "data");
const AUTH_FILE = path.join(DATA_DIR, "auth-config.json");

const TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // 12h

interface AuthConfig {
  username: string;
  salt: string;
  password_hash: string;
  token_secret: string;
}

let cache: AuthConfig | null | undefined;

function load(): AuthConfig | null {
  if (cache !== undefined) return cache;
  try {
    cache = JSON.parse(fs.readFileSync(AUTH_FILE, "utf-8")) as AuthConfig;
  } catch {
    cache = null;
  }
  return cache;
}

/** Login está configurado? (existe o arquivo de auth) */
export function authEnabled(): boolean {
  return load() != null;
}

// Compara as STRINGS (não os bytes decodificados de hex): decodificar hex
// descarta lixo inválido no fim, o que deixaria "abc" == "abcXX". Comparar a
// string crua, com checagem de tamanho + timing-safe, evita isso.
function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

/** Verifica usuário + senha contra o hash salvo. */
export function verifyLogin(username: string, password: string): boolean {
  const cfg = load();
  if (!cfg) return false;
  if (String(username) !== cfg.username) return false;
  const hash = crypto.scryptSync(String(password), cfg.salt, 64).toString("hex");
  return safeEqual(hash, cfg.password_hash);
}

function sign(data: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(data).digest("hex");
}

/** Emite um token de sessão assinado (válido por 12h). */
export function issueToken(): string {
  const cfg = load();
  if (!cfg) return "";
  const payload = Buffer.from(
    JSON.stringify({ u: cfg.username, exp: Date.now() + TOKEN_TTL_MS })
  ).toString("base64url");
  return `${payload}.${sign(payload, cfg.token_secret)}`;
}

/** Valida assinatura + expiração de um token. */
export function verifyToken(token: string | undefined): boolean {
  const cfg = load();
  if (!cfg || !token) return false;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return false;
  if (!safeEqual(sig, sign(payload, cfg.token_secret))) return false;
  try {
    const { exp } = JSON.parse(Buffer.from(payload, "base64url").toString());
    return typeof exp === "number" && Date.now() < exp;
  } catch {
    return false;
  }
}
