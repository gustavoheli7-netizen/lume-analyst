import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // Identidade Lume
        gold: {
          DEFAULT: "#B8924A",
          light: "#C9A24B",
          soft: "#D9C18A",
        },
        champagne: "#EFE4CB",
        bege: {
          DEFAULT: "#F7F2E8",
          dark: "#EFE7D6",
        },
        grafite: {
          DEFAULT: "#2A2723",
          light: "#4A453E",
          soft: "#6B655B",
        },
      },
      fontFamily: {
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
        serif: ["var(--font-serif)", "Georgia", "serif"],
      },
      boxShadow: {
        card: "0 1px 3px rgba(42,39,35,0.06), 0 8px 24px rgba(42,39,35,0.05)",
        gold: "0 4px 20px rgba(184,146,74,0.25)",
      },
    },
  },
  plugins: [],
};
export default config;
