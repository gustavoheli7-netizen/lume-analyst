"use client";
import { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  MessageSquareText,
  Gem,
  Store,
  GitCompareArrows,
  Settings,
  Home,
  Upload,
  LogOut,
  ArrowLeftRight,
  Menu,
  X,
} from "lucide-react";
import { Logo } from "./Logo";
import { logout } from "@/lib/api";

const NAV = [
  { href: "/", label: "Início", icon: Home },
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/chat", label: "Chat", icon: MessageSquareText },
  { href: "/sku", label: "Peças (SKU)", icon: Gem },
  { href: "/lojas", label: "Lojas", icon: Store },
  { href: "/comparativos", label: "Comparativos", icon: GitCompareArrows },
  { href: "/operacoes", label: "Operações", icon: ArrowLeftRight },
  { href: "/importar", label: "Importar", icon: Upload },
  { href: "/configuracoes", label: "Configurações", icon: Settings },
];

export function Sidebar() {
  const path = usePathname();
  const [open, setOpen] = useState(false);

  // Fecha a gaveta ao trocar de página (mobile).
  useEffect(() => {
    setOpen(false);
  }, [path]);

  return (
    <>
      {/* Barra superior — somente mobile */}
      <header className="fixed inset-x-0 top-0 z-30 flex h-14 items-center justify-between border-b border-bege-dark bg-bege/90 px-4 backdrop-blur md:hidden">
        <div className="text-grafite">
          <Logo size={30} />
        </div>
        <button
          onClick={() => setOpen(true)}
          aria-label="Abrir menu"
          className="rounded-lg p-2 text-grafite hover:bg-champagne/50"
        >
          <Menu size={22} />
        </button>
      </header>

      {/* Overlay escuro atrás da gaveta — somente mobile */}
      {open && (
        <div
          className="fixed inset-0 z-30 bg-grafite/40 backdrop-blur-sm md:hidden"
          onClick={() => setOpen(false)}
        />
      )}

      {/* Menu lateral: gaveta no mobile, fixo no desktop */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-bege-dark bg-white/95 backdrop-blur transition-transform duration-300 md:bg-white/70 md:translate-x-0 ${
          open ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between px-6 py-6 text-grafite">
          <Logo size={38} />
          <button
            onClick={() => setOpen(false)}
            aria-label="Fechar menu"
            className="rounded-lg p-1.5 text-grafite-soft hover:bg-bege md:hidden"
          >
            <X size={20} />
          </button>
        </div>
        <nav className="flex-1 space-y-1 px-3">
          {NAV.map((item) => {
            const active =
              item.href === "/" ? path === "/" : path.startsWith(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                  active
                    ? "bg-champagne text-gold shadow-sm"
                    : "text-grafite-light hover:bg-bege"
                }`}
              >
                <Icon size={18} />
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="border-t border-bege-dark px-3 py-3">
          <button
            onClick={logout}
            className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-grafite-light transition hover:bg-bege"
          >
            <LogOut size={18} /> Sair
          </button>
          <div className="px-3 pt-2 text-[11px] text-grafite-soft">
            <p>Lume Analyst · MVP</p>
            <p className="mt-0.5">Estoque · Vendas · Giro</p>
          </div>
        </div>
      </aside>
    </>
  );
}
