// Query Engine — API interna do "cérebro" Lume.
// O Agente consulta SOMENTE estas funções (nunca os arquivos brutos).

export * from "./types.js";
export { loadCore, getSku, getCore, lojaNomeOf, normSku } from "./loadCore.js";
export {
  classifyGiro,
  classifyTendencia,
  giroLabel,
  dashboardTrendCounts,
  qtdNoAno,
  receitaNoAno,
} from "./analytics.js";
export {
  getSkuProfile,
  getSkuTimeline,
  searchProducts,
} from "./sku.js";
export {
  getSkuStorePerformance,
  getStoreRankingForSku,
  getBestStoreForSku,
  getTopProductsByStore,
} from "./stores.js";
export {
  getGroupPerformance,
  compareGroupAcrossYears,
  groupsGrowthBetween,
} from "./groups.js";
export {
  getProductsThatSoldUntilThenStopped,
  getProductsThatStartedSellingAfterYear,
  getProductsWithComeback,
} from "./sales.js";
export {
  compareSkuAcrossStores,
  compareGroupAcrossStores,
} from "./comparisons.js";
export {
  getReference,
  getStores,
  getGroups,
  getStoreById,
  getDashboardSummary,
} from "./ontology.js";
export {
  hasStock,
  reloadStock,
  getStockMeta,
  getCurrentStockBySku,
  getCurrentStockByStore,
  getCurrentStockSummary,
  getStockEntries,
  stockOf,
  stockTotalOf,
  IMPORTED_DIR,
  STOCK_FILE,
} from "./currentStock.js";
export type { StockSnapshot, StockBySku } from "./currentStock.js";
export {
  sugestoesRemanejamento,
  sugestaoReposicao,
  pecasEmLojaSemEmOutra,
  topSkusDoGrupo,
  riscoRuptura,
  deadStock,
  topGrupoLoja,
} from "./operations.js";
