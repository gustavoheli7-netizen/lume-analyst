/** @type {import('next').NextConfig} */
// O backend (Express) roda em outra porta. Em vez de o navegador falar direto
// com ele (o que quebra o acesso via rede, pois "localhost" seria a máquina do
// visitante), o Next faz proxy de /api/* para o backend no próprio host.
// Assim, basta abrir http://<IP-do-PC>:3000 de qualquer dispositivo na rede.
const BACKEND_URL = process.env.BACKEND_URL || "http://127.0.0.1:4000";

const nextConfig = {
  reactStrictMode: true,
  // O proxy padrão do Next desiste em ~30s. Análises profundas do agente (após o
  // usuário confirmar o custo) podem levar mais — sobe para 120s para não dar 500.
  experimental: {
    proxyTimeout: 120_000,
  },
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${BACKEND_URL}/api/:path*`,
      },
    ];
  },
};
export default nextConfig;
