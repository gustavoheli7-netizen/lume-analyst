"use client";
import { useEffect, useState, type ReactNode } from "react";
import { Lock, LogIn } from "lucide-react";
import { Logo } from "./Logo";
import { Button, Input } from "./ui";
import { login, getToken } from "@/lib/api";

// Trava o app inteiro atrás de login. Enquanto não autenticado, renderiza só a
// tela de login (sem menu, sem conteúdo). Não há cadastro — usuário único fixo.
export function AuthGate({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [authed, setAuthed] = useState(false);
  const [user, setUser] = useState("");
  const [pass, setPass] = useState("");
  const [erro, setErro] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setAuthed(!!getToken());
    setReady(true);
  }, []);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setErro("");
    try {
      await login(user.trim(), pass);
      setAuthed(true);
    } catch (err: any) {
      setErro(err.message || "Falha no login.");
    } finally {
      setBusy(false);
    }
  }

  // Evita "piscar" o conteúdo antes de saber se está logado.
  if (!ready) return <div className="min-h-screen bg-bege" />;

  if (authed) return <>{children}</>;

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-b from-bege to-champagne/40 px-4">
      <div className="w-full max-w-sm rounded-2xl border border-bege-dark bg-white/90 p-8 shadow-card backdrop-blur">
        <div className="mb-6 flex flex-col items-center text-center text-grafite">
          <Logo size={54} />
          <p className="mt-3 text-sm text-grafite-soft">
            Acesso restrito — entre para continuar.
          </p>
        </div>

        <form onSubmit={onSubmit} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium uppercase tracking-wider text-grafite-soft">
              Usuário
            </label>
            <Input
              value={user}
              onChange={(e) => setUser(e.target.value)}
              autoFocus
              autoComplete="username"
              placeholder="usuário"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium uppercase tracking-wider text-grafite-soft">
              Senha
            </label>
            <Input
              type="password"
              value={pass}
              onChange={(e) => setPass(e.target.value)}
              autoComplete="current-password"
              placeholder="••••••"
            />
          </div>

          {erro && (
            <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              <Lock size={14} /> {erro}
            </div>
          )}

          <Button type="submit" disabled={busy || !user || !pass} className="w-full">
            <LogIn size={16} /> {busy ? "Entrando…" : "Entrar"}
          </Button>
        </form>

        <p className="mt-5 text-center text-[11px] text-grafite-soft">
          Lume Analyst · Lume
        </p>
      </div>
    </div>
  );
}
