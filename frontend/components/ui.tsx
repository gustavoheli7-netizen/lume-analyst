// Componentes de UI premium (Card, Stat, Badge, Button, Input, Spinner).
import { ReactNode } from "react";

export function Card({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-2xl bg-white border border-bege-dark shadow-card ${className}`}
    >
      {children}
    </div>
  );
}

export function Stat({
  label,
  value,
  hint,
  icon,
  accent = false,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  icon?: ReactNode;
  accent?: boolean;
}) {
  return (
    <Card className="p-5 animate-fade-up">
      <div className="flex items-start justify-between">
        <div>
          <div className="text-xs uppercase tracking-wider text-grafite-soft">
            {label}
          </div>
          <div
            className={`mt-2 text-2xl font-semibold ${
              accent ? "text-gold" : "text-grafite"
            }`}
          >
            {value}
          </div>
          {hint && (
            <div className="mt-1 text-xs text-grafite-soft">{hint}</div>
          )}
        </div>
        {icon && (
          <div className="rounded-xl bg-bege p-2.5 text-gold">{icon}</div>
        )}
      </div>
    </Card>
  );
}

export function Badge({
  children,
  tone = "default",
}: {
  children: ReactNode;
  tone?: "default" | "gold" | "green" | "red" | "amber";
}) {
  const tones: Record<string, string> = {
    default: "bg-bege text-grafite-light border-bege-dark",
    gold: "bg-champagne text-gold border-gold-soft",
    green: "bg-emerald-50 text-emerald-700 border-emerald-200",
    red: "bg-red-50 text-red-700 border-red-200",
    amber: "bg-amber-50 text-amber-700 border-amber-200",
  };
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${tones[tone]}`}
    >
      {children}
    </span>
  );
}

export function Button({
  children,
  onClick,
  variant = "primary",
  type = "button",
  disabled,
  className = "",
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: "primary" | "ghost" | "outline";
  type?: "button" | "submit";
  disabled?: boolean;
  className?: string;
}) {
  const variants: Record<string, string> = {
    primary:
      "bg-gradient-to-b from-gold-light to-gold text-white shadow-gold hover:opacity-95",
    ghost: "text-grafite hover:bg-bege",
    outline: "border border-gold-soft text-gold hover:bg-champagne",
  };
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium transition disabled:opacity-50 disabled:cursor-not-allowed ${variants[variant]} ${className}`}
    >
      {children}
    </button>
  );
}

export function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={`w-full rounded-xl border border-bege-dark bg-white px-4 py-2.5 text-sm text-grafite outline-none transition focus:border-gold focus:ring-2 focus:ring-gold/20 ${
        props.className || ""
      }`}
    />
  );
}

export function Select(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={`w-full rounded-xl border border-bege-dark bg-white px-3 py-2.5 text-sm text-grafite outline-none transition focus:border-gold focus:ring-2 focus:ring-gold/20 ${
        props.className || ""
      }`}
    />
  );
}

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="flex items-center gap-3 text-grafite-soft text-sm">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-gold border-t-transparent" />
      {label || "Carregando…"}
    </div>
  );
}

export function SectionTitle({
  title,
  subtitle,
  right,
}: {
  title: string;
  subtitle?: string;
  right?: ReactNode;
}) {
  return (
    <div className="mb-5 flex items-end justify-between">
      <div>
        <h1 className="font-serif text-2xl text-grafite">{title}</h1>
        {subtitle && (
          <p className="mt-1 text-sm text-grafite-soft">{subtitle}</p>
        )}
      </div>
      {right}
    </div>
  );
}
