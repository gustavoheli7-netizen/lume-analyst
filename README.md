# Lume Analyst

Assistente analítico para **estoque, vendas, peças, lojas, anos e giro** de uma rede de varejo de joalheria. Converse em linguagem natural — as respostas vêm **exclusivamente** de um índice de dados determinístico (o **Lume Core**) através de um **Query Engine**, nunca da memória do modelo.

```
Pergunta do usuário → Agent → Query Engine → Ontology + Basic + Sale → Resposta
```

Este é um projeto de demonstração/portfólio. **Todos os dados (lojas, produtos, vendas, estoque) são 100% sintéticos**, gerados por um script determinístico — não há nenhum vínculo com uma operação comercial real.

## Sobre

Uma rede de varejo com múltiplas lojas, milhares de SKUs e anos de histórico de vendas acumula uma quantidade de dados grande demais para ser respondida "de cabeça". Perguntas como "essa peça vende melhor em qual loja?", "o que caiu de vendas depois de 2024?" ou "o que parou de vender e ainda está em estoque?" normalmente exigem cruzar várias planilhas manualmente. Este projeto resolve isso com um agente de IA que só responde depois de consultar um motor de consultas determinístico sobre os dados reais — nunca inventa números, e é honesto sobre o que não sabe.

## Funcionalidades

- **Chat em linguagem natural** — pergunte sobre peças, lojas, grupos e tendências; o agente usa *tool-calling* para consultar o Query Engine antes de responder.
- **Dashboard** — totais, receita por ano, ranking de lojas e de grupos de produto.
- **Ficha de peça (SKU)** — cadastro, histórico de vendas, desempenho por loja, giro e tendência.
- **Comparativos** — SKU, grupo, categoria ou linha entre lojas e entre anos, com variação percentual.
- **Lojas** — desempenho e top produtos por loja.
- **Operações** — sugestões de remanejamento e reposição entre lojas com base em histórico + estoque atual.
- **Importação de estoque** — upload de XLSX/CSV com preview de mapeamento de colunas antes de confirmar.
- **Configurações** — troca de provedor de IA (OpenAI/Anthropic) e modelo pela própria interface, com teste de conexão.
- **Modo local** — sem nenhuma chave de IA configurada, o chat ainda responde de forma determinística direto do Query Engine.
- **Autenticação** — login único protegido por hash (scrypt) + sessão assinada (HMAC).

## Tecnologias

- **Frontend:** Next.js (App Router) + TypeScript + TailwindCSS + Recharts + Lucide
- **Backend:** Node.js + Express + TypeScript
- **IA:** [Claude (Anthropic API)](https://www.anthropic.com) e [OpenAI API](https://openai.com), com *tool-calling* e streaming (SSE)
- **Dados:** índice JSON pré-computado (sem banco de dados) para consultas determinísticas de baixa latência

## Arquitetura

```
Lume Core (dados brutos, opcional)
   │  scripts/build-index.mjs
   ▼
data/*.json — índice compacto e pré-agregado (ou dataset sintético via generate-demo-data.mjs)
   │  loadCore()
   ▼
Query Engine (backend/src/query-engine) — funções determinísticas: sku, sales,
stores, groups, comparisons, analytics, ontology
   │  tool-calling
   ▼
Agente (backend/src/agent) — chama as tools do Query Engine, nunca lê os dados brutos
   │  REST + SSE
   ▼
Frontend (Next.js)
```

**Segurança de chave de API:** o frontend nunca tem acesso a nenhuma chave de IA. Toda chamada a Anthropic/OpenAI acontece no backend, usando variáveis de ambiente (`backend/.env`, nunca versionado) ou uma configuração salva em disco no servidor (`data/provider-config.json`, também nunca versionada e nunca devolvida ao navegador — a tela de Configurações só recebe uma versão mascarada da chave).

```
Frontend  →  Backend (Express)  →  Anthropic / OpenAI
```

## IA

O agente (`backend/src/agent`) usa *tool-calling*: antes de responder qualquer pergunta analítica, ele é obrigado a chamar uma das ~20 ferramentas determinísticas do Query Engine (ficha de peça, melhor loja para uma peça, comparação entre lojas/anos, detecção de "vendia e parou", sugestão de reposição, etc.). Isso evita alucinação de números — o modelo formata e interpreta, mas nunca inventa um dado que não veio da consulta. O sistema também diferencia explicitamente **dado confirmado**, **dado estimado** e **dado ausente**, e cita a fonte em cada resposta.

## Segurança

Este projeto utiliza exclusivamente dados sintéticos para fins de demonstração.

Nenhuma credencial real está presente neste repositório. As chaves de IA ficam apenas em `backend/.env` (nunca versionado — veja `backend/.env.example`) ou na tela de Configurações (salvas só no servidor). O login (`data/auth-config.json`) é gerado localmente via script, guarda apenas hash da senha (scrypt) + segredo de assinatura (HMAC), e também nunca é versionado.

## Screenshots

> Interface real rodando localmente com o dataset de demonstração. **Todos os números são sintéticos** (600 SKUs, 6 lojas fictícias, 2019–2026).

### Dashboard

Totais da rede, receita por ano e ranking de lojas e de grupos de produto — tudo servido pelo Query Engine, sem banco de dados.

![Dashboard do Lume Analyst](docs/images/dashboard.png)

### Chat analítico (tool-calling)

O agente é obrigado a chamar as ferramentas do Query Engine antes de responder (aqui, `melhor_loja_para_peca`, `estoque_atual_peca` e `comparar_grupo_entre_lojas`). Sem chave de IA configurada, o chat continua respondendo em **modo local determinístico**, direto do Query Engine.

![Chat analítico com tool-calling](docs/images/chat.png)

### Comparativos entre anos

Grupos de produto que mais cresceram e mais caíram entre dois anos, com variação percentual. A aba "Grupo entre lojas" faz o mesmo cruzamento por unidade.

![Comparativo de grupos entre anos](docs/images/comparativos.png)

### Ficha de peça (SKU)

Custo, preço, giro, ano de maior venda, estoque atual e tendência (inclui detecção de "vendia e parou / retomou"), com vendas por ano.

![Ficha completa de um SKU](docs/images/sku.png)

### Operações

Sugestões de remanejamento, risco de ruptura, dead stock e reposição por loja — cruzando o estoque atual importado com o histórico de vendas, cada linha com nível de confiança e motivo.

![Sugestões operacionais](docs/images/operacoes.png)

## Como executar

Pré-requisitos: **Node 18+**.

```bash
# 1) Instalar tudo e gerar o dataset de demonstração sintético (uma vez)
npm run setup

# 2) Configurar o login (uma vez) — pede usuário e senha no terminal
cd backend && node scripts/setup-auth.mjs && cd ..

# 3) Configurar as variáveis de ambiente do backend (veja abaixo)
cp backend/.env.example backend/.env

# 4) Subir o backend (porta 4000) — em um terminal
npm run dev:backend

# 5) Subir o frontend (porta 3000) — em outro terminal
npm run dev:frontend
```

Acesse **http://localhost:3000** e faça login com o usuário criado no passo 2.

No Windows, `instalar.bat` (uma vez) e `iniciar.bat` (todo dia) automatizam os passos acima.

> O dataset em `data/` já vem sintético e versionado no repositório, então o dashboard funciona assim que o projeto sobe — não é necessário importar nenhum arquivo real. Para regenerar o dataset sintético (por exemplo, com outra seed): `npm --prefix backend run generate:demo-data`.

### Variáveis de ambiente (backend)

Copie `backend/.env.example` para `backend/.env`:

```env
OPENAI_API_KEY=your_openai_api_key_here
OPENAI_MODEL=gpt-4.1-mini
ANTHROPIC_API_KEY=your_anthropic_api_key_here
ANTHROPIC_MODEL=claude-sonnet-5
DEFAULT_PROVIDER=anthropic
PORT=4000
```

As chaves também podem ser cadastradas pela tela **Configurações**, salvas só no backend (`data/provider-config.json`, nunca exposto ao navegador). Sem nenhuma chave configurada, o chat continua funcionando em **modo local** (respostas determinísticas direto do Query Engine).

## O dado (dataset sintético)

| | |
|---|---|
| SKUs (produtos) | 600, gerados sinteticamente |
| Lojas | 6 — fictícias (Loja Centro, Norte, Sul, Leste, Oeste, Litoral) |
| Anos | 2019–2026 |
| Grupos · Linhas · Classificações | 20 · 8 · 10 |

O dataset é gerado por `backend/scripts/generate-demo-data.mjs`, com um gerador pseudoaleatório de seed fixa (reprodutível) — lojas, categorias, grupos de produto, preços, custos e histórico de vendas são inteiramente inventados, apenas estruturados no mesmo formato que o Query Engine espera.

**Estoque atual:** camada separada (`data/imported/`), pensada para ser carregada via upload de XLSX/CSV (tela *Importar*) e cruzada com o histórico de vendas sem alterar o índice principal.

## API REST (principais rotas)

| Método | Rota | Descrição |
|---|---|---|
| GET | `/api/health` | status + tamanho do índice |
| GET | `/api/dashboard` | totais, receita/ano, top lojas/grupos, tendências |
| GET | `/api/sku/:sku` | ficha completa da peça |
| GET | `/api/sku/:sku/timeline` | vendas por ano |
| GET | `/api/sku/:sku/stores` | desempenho por loja (ranking) |
| GET | `/api/sku/:sku/best-store` | loja recomendada + motivos + ressalvas |
| GET | `/api/groups/:groupId` | desempenho de um grupo |
| GET | `/api/groups-growth?de=&ate=` | crescimento/queda de todos os grupos |
| GET | `/api/stores` · `/api/stores/:id/top` | lojas · top produtos da loja |
| POST | `/api/compare` | SKU entre lojas · grupo entre lojas/anos |
| POST | `/api/analyze` | `vendeu_e_parou` · `comecou_depois` · `retomada` · `grupos_crescimento` |
| POST | `/api/import/preview` | lê o XLSX/CSV, detecta colunas e sugere mapeamento (não persiste) |
| POST | `/api/import/commit` | processa, casa SKUs com o índice e grava o snapshot de estoque |
| GET | `/api/import/history` | histórico de importações |
| GET | `/api/current-stock/summary` | resumo do estoque atual (total, por loja) |
| GET | `/api/current-stock/sku/:sku` · `/store/:id` | estoque de uma peça · de uma loja |
| POST | `/api/chat` | agente (GPT/Claude/local) |
| GET/POST | `/api/config/providers` · `/api/config/test` | provedores |

## Exemplos de perguntas

- "Qual unidade apresentou maior crescimento em 2026?"
- "Compare o desempenho de 2025 com 2026."
- "Quais categorias apresentaram queda nas vendas?"
- "Qual unidade possui melhor desempenho?"
- "Compare anéis entre Loja Centro e Loja Norte."
- "Quais peças vendiam bem e pararam de sair?"

## Análises suportadas

1. **Ficha da peça** — cadastro, histórico, lojas, ano de maior venda, anos de queda, giro, tendência.
2. **Melhor loja para a peça** — recência + volume + consistência, com motivos e confiança.
3. **Vendia bem e parou** — detecção de padrão temporal por SKU.
4. **Comparação entre lojas** — SKU, grupo, categoria e linha.
5. **Comparação entre anos** — grupos que cresceram/caíram, peças que começaram/pararam.
6. **Estoque atual + vendas** — cruza estoque atual (quando importado) com o histórico de vendas.

## Autor

**Gustavo Heli**

- GitHub: [github.com/gustavoheli7-netizen](https://github.com/gustavoheli7-netizen)
- LinkedIn: [linkedin.com/in/gustavo-heli](https://www.linkedin.com/in/gustavo-heli/)
