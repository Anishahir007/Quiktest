/**
 * GST Calculation Utility based on Price Slabs
 * Rule: 
 * - Unit Price < 2500: 5% GST
 * - Unit Price >= 2500: 18% GST
 * 
 * State-based GST Split:
 * - Same State (Intra-state): CGST + SGST (50-50 split)
 * - Different State (Inter-state): IGST (full amount)
 */

export const GST_SLABS = {
  LOW: { threshold: 2500, rate: 0.05 },
  HIGH: { rate: 0.18 }
};

/**
 * Normalizes state name for comparison (handles Rajasthan, RAJASTHAN, RJ, etc.)
 * Returns uppercase normalized state name
 */
export function normalizeState(state: string | null | undefined): string {
  if (!state) return '';
  
  const normalized = String(state).trim().toUpperCase();
  
  // State code to full name mapping
  const stateMap: Record<string, string> = {
    'RJ': 'RAJASTHAN',
    'MH': 'MAHARASHTRA',
    'DL': 'DELHI',
    'UP': 'UTTAR PRADESH',
    'TN': 'TAMIL NADU',
    'KA': 'KARNATAKA',
    'GJ': 'GUJARAT',
    'PB': 'PUNJAB',
    'HR': 'HARYANA',
    'WB': 'WEST BENGAL',
    'MP': 'MADHYA PRADESH',
    'AP': 'ANDHRA PRADESH',
    'TG': 'TELANGANA',
    'OR': 'ODISHA',
    'KL': 'KERALA',
    'BR': 'BIHAR',
    'AS': 'ASSAM',
    'JH': 'JHARKHAND',
    'UT': 'UTTARAKHAND',
    'CT': 'CHHATTISGARH',
    'HP': 'HIMACHAL PRADESH',
    'GA': 'GOA',
    'AN': 'ANDAMAN AND NICOBAR ISLANDS',
    'AR': 'ARUNACHAL PRADESH',
    'CH': 'CHANDIGARH',
    'DH': 'DADRA AND NAGAR HAVELI AND DAMAN AND DIU',
    'JK': 'JAMMU AND KASHMIR',
    'LA': 'LADAKH',
    'LD': 'LAKSHADWEEP',
    'MN': 'MANIPUR',
    'ML': 'MEGHALAYA',
    'MZ': 'MIZORAM',
    'NL': 'NAGALAND',
    'PY': 'PUDUCHERRY',
    'SK': 'SIKKIM',
    'TR': 'TRIPURA'
  };

  // Check if it's a state code
  if (stateMap[normalized]) {
    return stateMap[normalized];
  }

  // Return uppercase version for comparison
  return normalized;
}

/**
 * Determines if transaction is intra-state or inter-state
 * @param supplierState - State of supplier/store
 * @param placeOfSupplyState - State of place of supply/customer/vendor
 * @returns 'intrastate' if same state, 'interstate' if different state
 */
export function determineGstSplit(
  supplierState: string | null | undefined,
  placeOfSupplyState: string | null | undefined
): 'intrastate' | 'interstate' {
  if (!supplierState || !placeOfSupplyState) return 'interstate';
  
  // Normalize both states for accurate comparison
  const normalizedSupplier = normalizeState(supplierState);
  const normalizedPlace = normalizeState(placeOfSupplyState);
  
  // Check if both are Indian states (not exports)
  if (normalizedSupplier === 'EXPORT' || normalizedPlace === 'EXPORT' || 
      normalizedSupplier === '' || normalizedPlace === '') {
    return 'interstate'; // Exports are treated as interstate for GST calculation
  }
  
  // Compare normalized states
  return normalizedSupplier === normalizedPlace ? 'intrastate' : 'interstate';
}

/**
 * Helper function to round to 2 decimal places
 */
function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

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
 * 
 * @param totalLineAmount - Total line amount
 * @param totalUnitPrice - Unit price for GST rate calculation
 * @param mode - 'inclusive' or 'exclusive' pricing
 * @param pieceCount - Number of pieces (for sets)
 * @param supplierState - (Optional) State of supplier/store for CGST/SGST/IGST split
 * @param placeOfSupplyState - (Optional) State of place of supply/customer/vendor for CGST/SGST/IGST split
 * @returns Object with baseAmount, gstAmount, totalWithGst, rate, and optionally cgst, sgst, igst
 */
export function calculateGstComponents(
  totalLineAmount: number, 
  totalUnitPrice: number, 
  mode: 'inclusive' | 'exclusive', 
  pieceCount: number = 1,
  supplierState?: string | null,
  placeOfSupplyState?: string | null
) {
  const rate = getGstRate(totalUnitPrice, pieceCount);
  let baseAmount = 0;
  let gstAmount = 0;
  let totalWithGst = 0;
  
  if (mode === 'inclusive') {
    // Amount already includes GST
    gstAmount = round2(totalLineAmount - (totalLineAmount / (1 + rate)));
    baseAmount = round2(totalLineAmount - gstAmount);
    totalWithGst = totalLineAmount;
  } else {
    // Amount is base price, GST needs to be added
    baseAmount = totalLineAmount;
    gstAmount = round2(totalLineAmount * rate);
    totalWithGst = round2(totalLineAmount + gstAmount);
  }

  const result: any = {
    baseAmount,
    gstAmount,
    totalWithGst,
    rate: Math.round(rate * 100)
  };

  // If states provided, calculate CGST/SGST/IGST split
  if (supplierState !== undefined && placeOfSupplyState !== undefined) {
    const isIntrastate = determineGstSplit(supplierState, placeOfSupplyState) === 'intrastate';
    
    if (isIntrastate) {
      // CGST + SGST (50-50 split)
      const halfTax = round2(gstAmount / 2);
      const adjustment = gstAmount - (halfTax * 2); // Handle rounding
      result.cgst = halfTax + adjustment;
      result.sgst = halfTax;
      result.igst = 0;
    } else {
      // IGST
      result.cgst = 0;
      result.sgst = 0;
      result.igst = gstAmount;
    }
  }

  return result;
}

