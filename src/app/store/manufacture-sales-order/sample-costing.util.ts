/**
 * Aligns with manufacture-sampling cost sheet: per-piece consumption in `details`
 * (qty per garment) × `unitPrice` for each fabric / trim / accessory row.
 */
export interface MaterialCostBreakdown {
  fabricCostPerPiece: number;
  trimCostPerPiece: number;
  accessoriesCostPerPiece: number;
  materialCostPerPiece: number;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function sumRowCosts(rows: any[] | undefined): number {
  return (rows || []).reduce((acc, r) => {
    const qty = parseFloat(String(r?.details ?? '0').replace(/,/g, '')) || 0;
    const price = Number(r?.unitPrice) || 0;
    return acc + qty * price;
  }, 0);
}

/** Material cost per piece from Sample Cost Sheet BOM rows */
export function computeMaterialCostPerPieceFromSampleRows(
  fabrics: any[] | undefined,
  trims: any[] | undefined,
  accessories: any[] | undefined
): MaterialCostBreakdown {
  const fabricCostPerPiece = round2(sumRowCosts(fabrics));
  const trimCostPerPiece = round2(sumRowCosts(trims));
  const accessoriesCostPerPiece = round2(sumRowCosts(accessories));
  const materialCostPerPiece = round2(
    fabricCostPerPiece + trimCostPerPiece + accessoriesCostPerPiece
  );
  return {
    fabricCostPerPiece,
    trimCostPerPiece,
    accessoriesCostPerPiece,
    materialCostPerPiece,
  };
}
