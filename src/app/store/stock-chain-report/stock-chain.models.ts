export type StockMetric = { qty: number; value: number };

export interface StockChainSourceRow {
  division: string;
  department: string;
  opening: StockMetric;
  sales: StockMetric;
  salesReturn: StockMetric;
  purchaseReceipt: StockMetric;
  purchaseReturn: StockMetric;
  transferIn: StockMetric;
  transferOut: StockMetric;
  stockAdj: StockMetric;
}
