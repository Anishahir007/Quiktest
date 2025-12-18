/**
 * GST Calculation Utility based on Price Slabs
 * Rule: 
 * - Unit Price < 2500: 5% GST
 * - Unit Price >= 2500: 18% GST
 */

export const GST_SLABS = {
  LOW: { threshold: 2500, rate: 0.05 },
  HIGH: { rate: 0.18 }
};

/**
 * Determines the GST rate based on the unit price.
 * If the product is a set, the rate is determined by the price per piece.
 */
export function getGstRate(totalUnitPrice: number, pieceCount: number = 1): number {
  if (totalUnitPrice <= 0) return 0;
  const pricePerPiece = totalUnitPrice / (pieceCount || 1);
  return pricePerPiece < GST_SLABS.LOW.threshold ? GST_SLABS.LOW.rate : GST_SLABS.HIGH.rate;
}

/**
 * Calculates GST components for a given total line amount and the unit price of that line.
 * pieceCount should be the number of individual products within that single unit (e.g., 3 for a 3-piece set).
 */
export function calculateGstComponents(totalLineAmount: number, totalUnitPrice: number, mode: 'inclusive' | 'exclusive', pieceCount: number = 1) {
  const rate = getGstRate(totalUnitPrice, pieceCount);
  
  if (mode === 'inclusive') {
    // Amount already includes GST
    const gstAmount = Math.round((totalLineAmount - (totalLineAmount / (1 + rate))) * 100) / 100;
    const baseAmount = Math.round((totalLineAmount - gstAmount) * 100) / 100;
    return {
      baseAmount,
      gstAmount,
      rate: Math.round(rate * 100)
    };
  } else {
    // Amount is base price, GST needs to be added
    const gstAmount = Math.round((totalLineAmount * rate) * 100) / 100;
    const totalWithGst = Math.round((totalLineAmount + gstAmount) * 100) / 100;
    return {
      baseAmount: totalLineAmount,
      gstAmount,
      totalWithGst,
      rate: Math.round(rate * 100)
    };
  }
}

