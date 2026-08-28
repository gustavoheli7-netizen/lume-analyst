// Configuração de login NÃO-INTERATIVA — para ambientes de deploy (CI/PaaS).
// Lê o usuário e a senha de variáveis de ambiente e gera data/auth-config.json
// (mesmo formato do scripts/setup-auth.mjs: salt + hash scrypt + segredo HMAC).
// A senha em texto NUNCA é salva.
//
// Uso (a partir de backend/):
//   LUME_DEMO_USER=demo LUME_DEMO_PASS='umaSenhaForte' node scripts/setup-auth-ci.mjs
//
// Se as variáveis não estiverem definidas, o script não faz nada e sai com 0
// (a API sobe sem auth — ver src/index.ts). Se o arquivo já existir, não sobrescreve.

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const DATA_DIR = process.env.DATA_DIR || path.resolve(process.cwd(), "..", "data");
const OUT = path.join(DATA_DIR, "auth-config.json");

const username = process.env.LUME_DEMO_USER;
const password = process.env.LUME_DEMO_PASS;

if (!username || !password) {
  console.log("[setup-auth-ci] LUME_DEMO_USER/LUME_DEMO_PASS não definidos — pulando (API sobe sem auth).");
  process.exit(0);
}

if (fs.existsSync(OUT)) {
  console.log(`[setup-auth-ci] ${OUT} já existe — mantendo o atual.`);
  process.exit(0);
}

const salt = crypto.randomBytes(16).toString("hex");
const password_hash = crypto.scryptSync(password, salt, 64).toString("hex");
const token_secret = crypto.randomBytes(32).toString("hex");

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.writeFileSync(
  OUT,
  JSON.stringify(
    { username, salt, password_hash, token_secret, criado_em: new Date().toISOString() },
    null,
    2
  )
);
console.log(`[setup-auth-ci] credenciais gravadas em ${OUT} (usuário: ${username}, senha só como hash).`);
