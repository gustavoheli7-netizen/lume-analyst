# Deploy — demo pública do Lume Analyst

> Objetivo: publicar uma demonstração **segura** (dataset 100% sintético, sem chaves de IA obrigatórias). O chat roda em **modo local determinístico** quando não há chave configurada.
>
> **Este arquivo é o roteiro. O deploy em si precisa da sua conta no provedor de hospedagem — não dá para automatizar sem seu login.**

## Análise das opções

| Opção | Viável? | Observação |
|---|---|---|
| **1. Demo pública funcionando** | ✅ Recomendada | Backend + frontend em serviços web gratuitos. Sem segredos. |
| 2. Só modo local + dados sintéticos | ✅ (é o default da opção 1) | A opção 1 já sobe assim se você não configurar `ANTHROPIC_API_KEY`. |
| 3. Vídeo/GIF | Alternativa | Só se não quiser manter um serviço no ar. Os screenshots já cobrem o essencial. |

Recomendo a **opção 1** sem chave de IA: risco praticamente zero (dados sintéticos, API só-leitura), e continua demonstrando o produto (dashboard, comparativos, operações, e o chat em modo local com tool-calling visível).

## A decisão que é sua: login

O frontend tem um `AuthGate` que pede login. Escolha **A** ou **B**:

- **A — Demo com login fixo (recomendado):** defina `LUME_DEMO_USER` e `LUME_DEMO_PASS` no serviço da API. O build roda `scripts/setup-auth-ci.mjs` e gera o `data/auth-config.json` (só hash). Depois, coloque as credenciais em destaque no topo do `README.md` e/ou na tela de login.
- **B — Demo aberta:** deixe `LUME_DEMO_USER`/`LUME_DEMO_PASS` em branco. A **API** sobe sem auth, mas o **frontend ainda mostra a tela de login** — nesse caso é preciso um pequeno ajuste no `frontend/components/AuthGate.tsx` para liberar quando não há auth (checar um endpoint tipo `/api/auth/enabled`). Não incluí esse ajuste para não mudar o comportamento atual sem sua confirmação.

> Enquanto a decisão não for tomada, **a demo não está publicada** — não afirme que está.

## Passo a passo (Render — grátis, sem cartão)

Já existe um `render.yaml` (Blueprint) na raiz. Ele **não** foi testado num deploy real; é um ponto de partida.

1. Suba as branches/PRs de docs desta rodada para a `main` (senão o README publicado ainda terá o placeholder de screenshots).
2. Em <https://render.com> → **New → Blueprint** → conecte `gustavoheli7-netizen/lume-analyst` → **Apply**. Ele cria `lume-analyst-api` e `lume-analyst-web`.
3. No serviço **`lume-analyst-api`**, em *Environment*:
   - Opção A: `LUME_DEMO_USER = demo` e `LUME_DEMO_PASS = <uma senha forte só desta demo>`.
   - (Opcional) `ANTHROPIC_API_KEY` se quiser o agente em linguagem natural. **Não** cole a chave em lugar nenhum do repositório.
   - Deploy. Confira `https://lume-analyst-api.onrender.com/api/health` → deve responder JSON com `status: "ok"`.
4. No serviço **`lume-analyst-web`**, em *Environment*, defina `NEXT_PUBLIC_API_URL = https://lume-analyst-api.onrender.com` (a URL real da API). Faça **Manual Deploy → Clear build cache & deploy** (essa env é lida em build).
5. Abra a URL do `lume-analyst-web`. Valide:
   - Dashboard carrega números (600 SKUs, 6 lojas).
   - `/comparativos`, `/operacoes`, `/sku` funcionam.
   - Chat responde (modo local, ou linguagem natural se pôs a chave).
   - **Confirme que o rodapé/So dado é o sintético** (Loja Centro/Norte/Sul/Leste/Oeste/Litoral, anos 2019–2026).

### Alternativa: Vercel (front) + Render (API)

Front na Vercel (framework Next.js detectado automaticamente), com `NEXT_PUBLIC_API_URL` apontando para a API no Render. Mesmo resultado; a Vercel não hiberna o front.

## Depois que estiver no ar (faça você, ou me diga a URL que eu atualizo os PRs)

- [ ] Testar a URL (frontend e `/api/health`).
- [ ] Confirmar dataset sintético.
- [ ] Adicionar o link da demo no `README.md` (topo) — se escolheu a opção A, incluir as credenciais.
- [ ] `gh repo edit gustavoheli7-netizen/lume-analyst --homepage "<URL da demo>"`.
- [ ] Adicionar o link no `README.md` do perfil (`gustavoheli7-netizen/gustavoheli7-netizen`), junto do 📸 Screenshots.

## O que NÃO fazer

- Não versionar `backend/.env`, `data/auth-config.json` nem `data/provider-config.json` (todos já no `.gitignore`).
- Não colar `ANTHROPIC_API_KEY`/`OPENAI_API_KEY` em `render.yaml`, README, issues ou commits — só no painel de *Environment* do provedor.
