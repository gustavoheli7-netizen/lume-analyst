// Tipos do Query Engine — refletem o schema do Lume Core (não inventar campos).

export interface CustoHistorico {
  ano: number;
  custo_medio: number | null;
  venda_medio: number | null;
  n_vendas: number;
}

export interface Cadastro {
  descricao?: string;
  grupo?: string;
  descricao_grupo?: string;
  categoria?: string;
  subcategoria?: string;
  classificacao?: string;
  linha?: string[];
  peso?: number;
  valor_custo_atual?: number;
  valor_venda_atual?: number;
  identidade_fiscal?: string;
  ncm?: string;
  fornecedor?: string;
}

export interface Historico {
  anos_com_venda: number[];
  total_vendas: number;
  qtd_total_vendida: number;
  receita_total: number;
  lojas: string[];
  custo_historico: CustoHistorico[];
}

export interface PorAno {
  n_vendas: number;
  qtd_vendida: number;
  custo_medio: number | null;
  venda_medio: number | null;
  receita: number;
}

export interface PorLoja {
  qtd_total: number;
  anos: number[];
}

export interface SkuProfile {
  sku: string;
  status: string;
  flags: string[];
  cadastro: Cadastro;
  historico: Historico;
  por_ano: Record<string, PorAno>;
  por_loja: Record<string, PorLoja>;
  in_basic: boolean;
  in_sales: boolean;
}

export interface Reference {
  lojas: { codigo: string; nome: string }[];
  grupos: { codigo: string; descricao_grupo: string }[];
  categorias: { nome: string; cgrupo: string | null }[];
  classificacoes: { nome: string; total_skus: number }[];
  grupos_venda: { nome: string; subtipo: string | null; total_skus: number }[];
  anos: number[];
}

export interface Aggregates {
  gerado_em: string;
  core_path: string;
  totais: {
    skus: number;
    skus_com_cadastro: number;
    skus_com_venda: number;
    skus_sem_venda: number;
    receita_total_historica: number;
    qtd_total_vendida: number;
    n_lojas: number;
    n_grupos: number;
    n_grupos_venda: number;
    n_classificacoes: number;
    anos: number[];
  };
  receita_por_ano: Record<string, number>;
  top_lojas: {
    codigo: string;
    nome: string;
    qtd: number;
    receita_estimada: number;
    skus: number;
  }[];
  top_grupos: {
    grupo: string;
    descricao_grupo: string;
    qtd: number;
    receita: number;
    skus: number;
  }[];
}

export type Giro = "alto" | "medio" | "baixo" | "sem_historico" | "possivel_parada";

export type TendenciaTipo =
  | "crescimento"
  | "estavel"
  | "queda"
  | "vendeu_e_parou"
  | "retomada"
  | "sem_historico";

export interface Tendencia {
  tipo: TendenciaTipo;
  descricao: string;
  ultimo_ano_venda: number | null;
  primeiro_ano_venda: number | null;
  anos_sem_venda_recentes: number;
}

/** Toda resposta do engine carrega a fonte, para honestidade de proveniência. */
export type Fonte = "Basic" | "Sale" | "Ontology" | "Query Engine";
