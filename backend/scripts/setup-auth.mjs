// Configuração inicial do login do Lume Analyst.
// Pergunta usuário + senha no terminal e gera data/auth-config.json com
// salt + hash (scrypt) + segredo do token (HMAC). A senha em texto NUNCA é salva.
//
// Uso (a partir de backend/):  node scripts/setup-auth.mjs
// Rode isto UMA VEZ antes de subir o servidor pela primeira vez.

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";

const DATA_DIR = path.resolve(process.cwd(), "..", "data");
const OUT = path.join(DATA_DIR, "auth-config.json");

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const ask = (q) => new Promise((res) => rl.question(q, (a) => res(a)));

function main() {
  return (async () => {
    console.log("\n=== Lume Analyst — configuração de login ===\n");

    if (fs.existsSync(OUT)) {
      const ans = (await ask("Já existe auth-config.json. Sobrescrever? (s/N) ")).trim().toLowerCase();
      if (ans !== "s" && ans !== "sim") {
        console.log("Cancelado. Nada foi alterado.");
        rl.close();
        return;
      }
    }

    const username = (await ask("Usuário: ")).trim();
    const password = await ask("Senha: ");
    rl.close();

    if (!username || !password) {
      console.error("\nUsuário e senha são obrigatórios. Nada foi salvo.");
      process.exit(1);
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

    console.log(`\n✓ Credenciais salvas em ${OUT}`);
    console.log(`  usuário: ${username}  (a senha foi guardada apenas como hash)`);
    console.log("  Este arquivo é ignorado pelo git — não o versione.\n");
  })();
}

main();
