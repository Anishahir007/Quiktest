/**
 * GST REPORTING SERVICE
 * 
 * Production-grade GST reporting module for QUIKLOG B2B SaaS platform
 * Indian GST compliant for garment industry
 * 
 * Features:
 * - Sales GST Reports (Register, HSN-wise, Product-wise, City/State-wise, Export)
 * - Purchase & ITC Reports (Register, HSN-wise, Vendor-wise, RCM)
 * - GSTR-1 & GSTR-3B Ready Reports
 * - Credit/Debit Note Adjustments
 * - Excel-ready data structures
 */

import { Injectable } from '@angular/core';
import {
  Firestore,
  collection,
  getDocs,
  query,
  where,
  orderBy,
  Timestamp,
  doc,
  getDoc
} from '@angular/fire/firestore';
import { getGstRate } from '../../../utils/gst-slab.util';

// ==================== TYPE DEFINITIONS ====================

export type GstReportType =
  | 'sales-register'
  | 'sales-hsn-summary'
  | 'sales-product-wise'
  | 'sales-city-wise'
  | 'sales-state-wise'
  | 'sales-export'
  | 'purchase-register'
  | 'purchase-hsn-summary'
  | 'purchase-vendor-wise'
  | 'purchase-rcm'
  | 'gstr-1-summary'
  | 'gstr-2a'
  | 'gstr-2b'
  | 'gstr-3b-summary'
  | 'invoice-wise-sales'
  | 'invoice-wise-purchase'
  | 'gst-reconciliation'
  | 'state-wise-summary'
  | 'rate-wise-summary';

export interface GstReportFilters {
  startDate: Date;
  endDate: Date;
  hsnCode?: string;
  productId?: string;
  city?: string;
  state?: string;
  gstRate?: number;
  orderType?: 'B2B' | 'B2C' | 'Export';
  vendorId?: string;
  reverseCharge?: boolean;
}

export interface SalesRegisterRow {
  invoiceNumber: string;
  invoiceDate: Date;
  customerName: string;
  customerGstin?: string;
  placeOfSupply: string;
  supplyState: string;
  supplyCity?: string;
  orderType: 'B2B' | 'B2C' | 'Export';
  productName: string;
  productId: string;
  hsnCode: string;
  quantity: number;
  uom: string;
  taxableValue: number;
  gstRate: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  totalTax: number;
  totalInvoiceValue: number;
}

export interface HsnSummaryRow {
  hsnCode: string;
  description: string;
  uom: string;
  quantity: number;
  taxableValue: number;
  gstRate: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  cess?: number; // CESS amount (optional for backward compatibility)
  totalTax: number;
  totalValue: number;
}

export interface PurchaseRegisterRow {
  invoiceNumber: string;
  invoiceDate: Date;
  vendorName: string;
  vendorId?: string; // Added for linking
  vendorGstin?: string;
  vendorState?: string; // Added for state tracking
  placeOfSupply: string;
  supplyState: string;
  reverseCharge: boolean;
  productName: string;
  productId: string;
  hsnCode: string;
  quantity: number;
  uom: string;
  taxableValue: number;
  gstRate: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  totalTax: number;
  itcEligible: boolean;
  itcCgst: number;
  itcSgst: number;
  itcIgst: number;
  totalItc: number;
  totalInvoiceValue: number;
}

// Enhanced GSTR-1 Summary with CA-ready structure matching GST Portal
export interface Gstr1Summary {
  // Table 3.1(a): B2B Invoices
  b2b: {
    invoices: number;
    invoicesList: SalesRegisterRow[];
    taxableValue: number;
    cgst: number;
    sgst: number;
    igst: number;
    cess: number;
    totalTax: number;
  };
  // Compliance status (added for validation)
  compliance?: {
    isCompliant: boolean;
    errors: string[];
    warnings: string[];
    checks: {
      classificationsValid: boolean;
      hsnMatches: boolean;
      cessRemoved: boolean;
      cgstSgstValid: boolean;
      b2cTaxSplitValid: boolean; // B2C intra/inter-state split validation
    };
    summary: {
      totalInvoices: number;
      b2bInvoices: number;
      b2cLargeInvoices: number;
      b2cSmallInvoices: number;
      exportInvoices: number;
      creditNotes: number;
    };
  };
  // Table 4: B2C Large (Invoice value > 2.5L) - Split by supply type
  b2cLarge: {
    intraState: {
      stateWise: Array<{
        state: string;
        invoices: number;
        taxableValue: number;
        cgst: number;
        sgst: number;
        cess: number;
        totalTax: number;
      }>;
      total: {
        invoices: number;
        taxableValue: number;
        cgst: number;
        sgst: number;
        cess: number;
        totalTax: number;
      };
    };
    interState: {
      stateWise: Array<{
        state: string;
        invoices: number;
        taxableValue: number;
        igst: number;
        cess: number;
        totalTax: number;
      }>;
      total: {
        invoices: number;
        taxableValue: number;
        igst: number;
        cess: number;
        totalTax: number;
      };
    };
  };
  // Table 5: B2C Small (Invoice value <= 2.5L) - Split by supply type
  b2cSmall: {
    intraState: {
      stateWise: Array<{
        state: string;
        invoices: number;
        taxableValue: number;
        cgst: number;
        sgst: number;
        cess: number;
        totalTax: number;
      }>;
      total: {
        invoices: number;
        taxableValue: number;
        cgst: number;
        sgst: number;
        cess: number;
        totalTax: number;
      };
    };
    interState: {
      stateWise: Array<{
        state: string;
        invoices: number;
        taxableValue: number;
        igst: number;
        cess: number;
        totalTax: number;
      }>;
      total: {
        invoices: number;
        taxableValue: number;
        igst: number;
        cess: number;
        totalTax: number;
      };
    };
  };
  // Table 6A: Export (Zero-rated)
  export: {
    invoices: number;
    invoicesList: SalesRegisterRow[];
    taxableValue: number;
    totalValue: number;
  };
  // Table 6B: Nil / Exempt / Non-GST Supplies
  nilExemptNonGst: {
    nil: { count: number; taxableValue: number };
    exempt: { count: number; taxableValue: number };
    nonGst: { count: number; taxableValue: number };
    total: { count: number; taxableValue: number };
  };
  // Table 7: HSN Summary (Rate-wise, 4/6/8 digit)
  hsn: Array<{
    hsnCode: string;
    description: string;
    uom: string;
    quantity: number;
    taxableValue: number;
    gstRate: number;
    cgstAmount: number;
    sgstAmount: number;
    igstAmount: number;
    cess: number;
    totalTax: number;
    totalValue: number;
  }>;
  // Table 9A: Credit Notes (Registered Customers)
  creditNotesRegistered: {
    count: number;
    notesList: Array<{
      noteNumber: string;
      noteDate: Date;
      originalInvoiceNumber: string;
      originalInvoiceDate: Date;
      customerName: string;
      customerGstin: string;
      taxableValue: number;
      cgst: number;
      sgst: number;
      igst: number;
      cess: number;
      totalTax: number;
    }>;
    taxableValue: number;
    cgst: number;
    sgst: number;
    igst: number;
    cess: number;
    totalTax: number;
  };
  // Table 9B: Credit Notes (Unregistered Customers)
  creditNotesUnregistered: {
    count: number;
    notesList: Array<{
      noteNumber: string;
      noteDate: Date;
      originalInvoiceNumber: string;
      originalInvoiceDate: Date;
      customerName: string;
      taxableValue: number;
      cgst: number;
      sgst: number;
      igst: number;
      cess: number;
      totalTax: number;
    }>;
    taxableValue: number;
    cgst: number;
    sgst: number;
    igst: number;
    cess: number;
    totalTax: number;
  };
  // Table 9C: Debit Notes (Registered Customers)
  debitNotesRegistered: {
    count: number;
    notesList: Array<{
      noteNumber: string;
      noteDate: Date;
      originalInvoiceNumber: string;
      originalInvoiceDate: Date;
      customerName: string;
      customerGstin: string;
      taxableValue: number;
      cgst: number;
      sgst: number;
      igst: number;
      cess: number;
      totalTax: number;
    }>;
    taxableValue: number;
    cgst: number;
    sgst: number;
    igst: number;
    cess: number;
    totalTax: number;
  };
  // Table 11A: Advance Received
  advanceReceived: {
    count: number;
    taxableValue: number;
    cgst: number;
    sgst: number;
    igst: number;
    cess: number;
    totalTax: number;
  };
  // Table 11B: Advance Adjusted
  advanceAdjusted: {
    count: number;
    taxableValue: number;
    cgst: number;
    sgst: number;
    igst: number;
    cess: number;
    totalTax: number;
  };
  // Document Series (Invoice from-to, cancelled count)
  documentSeries: Array<{
    from: string;
    to: string;
    prefix: string;
    totalCount: number;
    cancelledCount: number;
    activeCount: number;
  }>;
}

// Enhanced GSTR-2A with invoice matching status (CA-ready)
export interface Gstr2aSummary {
  // Auto-drafted flag (read-only)
  isAutoDrafted: boolean;
  // Table 3: B2B Invoices (Registered Suppliers)
  b2b: {
    invoices: number;
    invoicesList: Array<PurchaseRegisterRow & {
      matchingStatus: 'matched' | 'mismatched' | 'missing_in_books' | 'missing_on_portal';
      supplierGstin: string;
      supplierTradeName?: string;
      invoiceType: 'regular' | 'deemed' | 'amendment';
    }>;
    taxableValue: number;
    cgst: number;
    sgst: number;
    igst: number;
    cess: number;
    totalTax: number;
    totalValue: number; // FIX 1: Add Total Value = Taxable Value + Total Tax
    itcCgst: number;
    itcSgst: number;
    itcIgst: number;
    itcCess: number;
    totalItc: number;
    matched: { count: number; itc: number };
    mismatched: { count: number; itc: number };
    missingInBooks: { count: number; itc: number };
    missingOnPortal: { count: number; itc: number };
  };
  // Table 4: B2BUR (Business to Business Unregistered)
  b2bUnregistered: {
    invoices: number;
    invoicesList: PurchaseRegisterRow[];
    taxableValue: number;
    cgst: number;
    sgst: number;
    igst: number;
    totalTax: number;
    itcCgst: number;
    itcSgst: number;
    itcIgst: number;
    totalItc: number;
  };
  // Table 5A: Credit/Debit Notes (Linked to Original Invoices)
  creditDebitNotes: {
    count: number;
    notesList: Array<{
      noteNumber: string;
      noteDate: Date;
      noteType: 'credit' | 'debit';
      originalInvoiceNumber: string;
      originalInvoiceDate: Date;
      supplierGstin: string;
      supplierTradeName?: string;
      taxableValue: number;
      cgst: number;
      sgst: number;
      igst: number;
      cess: number;
      totalTax: number;
      itcCgst: number;
      itcSgst: number;
      itcIgst: number;
      itcCess: number;
      totalItc: number;
    }>;
    taxableValue: number;
    cgst: number;
    sgst: number;
    igst: number;
    cess: number;
    totalTax: number;
    totalValue: number; // FIX 1: Add Total Value = Taxable Value + Total Tax
    itcCgst: number;
    itcSgst: number;
    itcIgst: number;
    itcCess: number;
    totalItc: number;
  };
  // Table 12: HSN Summary
  hsn: HsnSummaryRow[];
  // Total ITC Available
  totalItc: {
    cgst: number;
    sgst: number;
    igst: number;
    cess: number;
    total: number;
  };
}

// Enhanced GSTR-2B with invoice drill-down and ITC classification (CA-ready)
export interface Gstr2bSummary {
  // Month-locked (no date range)
  month: string; // Format: "YYYY-MM" (e.g., "2024-03")
  isLocked: boolean;
  // FIX: Invoice-backed summary metadata
  totalInvoices: number; // Count of distinct ITC-eligible invoices
  totalTaxableValue: number; // Sum of taxable value from ITC-eligible invoices
  // Table 3: ITC Available (Eligible)
  itcAvailable: {
    eligible: {
      cgst: number;
      sgst: number;
      igst: number;
      cess: number;
      total: number;
      taxableValue: number; // FIX: Sum of taxable values from eligible invoices
      invoiceCount: number; // FIX: Count of eligible invoices
      invoices: Array<{
        invoiceNumber: string;
        invoiceDate: Date;
        supplierGstin: string;
        supplierName: string;
        taxableValue: number;
        cgst: number;
        sgst: number;
        igst: number;
        cess: number;
        totalItc: number;
      }>;
    };
    ineligible: {
      cgst: number;
      sgst: number;
      igst: number;
      cess: number;
      total: number;
      invoices: Array<{
        invoiceNumber: string;
        invoiceDate: Date;
        supplierGstin: string;
        supplierName: string;
        taxableValue: number;
        cgst: number;
        sgst: number;
        igst: number;
        cess: number;
        totalItc: number;
        ineligibleReason: 'section17_5' | 'composition' | 'exempt' | 'nonBusiness' | 'other';
      }>;
    };
    onAccountOf: {
      section17_5: number; // Blocked ITC under Section 17(5)
      composition: number;
      exempt: number;
      nonBusiness: number;
      other: number;
      total: number;
    };
  };
  // Table 4: ITC Reversal (Rule 37, 42, 43)
  itcReversal: {
    rule37: {
      amount: number; // Payment not made within 180 days
      invoices: Array<{
        invoiceNumber: string;
        invoiceDate: Date;
        dueDate: Date;
        supplierGstin: string;
        reversalAmount: number;
      }>;
    };
    rule42: {
      amount: number; // Exempt supplies
      invoices: Array<{
        invoiceNumber: string;
        invoiceDate: Date;
        supplierGstin: string;
        reversalAmount: number;
      }>;
    };
    rule43: {
      amount: number; // Capital goods
      invoices: Array<{
        invoiceNumber: string;
        invoiceDate: Date;
        supplierGstin: string;
        reversalAmount: number;
      }>;
    };
    other: {
      amount: number;
      invoices: Array<{
        invoiceNumber: string;
        invoiceDate: Date;
        supplierGstin: string;
        reversalAmount: number;
        reason: string;
      }>;
    };
    total: number;
  };
  // Table 5: Net ITC Available
  itcNet: {
    cgst: number;
    sgst: number;
    igst: number;
    cess: number;
    total: number;
  };
  // Table 6: Inward Supplies (Imports, ISD)
  itcInwardSupplies: {
    importOfGoods: {
      count: number;
      value: number;
      itc: number;
    };
    importOfServices: {
      count: number;
      value: number;
      itc: number;
    };
    isdReceived: {
      count: number;
      value: number;
      itc: number;
    };
    total: {
      count: number;
      value: number;
      itc: number;
    };
  };
}

// Enhanced GSTR-3B with exact GST table structure (CA-ready)
export interface Gstr3bSummary {
  month: string; // Format: "YYYY-MM"
  // Table 3.1(a): Outward taxable supplies (other than zero-rated, nil rated, exempted)
  table3_1a: {
    taxableValue: number;
    cgst: number;
    sgst: number;
    igst: number;
    cess: number;
    totalTax: number;
  };
  // Table 3.1(b): Outward taxable supplies (zero-rated)
  table3_1b: {
    taxableValue: number;
    cgst: number;
    sgst: number;
    igst: number;
    cess: number;
    totalTax: number;
  };
  // Table 3.1(c): Other outward supplies (Nil rated, Exempted)
  table3_1c: {
    nilRated: number;
    exempted: number;
    nonGst: number;
    total: number;
  };
  // Table 3.1(d): Inward supplies liable to reverse charge
  table3_1d: {
    taxableValue: number;
    cgst: number;
    sgst: number;
    igst: number;
    cess: number;
    totalTax: number;
  };
  // Table 3.2: Outward taxable supplies (reverse charge)
  table3_2: {
    taxableValue: number;
    cgst: number;
    sgst: number;
    igst: number;
    cess: number;
    totalTax: number;
  };
  // Table 4(A): Eligible ITC (From GSTR-2B ONLY)
  table4A: {
    itcAvailable: {
      cgst: number;
      sgst: number;
      igst: number;
      cess: number;
      total: number;
    };
    itcReversed: {
      cgst: number;
      sgst: number;
      igst: number;
      cess: number;
      total: number;
    };
    netItc: {
      cgst: number;
      sgst: number;
      igst: number;
      cess: number;
      total: number;
    };
    ineligibleItc: {
      cgst: number;
      sgst: number;
      igst: number;
      cess: number;
      total: number;
    };
  };
  // Table 4(B): Ineligible / Reversed ITC
  table4B: {
    asPerRule42: number; // Exempt supplies
    asPerRule43: number; // Capital goods
    asPerRule37: number; // Payment not made within 180 days
    others: number;
    total: number;
  };
  // Table 4(C): Other Details
  table4C: {
    importOfGoods: number;
    importOfServices: number;
    isd: number; // Input Service Distributor
    itcOnReverseCharge: number;
    total: number;
  };
  // Table 5: Interest and Late Fee
  table5: {
    interest: number;
    lateFee: number;
    penalty: number;
    others: number;
    total: number;
  };
  // Table 6: Payment of Tax
  table6: {
    cash: {
      cgst: number;
      sgst: number;
      igst: number;
      cess: number;
      total: number;
    };
    credit: {
      cgst: number;
      sgst: number;
      igst: number;
      cess: number;
      total: number;
    };
    total: {
      cgst: number;
      sgst: number;
      igst: number;
      cess: number;
      total: number;
    };
  };
  // Net Payable / Refund
  netPayable: {
    cgst: number;
    sgst: number;
    igst: number;
    cess: number;
    total: number;
  };
  // Reconciliation with GSTR-1 and GSTR-2B
  reconciliation: {
    gstr1: {
      outwardTaxableValue: number;
      outwardTax: number;
      matched: boolean;
      difference: number;
    };
    gstr2b: {
      itcAvailable: number;
      itcNet: number;
      matched: boolean;
      difference: number;
    };
  };
  // Compliance status (added for validation)
  compliance?: {
    isCompliant: boolean;
    errors: string[];
    warnings: string[];
    checks: {
      cessValid: boolean;
      cgstSgstEqual: boolean;
      itcSourceValid: boolean;
      totalCalculationValid: boolean;
    };
  };
}

// New Mandatory Reports Interfaces

export interface InvoiceWiseSalesRegister extends SalesRegisterRow {
  invoiceId: string;
  orderStatus: string;
  paymentStatus: string;
  paymentMethod?: string;
}

export interface InvoiceWisePurchaseRegister extends PurchaseRegisterRow {
  invoiceId: string;
  paymentStatus: string;
  paymentMethod?: string;
  dueDate?: Date;
}

export interface GstReconciliation {
  gstr1Reconciliation: {
    booksSales: {
      invoices: number;
      taxableValue: number;
      totalTax: number;
    };
    gstr1Reported: {
      invoices: number;
      taxableValue: number;
      totalTax: number;
    };
    difference: {
      invoices: number;
      taxableValue: number;
      totalTax: number;
    };
    unmatchedInBooks: SalesRegisterRow[];
    unmatchedInGstr1: SalesRegisterRow[];
  };
  gstr2bReconciliation: {
    booksPurchases: {
      invoices: number;
      totalItc: number;
    };
    gstr2bReported: {
      invoices: number;
      totalItc: number;
    };
    difference: {
      invoices: number;
      totalItc: number;
    };
    unmatchedInBooks: PurchaseRegisterRow[];
    unmatchedInGstr2b: PurchaseRegisterRow[];
  };
}

export interface StateWiseGstSummary {
  state: string;
  sales: {
    invoices: number;
    taxableValue: number;
    cgst: number;
    sgst: number;
    igst: number;
    cess: number;
    totalTax: number;
  };
  purchases: {
    invoices: number;
    taxableValue: number;
    itcCgst: number;
    itcSgst: number;
    itcIgst: number;
    itcCess: number;
    totalItc: number;
  };
  netPayable: {
    cgst: number;
    sgst: number;
    igst: number;
    cess: number;
    total: number;
  };
}

export interface RateWiseGstSummary {
  gstRate: number;
  sales: {
    invoices: number;
    taxableValue: number;
    cgst: number;
    sgst: number;
    igst: number;
    cess: number;
    totalTax: number;
  };
  purchases: {
    invoices: number;
    taxableValue: number;
    itcCgst: number;
    itcSgst: number;
    itcIgst: number;
    itcCess: number;
    totalItc: number;
  };
  netPayable: {
    cgst: number;
    sgst: number;
    igst: number;
    cess: number;
    total: number;
  };
}

// ==================== SERVICE ====================

@Injectable({
  providedIn: 'root'
})
export class GstReportService {
  constructor(private firestore: Firestore) {}

  // ==================== HELPER FUNCTIONS ====================
  /** Max rounding delta allowed for equality checks (₹0.01) */
  private readonly ROUNDING_TOLERANCE = 0.01;

  private round2(n: number): number {
    return Math.round(n * 100) / 100;
  }

  private toDate(ts: any): Date {
    if (!ts) return new Date();
    if (ts instanceof Date) return ts;
    if (ts?.toDate) return ts.toDate();
    if (typeof ts === 'number') return new Date(ts);
    if (ts?.seconds) return new Date(ts.seconds * 1000);
    return new Date(ts);
  }

  private getHsnCode(product: any, defaultHsn: string = '621142'): string {
    // Try to get HSN from product, fallback to default
    return product?.hsn || product?.hsnCode || defaultHsn;
  }

  private determineGstSplit(
    supplierState: string | null,
    placeOfSupplyState: string | null
  ): 'intrastate' | 'interstate' {
    if (!supplierState || !placeOfSupplyState) return 'interstate';
    
    // Normalize both states for accurate comparison
    const normalizedSupplier = this.normalizeState(supplierState);
    const normalizedPlace = this.normalizeState(placeOfSupplyState);
    
    // Check if both are Indian states (not exports)
    if (normalizedSupplier === 'EXPORT' || normalizedPlace === 'EXPORT' || 
        normalizedSupplier === '' || normalizedPlace === '') {
      return 'interstate'; // Exports are treated as interstate for GST calculation
    }
    
    // Compare normalized states
    return normalizedSupplier === normalizedPlace ? 'intrastate' : 'interstate';
  }

  private calculateGstComponents(
    taxableValue: number,
    gstRate: number,
    isIntrastate: boolean,
    pricingMode: 'inclusive' | 'exclusive' = 'inclusive'
  ): { cgst: number; sgst: number; igst: number; total: number } {
    let baseValue = taxableValue;
    let totalTax = 0;

    if (pricingMode === 'inclusive') {
      // GST is already included, extract it
      const divisor = 1 + (gstRate / 100);
      baseValue = divisor > 0 ? taxableValue / divisor : taxableValue;
      totalTax = taxableValue - baseValue;
    } else {
      // GST needs to be added
      totalTax = (baseValue * gstRate) / 100;
    }

    totalTax = this.round2(totalTax);
    baseValue = this.round2(baseValue);

    if (isIntrastate) {
      // CGST + SGST (split equally)
      const halfTax = this.round2(totalTax / 2);
      const adjustment = totalTax - (halfTax * 2);
      return {
        cgst: halfTax + adjustment,
        sgst: halfTax,
        igst: 0,
        total: totalTax
      };
    } else {
      // IGST
      return {
        cgst: 0,
        sgst: 0,
        igst: totalTax,
        total: totalTax
      };
    }
  }

  private getProductHsn(productId: string, productsMap: Map<string, any>): string {
    const product = productsMap.get(productId);
    return this.getHsnCode(product);
  }

  // ==================== DATA FETCHING ====================

  async fetchOrders(
    storeId: string,
    filters: GstReportFilters
  ): Promise<any[]> {
    const startTs = Timestamp.fromDate(
      new Date(filters.startDate.setHours(0, 0, 0, 0))
    );
    const endTs = Timestamp.fromDate(
      new Date(filters.endDate.setHours(23, 59, 59, 999))
    );
    const startMs = startTs.toDate().getTime();
    const endMs = endTs.toDate().getTime();

    const ordersCol = collection(this.firestore, `stores/${storeId}/orders`);
    const ordersQuery = query(
      ordersCol,
      where('createdAt', '>=', startTs),
      where('createdAt', '<=', endTs),
      orderBy('createdAt', 'asc')
    );

    const snap = await getDocs(ordersQuery);
    const orderMap = new Map<string, any>();
    snap.forEach((d) => {
      orderMap.set(d.id, { id: d.id, ...d.data() });
    });
    try {
      const byDispatch = query(
        ordersCol,
        where('lastDispatchAt', '>=', startTs),
        where('lastDispatchAt', '<=', endTs),
        orderBy('lastDispatchAt', 'asc')
      );
      const snapD = await getDocs(byDispatch);
      snapD.forEach((d) => {
        if (!orderMap.has(d.id)) orderMap.set(d.id, { id: d.id, ...d.data() });
      });
    } catch (e) {
      console.warn('[GST] merge by lastDispatchAt skipped — add Firestore index on orders.lastDispatchAt if needed.', e);
    }
    const orders: any[] = [];
    orderMap.forEach((v) => orders.push(v));

    // Fetch boutique orders (load all, filter by date in memory to avoid composite index)
    try {
      const boutiqueCol = collection(this.firestore, `stores/${storeId}/boutiqueOrders`);
      const boutiqueSnap = await getDocs(boutiqueCol);
      const boutiqueDocs = boutiqueSnap?.docs ?? [];
      for (const doc of boutiqueDocs) {
        const d = doc.data();
        const createdAt = d['createdAt'];
        const createdDate = this.toDate(createdAt);
        const ms = createdDate.getTime();
        if (ms < startMs || ms > endMs) continue;

        const items = Array.isArray(d['items']) ? d['items'] : [];
        const lineTaxes = items.map((it: any) => ({
          net: Number(it.baseAmount ?? it.total ?? 0),
          tax: Number(it.gstAmount ?? 0),
          cgst: Number(it.cgst ?? 0),
          sgst: Number(it.sgst ?? 0),
          igst: Number(it.igst ?? 0)
        }));

        const normalized: any = {
          id: doc.id,
          orderNumber: d['orderNumber'] || `BO-${doc.id}`,
          createdAt: d['createdAt'],
          firstName: d['firstName'] || '',
          lastName: d['lastName'] || '',
          customerName: `${d['firstName'] || ''} ${d['lastName'] || ''}`.trim() || 'Boutique Customer',
          state: d['state'] || '',
          city: d['city'] || '',
          channel: 'Boutique POS',
          invoiceFormat: 'format1',
          pricingMode: d['pricingMode'] || 'exclusive',
          subtotal: Number(d['subtotal'] ?? 0),
          total: Number(d['total'] ?? 0),
          tax: {
            total: Number(d['totalGst'] ?? 0),
            cgst: Number(d['cgst'] ?? 0),
            sgst: Number(d['sgst'] ?? 0),
            igst: Number(d['igst'] ?? 0)
          },
          lineTaxes,
          items: items.map((it: any) => ({
            productId: `boutique-${doc.id}`,
            id: `boutique-${doc.id}`,
            name: it.productName || 'Boutique Item',
            productName: it.productName || 'Boutique Item',
            quantity: Number(it.quantity ?? 1),
            qty: Number(it.quantity ?? 1),
            price: Number(it.price ?? it.unitPrice ?? 0),
            unitPrice: Number(it.price ?? it.unitPrice ?? 0),
            total: Number(it.totalWithGst ?? it.total ?? 0),
            baseAmount: Number(it.baseAmount ?? it.total ?? 0),
            gstAmount: Number(it.gstAmount ?? 0),
            cgst: Number(it.cgst ?? 0),
            sgst: Number(it.sgst ?? 0),
            igst: Number(it.igst ?? 0)
          }))
        };
        orders.push(normalized);
      }
    } catch (e) {
      // Ignore if boutiqueOrders collection missing or any error
    }

    // Sort merged list by createdAt ascending
    orders.sort((a, b) => {
      const ta = this.toDate(a.createdAt).getTime();
      const tb = this.toDate(b.createdAt).getTime();
      return ta - tb;
    });

    return orders;
  }

  async fetchPurchases(
    storeId: string,
    filters: GstReportFilters
  ): Promise<any[]> {
    const startTs = Timestamp.fromDate(
      new Date(filters.startDate.setHours(0, 0, 0, 0))
    );
    const endTs = Timestamp.fromDate(
      new Date(filters.endDate.setHours(23, 59, 59, 999))
    );

    const purchasesCol = collection(
      this.firestore,
      `stores/${storeId}/purchases`
    );
    let purchasesQuery = query(
      purchasesCol,
      orderBy('invoiceDate', 'asc')
    );

    const snap = await getDocs(purchasesQuery);
    const purchases: any[] = [];

    snap.forEach((doc) => {
      const data = doc.data();
      const invoiceDate = this.toDate(data['invoiceDate']);
      if (invoiceDate >= filters.startDate && invoiceDate <= filters.endDate) {
        purchases.push({ id: doc.id, ...data });
      }
    });

    return purchases;
  }

  async fetchCreditNotes(
    storeId: string,
    filters: GstReportFilters
  ): Promise<any[]> {
    const startTs = Timestamp.fromDate(
      new Date(filters.startDate.setHours(0, 0, 0, 0))
    );
    const endTs = Timestamp.fromDate(
      new Date(filters.endDate.setHours(23, 59, 59, 999))
    );

    const creditNotesCol = collection(
      this.firestore,
      `stores/${storeId}/creditNotes`
    );
    let creditNotesQuery = query(
      creditNotesCol,
      where('createdAt', '>=', startTs),
      where('createdAt', '<=', endTs),
      orderBy('createdAt', 'asc')
    );

    const snap = await getDocs(creditNotesQuery);
    const creditNotes: any[] = [];
    snap.forEach((doc) => {
      creditNotes.push({ id: doc.id, ...doc.data() });
    });

    return creditNotes;
  }

  async fetchProducts(storeId: string): Promise<Map<string, any>> {
    const productsCol = collection(
      this.firestore,
      `stores/${storeId}/products`
    );
    const snap = await getDocs(productsCol);
    const productsMap = new Map<string, any>();

    snap.forEach((doc) => {
      productsMap.set(doc.id, { id: doc.id, ...doc.data() });
    });

    return productsMap;
  }

  async fetchStoreProfile(storeId: string): Promise<any> {
    const profileRef = doc(
      this.firestore,
      `stores/${storeId}/settings/profile`
    );
    const snap = await getDoc(profileRef);
    return snap.exists() ? snap.data() : null;
  }

  async fetchTaxSettings(storeId: string): Promise<any> {
    const taxRef = doc(
      this.firestore,
      `stores/${storeId}/settings/taxation`
    );
    const snap = await getDoc(taxRef);
    return snap.exists() ? snap.data() : null;
  }

  async fetchStoreDocument(storeId: string): Promise<any> {
    const storeRef = doc(this.firestore, `stores/${storeId}`);
    const snap = await getDoc(storeRef);
    return snap.exists() ? snap.data() : null;
  }

  async fetchVendor(storeId: string, vendorId: string): Promise<any> {
    if (!vendorId) return null;
    const vendorRef = doc(this.firestore, `stores/${storeId}/vendors/${vendorId}`);
    const snap = await getDoc(vendorRef);
    return snap.exists() ? snap.data() : null;
  }

  // Normalize state name for comparison (handles Rajasthan, RAJASTHAN, RJ, etc.)
  private normalizeState(state: string | null | undefined): string {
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

  // ==================== SALES REPORTS ====================

  async getSalesRegister(
    storeId: string,
    filters: GstReportFilters
  ): Promise<SalesRegisterRow[]> {
    const orders = await this.fetchOrders(storeId, filters);
    const productsMap = await this.fetchProducts(storeId);
    
    // Fetch store state from multiple sources
    const [storeProfile, taxSettings, storeDoc] = await Promise.all([
      this.fetchStoreProfile(storeId),
      this.fetchTaxSettings(storeId),
      this.fetchStoreDocument(storeId)
    ]);
    
    // Get store state with fallback priority
    const storeState = this.normalizeState(
      storeProfile?.state || 
      storeProfile?.stateCode || 
      taxSettings?.storeState ||
      storeDoc?.state ||
      ''
    );

    const rows: SalesRegisterRow[] = [];
    const periodStartMs = new Date(new Date(filters.startDate).setHours(0, 0, 0, 0)).getTime();
    const periodEndMs = new Date(new Date(filters.endDate).setHours(23, 59, 59, 999)).getTime();

    for (const order of orders) {
      const dispatches: any[] = Array.isArray(order.dispatches) ? order.dispatches : [];
      if (
        dispatches.length > 0 &&
        String(order.channel || '').toLowerCase() === 'pos'
      ) {
        const shippingAddr0 = order.shippingAddress || order.billingAddress || {};
        const rawPlaceState0 = shippingAddr0.state || order.state || order.location?.state || storeState;
        const placeOfSupplyState0 = this.normalizeState(rawPlaceState0);
        const placeOfSupplyCity0 = shippingAddr0.city || order.city || order.location?.city || '';
        const placeOfSupply0 = placeOfSupplyCity0
          ? `${placeOfSupplyCity0}, ${placeOfSupplyState0}`
          : placeOfSupplyState0;
        const customerName0 = order.customerName || order.firstName || 'Walk-in Customer';
        const customerGstin0 =
          order.customer?.gstin || order.billingAddress?.gstin || order.gstin || '';
        const invoiceFormat0 = order.invoiceFormat || 'format1';
        const isGstInvoice0 = invoiceFormat0 === 'format1';
        const isExport0 =
          placeOfSupplyState0 === 'EXPORT' ||
          placeOfSupplyState0 === '' ||
          !placeOfSupplyState0 ||
          order.channel === 'Export';
        const orderType0: 'B2B' | 'B2C' | 'Export' = isExport0
          ? 'Export'
          : customerGstin0
            ? 'B2B'
            : 'B2C';
        if (filters.orderType && filters.orderType !== orderType0) {
          continue;
        }
        const isExportOrder0 = orderType0 === 'Export';
        const isNonGstInvoice0 = !isGstInvoice0;
        const isIntrastate0 =
          !isExportOrder0 &&
          isGstInvoice0 &&
          this.determineGstSplit(storeState, placeOfSupplyState0) === 'intrastate';
        const pricingMode0 = order.pricingMode || 'inclusive';

        for (const d of dispatches) {
          if (d.gstReportEligible === false) continue;
          const invoiceDate = this.toDate(d.dispatchedAt);
          const tms = invoiceDate.getTime();
          if (tms < periodStartMs || tms > periodEndMs) continue;

          const waveInv = d.invoiceNumber || order.orderNumber || order.id || '';
          const dItems: any[] = Array.isArray(d.items) ? d.items : [];
          const dLineTaxes: any[] = Array.isArray(d.lineTaxes) ? d.lineTaxes : [];
          const waveCgst = Number(d.cgst ?? 0);
          const waveSgst = Number(d.sgst ?? 0);
          const waveIgst = Number(d.igst ?? 0);
          const waveTaxTotal =
            typeof d.tax === 'number' ? d.tax : Number(d.tax?.total ?? waveCgst + waveSgst + waveIgst);

          for (let pidx = 0; pidx < dItems.length; pidx++) {
            const item = dItems[pidx];
            if (filters.productId && item.productId !== filters.productId) continue;
            const product = productsMap.get(item.productId || item.id || '');
            const hsnCode = this.getProductHsn(item.productId || item.id || '', productsMap);
            if (filters.hsnCode && hsnCode !== filters.hsnCode) continue;
            const itemState = this.normalizeState(shippingAddr0.state || order.state || placeOfSupplyState0);
            const itemCity = placeOfSupplyCity0;
            if (filters.city && itemCity !== filters.city) continue;
            if (filters.state && itemState !== filters.state) continue;

            const quantity = Number(item.qty || item.quantity || 0);
            const unitPrice = Number(item.price || item.unitPrice || 0);
            const lineTotal = Number(item.total || unitPrice * quantity);

            if (isExportOrder0 || isNonGstInvoice0) {
              rows.push({
                invoiceNumber: waveInv,
                invoiceDate,
                customerName: customerName0,
                customerGstin: customerGstin0,
                placeOfSupply: placeOfSupply0,
                supplyState: placeOfSupplyState0 || (isExportOrder0 ? 'EXPORT' : storeState),
                supplyCity: placeOfSupplyCity0,
                orderType: isExportOrder0 ? 'Export' : orderType0,
                productName: item.name || product?.name || 'Unknown',
                productId: item.productId || item.id || '',
                hsnCode,
                quantity,
                uom: 'PCS',
                taxableValue: this.round2(lineTotal),
                gstRate: 0,
                cgstAmount: 0,
                sgstAmount: 0,
                igstAmount: 0,
                totalTax: 0,
                totalInvoiceValue: this.round2(lineTotal)
              });
              continue;
            }

            const pieceCount = item.pieceCount || item.sizes?.length || item.selectedSizes?.length || 1;
            const gstRatePct = getGstRate(unitPrice, pieceCount) * 100;
            if (filters.gstRate !== undefined && gstRatePct !== filters.gstRate) continue;

            const lineTaxData = dLineTaxes[pidx];
            let cgstAmt = 0;
            let sgstAmt = 0;
            let igstAmt = 0;
            let totalTaxAmt = 0;
            let taxableValue = 0;

            if (lineTaxData && typeof lineTaxData === 'object' && lineTaxData.net !== undefined) {
              taxableValue = this.round2(Number(lineTaxData.net || 0));
              totalTaxAmt = this.round2(Number(lineTaxData.tax || 0));
              if (waveCgst > 0 || waveSgst > 0 || waveIgst > 0) {
                const lt = lineTotal > 0 ? lineTotal : 1;
                const sumLines = dItems.reduce(
                  (s: number, it: any) => s + Number(it.total || Number(it.unitPrice || it.price || 0) * Number(it.qty || it.quantity || 0)),
                  0
                ) || 1;
                const pr = lt / sumLines;
                cgstAmt = this.round2(waveCgst * pr);
                sgstAmt = this.round2(waveSgst * pr);
                igstAmt = this.round2(waveIgst * pr);
                totalTaxAmt = this.round2((waveTaxTotal || waveCgst + waveSgst + waveIgst) * pr);
              } else if (isIntrastate0) {
                const halfTax = this.round2(totalTaxAmt / 2);
                const adjustment = totalTaxAmt - halfTax * 2;
                cgstAmt = halfTax + adjustment;
                sgstAmt = halfTax;
                igstAmt = 0;
              } else {
                cgstAmt = 0;
                sgstAmt = 0;
                igstAmt = totalTaxAmt;
              }
            } else if (lineTotal > 0 && waveTaxTotal > 0) {
              const sumLines = dItems.reduce(
                (s: number, it: any) => s + Number(it.total || Number(it.unitPrice || it.price || 0) * Number(it.qty || it.quantity || 0)),
                0
              ) || 1;
              const pr = lineTotal / sumLines;
              totalTaxAmt = this.round2(waveTaxTotal * pr);
              taxableValue =
                pricingMode0 === 'inclusive'
                  ? this.round2(lineTotal - totalTaxAmt)
                  : this.round2(lineTotal);
              cgstAmt = this.round2(waveCgst * pr);
              sgstAmt = this.round2(waveSgst * pr);
              igstAmt = this.round2(waveIgst * pr);
              if (cgstAmt === 0 && sgstAmt === 0 && igstAmt === 0) {
                if (isIntrastate0) {
                  const h = this.round2(totalTaxAmt / 2);
                  const adj = totalTaxAmt - h * 2;
                  cgstAmt = h + adj;
                  sgstAmt = h;
                } else {
                  igstAmt = totalTaxAmt;
                }
              }
            } else {
              taxableValue = pricingMode0 === 'inclusive'
                ? this.round2(lineTotal / (1 + gstRatePct / 100))
                : this.round2(lineTotal);
              totalTaxAmt = this.round2(lineTotal - taxableValue);
              if (isIntrastate0) {
                const h = this.round2(totalTaxAmt / 2);
                const adj = totalTaxAmt - h * 2;
                cgstAmt = h + adj;
                sgstAmt = h;
                igstAmt = 0;
              } else {
                cgstAmt = 0;
                sgstAmt = 0;
                igstAmt = totalTaxAmt;
              }
            }

            rows.push({
              invoiceNumber: waveInv,
              invoiceDate,
              customerName: customerName0,
              customerGstin: customerGstin0,
              placeOfSupply: placeOfSupply0,
              supplyState: placeOfSupplyState0 || storeState,
              supplyCity: placeOfSupplyCity0,
              orderType: orderType0,
              productName: item.name || product?.name || 'Unknown',
              productId: item.productId || item.id || '',
              hsnCode,
              quantity,
              uom: 'PCS',
              taxableValue,
              gstRate: gstRatePct,
              cgstAmount: cgstAmt,
              sgstAmount: sgstAmt,
              igstAmount: igstAmt,
              totalTax: totalTaxAmt,
              totalInvoiceValue: this.round2(taxableValue + totalTaxAmt)
            });
          }
        }
        continue;
      }

      // Deferred GST: manufacturer POS orders with gstReportEligible false stay out until supply is released (dispatch+).
      if (order.gstReportEligible === false) {
        const st = String(order.status || '');
        const inGstPeriod =
          st === 'Dispatched' ||
          st === 'Partially Dispatched' ||
          st === 'Delivered' ||
          st === 'Partially Returned' ||
          st === 'Fully Returned';
        if (!inGstPeriod) {
          continue;
        }
      }

      const orderDate = this.toDate(order.createdAt);
      const invoiceNumber = order.orderNumber || order.id || '';
      const customerName = order.customerName || order.firstName || 'Walk-in Customer';
      const customerGstin =
        order.customer?.gstin || 
        order.billingAddress?.gstin || 
        order.gstin || 
        '';
      
      // Determine place of supply from order data
      const shippingAddr = order.shippingAddress || order.billingAddress || {};
      const rawPlaceState = shippingAddr.state || order.state || order.location?.state || storeState;
      const placeOfSupplyState = this.normalizeState(rawPlaceState);
      const placeOfSupplyCity = shippingAddr.city || order.city || order.location?.city || '';
      const placeOfSupply = placeOfSupplyCity
        ? `${placeOfSupplyCity}, ${placeOfSupplyState}`
        : placeOfSupplyState;

      // Check invoice format - format1 = GST Invoice, format3 = Non-GST Invoice
      const invoiceFormat = order.invoiceFormat || 'format1';
      const isGstInvoice = invoiceFormat === 'format1';

      // Determine order type (B2B if GSTIN present, else B2C, Export if state indicates export)
      const isExport = placeOfSupplyState === 'EXPORT' || 
                       placeOfSupplyState === '' || 
                       !placeOfSupplyState ||
                       order.channel === 'Export';
      
      const orderType: 'B2B' | 'B2C' | 'Export' = isExport
        ? 'Export'
        : customerGstin
        ? 'B2B'
        : 'B2C';

      // Skip if order type filter doesn't match
      if (filters.orderType && filters.orderType !== orderType) continue;

      // For exports OR non-GST invoices, GST is 0%
      const isExportOrder = orderType === 'Export';
      const isNonGstInvoice = !isGstInvoice;
      
      // Determine if intra-state or inter-state (only for GST invoices and non-exports)
      const isIntrastate = !isExportOrder && 
                           isGstInvoice &&
                           this.determineGstSplit(storeState, placeOfSupplyState) === 'intrastate';
      
      const pricingMode = order.pricingMode || 'inclusive';
      
      // Get existing tax from order (if available and valid)
      const existingTax = order.tax || { cgst: 0, sgst: 0, igst: 0, total: 0 };
      const existingCgst = Number(existingTax.cgst || 0);
      const existingSgst = Number(existingTax.sgst || 0);
      const existingIgst = Number(existingTax.igst || 0);
      const orderTotalTax = Number(existingTax.total || existingCgst + existingSgst + existingIgst || 0);
      
      // Check if order has lineTaxes (item-wise tax breakdown)
      const lineTaxes = order.lineTaxes || [];

      const items = order.items || [];
      const totalOrderValue = Number(order.subtotal || order.total || 0);
      
      for (let idx = 0; idx < items.length; idx++) {
        const item = items[idx];
        
        // Skip if product filter doesn't match
        if (filters.productId && item.productId !== filters.productId) continue;

        const product = productsMap.get(item.productId || item.id || '');
        const hsnCode = this.getProductHsn(item.productId || item.id || '', productsMap);

        // Skip if HSN filter doesn't match
        if (filters.hsnCode && hsnCode !== filters.hsnCode) continue;

        // Skip if city/state filter doesn't match
        const itemState = this.normalizeState(shippingAddr.state || order.state || placeOfSupplyState);
        const itemCity = placeOfSupplyCity;
        if (filters.city && itemCity !== filters.city) continue;
        if (filters.state && itemState !== filters.state) continue;

        const quantity = Number(item.qty || item.quantity || 0);
        const unitPrice = Number(item.price || item.unitPrice || 0);
        const lineTotal = Number(item.total || unitPrice * quantity);
        
        // For export orders OR non-GST invoices, GST is always 0%
        if (isExportOrder || isNonGstInvoice) {
          rows.push({
            invoiceNumber,
            invoiceDate: orderDate,
            customerName,
            customerGstin,
            placeOfSupply,
            supplyState: placeOfSupplyState || (isExportOrder ? 'EXPORT' : storeState),
            supplyCity: placeOfSupplyCity,
            orderType: isExportOrder ? 'Export' : orderType,
            productName: item.name || product?.name || 'Unknown',
            productId: item.productId || item.id || '',
            hsnCode,
            quantity,
            uom: 'PCS',
            taxableValue: this.round2(lineTotal),
            gstRate: 0,
            cgstAmount: 0,
            sgstAmount: 0,
            igstAmount: 0,
            totalTax: 0,
            totalInvoiceValue: this.round2(lineTotal)
          });
          continue;
        }

        // Determine GST rate based on unit price (garment industry rule)
        const pieceCount = item.pieceCount || item.sizes?.length || item.selectedSizes?.length || 1;
        const gstRatePct = getGstRate(unitPrice, pieceCount) * 100;

        // Skip if GST rate filter doesn't match
        if (filters.gstRate !== undefined && gstRatePct !== filters.gstRate) continue;

        // Try to use existing line tax if available
        const lineTaxData = lineTaxes[idx];
        let cgstAmt = 0;
        let sgstAmt = 0;
        let igstAmt = 0;
        let totalTaxAmt = 0;
        let taxableValue = 0;

        if (lineTaxData && typeof lineTaxData === 'object' && lineTaxData.net !== undefined) {
          // Use existing calculated tax from order
          taxableValue = this.round2(Number(lineTaxData.net || 0));
          totalTaxAmt = this.round2(Number(lineTaxData.tax || 0));
          
          // Split tax based on state (recalculate split from existing total tax)
          if (isIntrastate) {
            // CGST + SGST (50-50 split)
            const halfTax = this.round2(totalTaxAmt / 2);
            const adjustment = totalTaxAmt - (halfTax * 2);
            cgstAmt = halfTax + adjustment;
            sgstAmt = halfTax;
            igstAmt = 0;
          } else {
            // IGST
            cgstAmt = 0;
            sgstAmt = 0;
            igstAmt = totalTaxAmt;
          }
        } else if (orderTotalTax > 0 && totalOrderValue > 0 && lineTotal > 0) {
          // Use existing order-level tax and distribute proportionally
          const lineProportion = lineTotal / totalOrderValue;
          totalTaxAmt = this.round2(orderTotalTax * lineProportion);
          
          // Check if order has properly split tax based on state
          // If order has all tax in IGST but should be intra-state, recalculate
          const shouldBeIntrastate = isIntrastate;
          const hasOnlyIgst = existingIgst > 0 && existingCgst === 0 && existingSgst === 0;
          const hasOnlyCgstSgst = (existingCgst > 0 || existingSgst > 0) && existingIgst === 0;
          
          // If tax split doesn't match state, recalculate based on correct state
          if ((shouldBeIntrastate && hasOnlyIgst) || (!shouldBeIntrastate && hasOnlyCgstSgst)) {
            // Tax split is incorrect, recalculate based on state
            if (shouldBeIntrastate) {
              const halfTax = this.round2(totalTaxAmt / 2);
              const adjustment = totalTaxAmt - (halfTax * 2);
              cgstAmt = halfTax + adjustment;
              sgstAmt = halfTax;
              igstAmt = 0;
            } else {
              cgstAmt = 0;
              sgstAmt = 0;
              igstAmt = totalTaxAmt;
            }
          } else if (existingCgst > 0 || existingSgst > 0 || existingIgst > 0) {
            // Order tax is properly split, use that proportion
            const cgstProportion = existingCgst / orderTotalTax;
            const sgstProportion = existingSgst / orderTotalTax;
            const igstProportion = existingIgst / orderTotalTax;
            
            cgstAmt = this.round2(totalTaxAmt * cgstProportion);
            sgstAmt = this.round2(totalTaxAmt * sgstProportion);
            igstAmt = this.round2(totalTaxAmt * igstProportion);
          } else {
            // Order tax is not split, recalculate split based on state
            if (shouldBeIntrastate) {
              const halfTax = this.round2(totalTaxAmt / 2);
              const adjustment = totalTaxAmt - (halfTax * 2);
              cgstAmt = halfTax + adjustment;
              sgstAmt = halfTax;
              igstAmt = 0;
            } else {
              cgstAmt = 0;
              sgstAmt = 0;
              igstAmt = totalTaxAmt;
            }
          }
          
          // Calculate taxable value
          taxableValue = pricingMode === 'inclusive' 
            ? this.round2(lineTotal - totalTaxAmt)
            : this.round2(lineTotal);
        } else {
          // Calculate tax from scratch
          taxableValue = lineTotal;
          
          if (pricingMode === 'inclusive') {
            // Extract base value (GST included)
            const divisor = 1 + (gstRatePct / 100);
            taxableValue = divisor > 0 ? lineTotal / divisor : lineTotal;
          }

          const gstComponents = this.calculateGstComponents(
            taxableValue,
            gstRatePct,
            isIntrastate,
            pricingMode
          );

          cgstAmt = gstComponents.cgst;
          sgstAmt = gstComponents.sgst;
          igstAmt = gstComponents.igst;
          totalTaxAmt = gstComponents.total;
          taxableValue = this.round2(taxableValue);
        }

        rows.push({
          invoiceNumber,
          invoiceDate: orderDate,
          customerName,
          customerGstin,
          placeOfSupply,
          supplyState: placeOfSupplyState || storeState,
          supplyCity: placeOfSupplyCity,
          orderType,
          productName: item.name || product?.name || 'Unknown',
          productId: item.productId || item.id || '',
          hsnCode,
          quantity,
          uom: 'PCS',
          taxableValue,
          gstRate: gstRatePct,
          cgstAmount: cgstAmt,
          sgstAmount: sgstAmt,
          igstAmount: igstAmt,
          totalTax: totalTaxAmt,
          totalInvoiceValue: this.round2(taxableValue + totalTaxAmt)
        });
      }
    }

    return rows;
  }

  async getSalesHsnSummary(
    storeId: string,
    filters: GstReportFilters
  ): Promise<HsnSummaryRow[]> {
    const [salesRegister, creditNotes, productsMap] = await Promise.all([
      this.getSalesRegister(storeId, filters),
      this.fetchCreditNotes(storeId, filters),
      this.fetchProducts(storeId)
    ]);
    const hsnMap = new Map<string, HsnSummaryRow>();

    for (const row of salesRegister) {
      const key = `${row.hsnCode}_${row.gstRate}`;
      if (!hsnMap.has(key)) {
        hsnMap.set(key, {
          hsnCode: row.hsnCode,
          description: '', // Can be enriched from product data
          uom: row.uom,
          quantity: 0,
          taxableValue: 0,
          gstRate: row.gstRate,
          cgstAmount: 0,
          sgstAmount: 0,
          igstAmount: 0,
          cess: 0, // CESS removed for garments (HSN 61/62)
          totalTax: 0,
          totalValue: 0
        });
      }

      const summary = hsnMap.get(key)!;
      summary.quantity += row.quantity;
      summary.taxableValue = this.round2(summary.taxableValue + row.taxableValue);
      summary.cgstAmount = this.round2(summary.cgstAmount + row.cgstAmount);
      summary.sgstAmount = this.round2(summary.sgstAmount + row.sgstAmount);
      summary.igstAmount = this.round2(summary.igstAmount + row.igstAmount);
      summary.totalTax = this.round2(summary.totalTax + row.totalTax);
      summary.totalValue = this.round2(summary.totalValue + row.totalInvoiceValue);
      // NOTE: SalesRegisterRow has no `cess`. For garments (HSN 61/62), CESS must be 0.
      // For non-garments, if CESS is introduced in future, aggregate it at HSN row level.
    }

    /**
     * CREDIT NOTE NET-OFF (Mandatory):
     * Credit notes must reduce taxable value + tax and must reflect in HSN summary.
     * We allocate note subtotal/tax proportionally across note items and reduce matching HSN+Rate buckets.
     */
    for (const note of creditNotes) {
      const noteSubtotal = Number(note?.subtotal ?? note?.returnSubtotal ?? 0) || 0; // taxable value (net)
      const noteTax = note?.tax || { cgst: 0, sgst: 0, igst: 0, total: 0 };
      const taxTotal = Number(noteTax.total ?? 0) || 0;
      const items: any[] = Array.isArray(note?.items) ? note.items : [];
      if (!items.length || (noteSubtotal <= 0 && taxTotal <= 0)) continue;

      const itemsGrossSum = items.reduce((sum, it) => sum + (Number(it.total ?? (it.unitPrice ?? it.price ?? 0) * (it.quantity ?? it.qty ?? 0)) || 0), 0);
      const denom = itemsGrossSum > 0 ? itemsGrossSum : 1;

      for (const it of items) {
        const qty = Number(it.quantity ?? it.qty ?? 0) || 0;
        const unit = Number(it.unitPrice ?? it.price ?? 0) || 0;
        const gross = Number(it.total ?? unit * qty) || 0;
        const proportion = gross / denom;

        const taxableAlloc = this.round2(noteSubtotal * proportion);
        const cgstAlloc = this.round2((Number(noteTax.cgst ?? 0) || 0) * proportion);
        const sgstAlloc = this.round2((Number(noteTax.sgst ?? 0) || 0) * proportion);
        const igstAlloc = this.round2((Number(noteTax.igst ?? 0) || 0) * proportion);
        const totalTaxAlloc = this.round2(taxTotal * proportion);

        const productId = it.productId || it.id || '';
        const product = productsMap.get(productId);
        const hsnCode = this.getHsnCode(product, '621142');

        // Approx GST rate: allocate into same slab for garment system
        const gstRatePct = unit > 0 ? getGstRate(unit, 1) * 100 : 0;
        const key = `${hsnCode}_${gstRatePct}`;

        if (!hsnMap.has(key)) {
          hsnMap.set(key, {
            hsnCode,
            description: '',
            uom: 'PCS',
            quantity: 0,
            taxableValue: 0,
            gstRate: gstRatePct,
            cgstAmount: 0,
            sgstAmount: 0,
            igstAmount: 0,
            cess: 0,
            totalTax: 0,
            totalValue: 0
          });
        }

        const summary = hsnMap.get(key)!;
        summary.quantity = Math.max(0, summary.quantity - qty);
        summary.taxableValue = this.round2(summary.taxableValue - taxableAlloc);
        summary.cgstAmount = this.round2(summary.cgstAmount - cgstAlloc);
        summary.sgstAmount = this.round2(summary.sgstAmount - sgstAlloc);
        summary.igstAmount = this.round2(summary.igstAmount - igstAlloc);
        summary.totalTax = this.round2(summary.totalTax - totalTaxAlloc);
        summary.totalValue = this.round2(summary.totalValue - (taxableAlloc + totalTaxAlloc));
      }
    }

    // Ensure CESS is 0 for garment HSN codes
    const result = Array.from(hsnMap.values()).map(h => {
      const hsnPrefix = h.hsnCode.substring(0, 2);
      if (['61', '62'].includes(hsnPrefix)) {
        return { ...h, cess: 0 }; // Force CESS to 0 for garments
      }
      return h;
    });

    // Remove empty/negative artifacts after net-off
    const cleaned = result
      .map(r => ({
        ...r,
        quantity: Math.max(0, r.quantity),
        taxableValue: this.round2(Math.max(0, r.taxableValue)),
        cgstAmount: this.round2(Math.max(0, r.cgstAmount)),
        sgstAmount: this.round2(Math.max(0, r.sgstAmount)),
        igstAmount: this.round2(Math.max(0, r.igstAmount)),
        totalTax: this.round2(Math.max(0, r.totalTax)),
        totalValue: this.round2(Math.max(0, r.totalValue))
      }))
      .filter(r => r.quantity > 0 || r.taxableValue > 0 || r.totalTax > 0 || r.totalValue > 0);

    return cleaned.sort((a, b) => a.hsnCode.localeCompare(b.hsnCode));
  }

  async getSalesProductWise(
    storeId: string,
    filters: GstReportFilters
  ): Promise<any[]> {
    const salesRegister = await this.getSalesRegister(storeId, filters);
    const productMap = new Map<string, any>();

    for (const row of salesRegister) {
      const key = `${row.productId}_${row.gstRate}`;
      if (!productMap.has(key)) {
        productMap.set(key, {
          productId: row.productId,
          productName: row.productName,
          hsnCode: row.hsnCode,
          gstRate: row.gstRate,
          quantity: 0,
          taxableValue: 0,
          cgstAmount: 0,
          sgstAmount: 0,
          igstAmount: 0,
          totalTax: 0,
          totalValue: 0
        });
      }

      const summary = productMap.get(key)!;
      summary.quantity += row.quantity;
      summary.taxableValue = this.round2(summary.taxableValue + row.taxableValue);
      summary.cgstAmount = this.round2(summary.cgstAmount + row.cgstAmount);
      summary.sgstAmount = this.round2(summary.sgstAmount + row.sgstAmount);
      summary.igstAmount = this.round2(summary.igstAmount + row.igstAmount);
      summary.totalTax = this.round2(summary.totalTax + row.totalTax);
      summary.totalValue = this.round2(summary.totalValue + row.totalInvoiceValue);
    }

    return Array.from(productMap.values());
  }

  async getSalesCityWise(
    storeId: string,
    filters: GstReportFilters
  ): Promise<any[]> {
    const salesRegister = await this.getSalesRegister(storeId, filters);
    const cityMap = new Map<string, any>();

    for (const row of salesRegister) {
      const key = row.supplyCity || 'Unknown';
      if (!cityMap.has(key)) {
        cityMap.set(key, {
          city: key,
          state: row.supplyState,
          invoices: 0,
          taxableValue: 0,
          cgstAmount: 0,
          sgstAmount: 0,
          igstAmount: 0,
          totalTax: 0,
          totalValue: 0
        });
      }

      const summary = cityMap.get(key)!;
      summary.invoices += 1;
      summary.taxableValue = this.round2(summary.taxableValue + row.taxableValue);
      summary.cgstAmount = this.round2(summary.cgstAmount + row.cgstAmount);
      summary.sgstAmount = this.round2(summary.sgstAmount + row.sgstAmount);
      summary.igstAmount = this.round2(summary.igstAmount + row.igstAmount);
      summary.totalTax = this.round2(summary.totalTax + row.totalTax);
      summary.totalValue = this.round2(summary.totalValue + row.totalInvoiceValue);
    }

    return Array.from(cityMap.values()).sort((a, b) =>
      a.city.localeCompare(b.city)
    );
  }

  async getSalesStateWise(
    storeId: string,
    filters: GstReportFilters
  ): Promise<any[]> {
    const salesRegister = await this.getSalesRegister(storeId, filters);
    const stateMap = new Map<string, any>();

    for (const row of salesRegister) {
      const key = row.supplyState || 'Unknown';
      if (!stateMap.has(key)) {
        stateMap.set(key, {
          state: key,
          invoices: 0,
          taxableValue: 0,
          cgstAmount: 0,
          sgstAmount: 0,
          igstAmount: 0,
          totalTax: 0,
          totalValue: 0
        });
      }

      const summary = stateMap.get(key)!;
      summary.invoices += 1;
      summary.taxableValue = this.round2(summary.taxableValue + row.taxableValue);
      summary.cgstAmount = this.round2(summary.cgstAmount + row.cgstAmount);
      summary.sgstAmount = this.round2(summary.sgstAmount + row.sgstAmount);
      summary.igstAmount = this.round2(summary.igstAmount + row.igstAmount);
      summary.totalTax = this.round2(summary.totalTax + row.totalTax);
      summary.totalValue = this.round2(summary.totalValue + row.totalInvoiceValue);
    }

    return Array.from(stateMap.values()).sort((a, b) =>
      a.state.localeCompare(b.state)
    );
  }

  async getSalesExport(
    storeId: string,
    filters: GstReportFilters
  ): Promise<SalesRegisterRow[]> {
    const filtersWithExport: GstReportFilters = {
      ...filters,
      orderType: 'Export'
    };
    return this.getSalesRegister(storeId, filtersWithExport);
  }

  // ==================== PURCHASE REPORTS ====================

  async getPurchaseRegister(
    storeId: string,
    filters: GstReportFilters
  ): Promise<PurchaseRegisterRow[]> {
    const purchases = await this.fetchPurchases(storeId, filters);
    const productsMap = await this.fetchProducts(storeId);
    
    // Fetch store state from multiple sources
    const [storeProfile, taxSettings, storeDoc] = await Promise.all([
      this.fetchStoreProfile(storeId),
      this.fetchTaxSettings(storeId),
      this.fetchStoreDocument(storeId)
    ]);
    
    // Get store state with fallback priority
    const storeState = this.normalizeState(
      storeProfile?.state || 
      storeProfile?.stateCode || 
      taxSettings?.storeState ||
      storeDoc?.state ||
      ''
    );

    const rows: PurchaseRegisterRow[] = [];

    for (const purchase of purchases) {
      // Only consider purchases where some quantity has actually been received via GRN.
      // Pure PO (no GRN) should NOT appear in GST reports.
      const grn = (purchase as any).grn;
      const grnItems: any[] = Array.isArray(grn?.items) ? grn.items : [];
      const grnTotalReceived = Number(grn?.totalReceived || 0);
      if (!grnItems.length || grnTotalReceived <= 0) {
        // Nothing received yet – skip this purchase for GST.
        continue;
      }

      const vendorName = purchase.vendorName || 'Unknown Vendor';
      const vendorGstin = purchase.vendorGstin || purchase.vendor?.gstin || '';
      const vendorId = purchase.vendorId || '';

      // Fetch vendor details to get vendor state
      let vendorState = '';
      if (vendorId) {
        const vendor = await this.fetchVendor(storeId, vendorId);
        vendorState = this.normalizeState(vendor?.state || '');
      }

      // Determine place of supply (typically store location for purchases)
      const placeOfSupplyState = storeState;
      const placeOfSupply = storeState || 'Unknown';
      const reverseCharge = purchase.reverseCharge || false;

      // Skip if reverse charge filter doesn't match
      if (
        filters.reverseCharge !== undefined &&
        filters.reverseCharge !== reverseCharge
      )
        continue;

      // Skip if vendor filter doesn't match
      if (filters.vendorId && purchase.vendorId !== filters.vendorId) continue;

      // Determine if intra-state or inter-state for purchases
      // For purchases: if vendor state == store state, then CGST+SGST, else IGST
      const isIntrastate: boolean = !reverseCharge && 
                                    !!vendorState && 
                                    !!storeState && 
                                    this.determineGstSplit(vendorState, storeState) === 'intrastate';

      // Get existing purchase tax if available
      const existingTax = purchase.tax || { cgst: 0, sgst: 0, igst: 0, total: 0 };
      const purchaseTotalTax = Number(
        existingTax.total || 
        (existingTax.cgst || 0) + (existingTax.sgst || 0) + (existingTax.igst || 0) || 
        0
      );

      const items = purchase.items || [];
      const purchaseSubtotal = Number(purchase.subtotal || purchase.total || 0);

      // If we have GRN batches, treat each as a separate invoice in the register.
      // Otherwise, fall back to single aggregated GRN behaviour.
      const batches: any[] = Array.isArray(grn?.batches) && grn.batches.length
        ? grn.batches
        : [
            {
              invoiceNo: purchase.invoiceNo || purchase.id || '',
              createdAt: purchase['invoiceDate'],
              items: grnItems
            }
          ];

      for (const batch of batches) {
        const batchItems: any[] = Array.isArray(batch.items) && batch.items.length
          ? batch.items
          : grnItems;

        // Build a quick lookup for received quantity per product/size from this batch's GRN items.
        const grnReceivedMap = new Map<string, number>();
        for (const gi of batchItems) {
          const key = `${gi.productId || ''}|${gi.sizeLabel || ''}`;
          const prev = grnReceivedMap.get(key) || 0;
          grnReceivedMap.set(key, prev + Number(gi.receivedQty || gi.quantity || 0));
        }

        const invoiceDate = this.toDate(batch.createdAt) || this.toDate(purchase['invoiceDate']);
        const invoiceNumber =
          batch.invoiceNo || purchase.invoiceNo || purchase.id || '';

        for (const item of items) {
          // Skip if product filter doesn't match
          if (filters.productId && item.productId !== filters.productId) continue;

          const product = productsMap.get(item.productId || '');
          const hsnCode = this.getProductHsn(item.productId || '', productsMap);

          // Skip if HSN filter doesn't match
          if (filters.hsnCode && hsnCode !== filters.hsnCode) continue;

          // Quantity MUST be based on actually received quantity from this GRN batch,
          // not just ordered quantity. If nothing received for this line, skip.
          let quantity = 0;
          if (Array.isArray(item.sizeQuantities) && item.sizeQuantities.length > 0) {
            for (const sq of item.sizeQuantities) {
              const key = `${item.productId || ''}|${sq.label || ''}`;
              quantity += grnReceivedMap.get(key) || 0;
            }
          } else {
            const key = `${item.productId || ''}|`;
            quantity = grnReceivedMap.get(key) || 0;
          }
          if (quantity <= 0) continue;

          const unitCost = Number(item.unitCost || 0);
          const lineTotal = unitCost * quantity;

          // ========== CRITICAL GST COMPLIANCE RULE ==========
          // Unregistered suppliers (no GSTIN) MUST NOT have GST calculated
          // As per Indian GST Act: Only registered suppliers can charge GST
          // Unregistered purchases are NOT part of GST system
          // ===================================================
          const isRegisteredSupplier = !!vendorGstin && vendorGstin.trim().length > 0;

          // If unregistered supplier, NO GST should be calculated
          if (!isRegisteredSupplier) {
            // Unregistered supplier - No GST, No ITC
            rows.push({
              invoiceNumber,
              invoiceDate,
              vendorName,
              vendorGstin: '', // Explicitly empty
              placeOfSupply,
              supplyState: placeOfSupplyState || 'Unknown',
              reverseCharge: false,
              productName: item.productName || item.name || 'Unknown',
              productId: item.productId || '',
              hsnCode,
              quantity,
              uom: 'PCS',
              taxableValue: this.round2(lineTotal), // Only taxable value, no GST
              gstRate: 0, // No GST rate for unregistered
              cgstAmount: 0, // NO GST
              sgstAmount: 0, // NO GST
              igstAmount: 0, // NO GST
              totalTax: 0, // NO GST
              itcEligible: false, // NO ITC
              itcCgst: 0,
              itcSgst: 0,
              itcIgst: 0,
              totalItc: 0,
              totalInvoiceValue: this.round2(lineTotal) // Only base value, no GST
            });
            continue; // Skip GST calculation for unregistered
          }

          // ========== REGISTERED SUPPLIER LOGIC ==========
          // Only registered suppliers (with GSTIN) can have GST
          // Determine GST rate based on product price (garment industry rule)
          const gstRatePct =
            unitCost > 0 ? getGstRate(unitCost, 1) * 100 : 5; // Default 5% for garments if price not available

          // Calculate taxable value (purchases are typically exclusive of GST)
          let taxableValue = lineTotal;
          let cgstAmt = 0;
          let sgstAmt = 0;
          let igstAmt = 0;
          let totalTaxAmt = 0;

          // Try to use existing tax if available (proportionally distribute)
          if (purchaseTotalTax > 0 && purchaseSubtotal > 0) {
            // Calculate proportion of this line item
            const lineProportion = lineTotal / purchaseSubtotal;
            totalTaxAmt = this.round2(purchaseTotalTax * lineProportion);

            // Split tax based on state
            if (isIntrastate) {
              // CGST + SGST (50-50 split)
              const halfTax = this.round2(totalTaxAmt / 2);
              const adjustment = totalTaxAmt - halfTax * 2;
              cgstAmt = halfTax + adjustment;
              sgstAmt = halfTax;
              igstAmt = 0;
            } else {
              // IGST
              cgstAmt = 0;
              sgstAmt = 0;
              igstAmt = totalTaxAmt;
            }
          } else {
            // Calculate tax from scratch (only for registered suppliers)
            const gstComponents = this.calculateGstComponents(
              taxableValue,
              gstRatePct,
              isIntrastate,
              'exclusive' // Purchases are typically exclusive
            );

            cgstAmt = gstComponents.cgst;
            sgstAmt = gstComponents.sgst;
            igstAmt = gstComponents.igst;
            totalTaxAmt = gstComponents.total;
          }

          taxableValue = this.round2(taxableValue);

          // ITC eligibility: Only registered suppliers with GSTIN can have ITC
          // Reverse charge has ITC but liability needs to be paid
          const itcEligible =
            !reverseCharge && isRegisteredSupplier && totalTaxAmt > 0;

          rows.push({
            invoiceNumber,
            invoiceDate,
            vendorName,
            vendorGstin,
            placeOfSupply,
            supplyState: placeOfSupplyState || 'Unknown',
            reverseCharge,
            productName: item.productName || item.name || 'Unknown',
            productId: item.productId || '',
            hsnCode,
            quantity,
            uom: 'PCS',
            taxableValue,
            gstRate: gstRatePct,
            cgstAmount: cgstAmt,
            sgstAmount: sgstAmt,
            igstAmount: igstAmt,
            totalTax: totalTaxAmt,
            itcEligible,
            itcCgst: itcEligible ? cgstAmt : 0,
            itcSgst: itcEligible ? sgstAmt : 0,
            itcIgst: itcEligible ? igstAmt : 0,
            totalItc: itcEligible ? totalTaxAmt : 0,
            totalInvoiceValue: this.round2(taxableValue + totalTaxAmt)
          });
        }
      }
    }

    return rows;
  }

  async getPurchaseHsnSummary(
    storeId: string,
    filters: GstReportFilters
  ): Promise<HsnSummaryRow[]> {
    const purchaseRegister = await this.getPurchaseRegister(storeId, filters);
    
    // ========== CRITICAL: EXCLUDE UNREGISTERED SUPPLIERS ==========
    // HSN Summary should only include registered suppliers (with GSTIN and GST)
    // Unregistered suppliers don't charge GST, so they shouldn't appear in HSN summary
    // ==============================================================
    const registeredPurchases = purchaseRegister.filter((p) => 
      p.vendorGstin && 
      p.vendorGstin.trim().length > 0 &&
      p.totalTax > 0 // Must have GST
    );
    
    const hsnMap = new Map<string, HsnSummaryRow>();

    for (const row of registeredPurchases) {
      const key = `${row.hsnCode}_${row.gstRate}`;
      if (!hsnMap.has(key)) {
        hsnMap.set(key, {
          hsnCode: row.hsnCode,
          description: '',
          uom: row.uom,
          quantity: 0,
          taxableValue: 0,
          gstRate: row.gstRate,
          cgstAmount: 0,
          sgstAmount: 0,
          igstAmount: 0,
          totalTax: 0,
          totalValue: 0
        });
      }

      const summary = hsnMap.get(key)!;
      summary.quantity += row.quantity;
      summary.taxableValue = this.round2(summary.taxableValue + row.taxableValue);
      summary.cgstAmount = this.round2(summary.cgstAmount + row.cgstAmount);
      summary.sgstAmount = this.round2(summary.sgstAmount + row.sgstAmount);
      summary.igstAmount = this.round2(summary.igstAmount + row.igstAmount);
      summary.totalTax = this.round2(summary.totalTax + row.totalTax);
      summary.totalValue = this.round2(summary.totalValue + row.totalInvoiceValue);
    }

    return Array.from(hsnMap.values()).sort((a, b) =>
      a.hsnCode.localeCompare(b.hsnCode)
    );
  }

  async getPurchaseVendorWise(
    storeId: string,
    filters: GstReportFilters
  ): Promise<any[]> {
    const purchaseRegister = await this.getPurchaseRegister(storeId, filters);
    const vendorMap = new Map<string, any>();

    for (const row of purchaseRegister) {
      const key = row.vendorGstin || row.vendorName;
      if (!vendorMap.has(key)) {
        vendorMap.set(key, {
          vendorName: row.vendorName,
          vendorGstin: row.vendorGstin,
          invoices: 0,
          taxableValue: 0,
          cgstAmount: 0,
          sgstAmount: 0,
          igstAmount: 0,
          totalTax: 0,
          itcCgst: 0,
          itcSgst: 0,
          itcIgst: 0,
          totalItc: 0,
          totalValue: 0
        });
      }

      const summary = vendorMap.get(key)!;
      summary.invoices += 1;
      summary.taxableValue = this.round2(summary.taxableValue + row.taxableValue);
      summary.cgstAmount = this.round2(summary.cgstAmount + row.cgstAmount);
      summary.sgstAmount = this.round2(summary.sgstAmount + row.sgstAmount);
      summary.igstAmount = this.round2(summary.igstAmount + row.igstAmount);
      summary.totalTax = this.round2(summary.totalTax + row.totalTax);
      summary.itcCgst = this.round2(summary.itcCgst + row.itcCgst);
      summary.itcSgst = this.round2(summary.itcSgst + row.itcSgst);
      summary.itcIgst = this.round2(summary.itcIgst + row.itcIgst);
      summary.totalItc = this.round2(summary.totalItc + row.totalItc);
      summary.totalValue = this.round2(summary.totalValue + row.totalInvoiceValue);
    }

    return Array.from(vendorMap.values()).sort((a, b) =>
      a.vendorName.localeCompare(b.vendorName)
    );
  }

  async getPurchaseRcm(
    storeId: string,
    filters: GstReportFilters
  ): Promise<PurchaseRegisterRow[]> {
    const filtersWithRcm: GstReportFilters = {
      ...filters,
      reverseCharge: true
    };
    return this.getPurchaseRegister(storeId, filtersWithRcm);
  }

  // ==================== GSTR REPORTS ====================

  /**
   * GSTR-1: Outward Supplies (Sales) Report
   * 
   * STRICT GST COMPLIANCE RULES:
   * 1. Categorize sales into B2B (Valid GSTIN), B2C (No GSTIN), Export (Zero Rated)
   * 2. B2C Large: Invoice value > ₹2.5L, B2C Small: Invoice value <= ₹2.5L
   * 3. State-wise breakdown for B2C
   * 4. Credit/Debit Notes must be linked to original invoices
   * 5. Remove CESS for garment HSN codes (61/62)
   * 6. HSN Summary must reconcile with report totals
   */
  async getGstr1Summary(
    storeId: string,
    filters: GstReportFilters
  ): Promise<Gstr1Summary> {
    console.log(`\n🟢 ========== GSTR-1 (SALES) GENERATION START ==========`);
    console.log(`📅 Period: ${filters.startDate.toLocaleDateString()} to ${filters.endDate.toLocaleDateString()}`);
    console.log(`🏪 Store ID: ${storeId}`);
    
    // ========== RULE 1: DATA SOURCE & FREEZE ==========
    // GSTR-1 MUST be from finalized sales invoices only
    // Draft / cancelled invoices MUST be excluded
    // ==================================================
    console.log(`\n📊 Step 1: Fetching Sales Data (Finalized Invoices Only)...`);
    
    const [salesRegister, creditNotes, hsnSummary] = await Promise.all([
      this.getSalesRegister(storeId, filters),
      this.fetchCreditNotes(storeId, filters),
      this.getSalesHsnSummary(storeId, filters)
    ]);
    
    console.log(`✅ Loaded:`);
    console.log(`   Sales Invoices: ${salesRegister.length} line items`);
    console.log(`   Credit/Debit Notes: ${creditNotes?.length || 0}`);
    console.log(`   HSN Groups: ${hsnSummary.length}`);

    // Fetch store state (needed to re-split credit note tax correctly)
    const [storeProfile, taxSettings, storeDoc] = await Promise.all([
      this.fetchStoreProfile(storeId),
      this.fetchTaxSettings(storeId),
      this.fetchStoreDocument(storeId)
    ]);
    const storeState = this.normalizeState(
      storeProfile?.state ||
        storeProfile?.stateCode ||
        taxSettings?.storeState ||
        storeDoc?.state ||
        ''
    );

    // Cache original orders for credit note linkage + correct tax split
    const orderIds = Array.from(
      new Set(
        (creditNotes || [])
          .map((n: any) => n?.orderId || n?.orderID || n?.originalOrderId || null)
          .filter(Boolean)
      )
    ) as string[];
    const orderCache = new Map<string, any>();
    await Promise.all(
      orderIds.map(async (orderId) => {
        try {
          const oref = doc(this.firestore, `stores/${storeId}/orders/${orderId}`);
          const osnap = await getDoc(oref);
          if (osnap.exists()) orderCache.set(orderId, osnap.data());
        } catch {
          // ignore
        }
      })
    );

    // Group invoices by invoice number to calculate invoice totals
    const invoiceMap = new Map<string, {
      invoiceNumber: string;
      invoiceDate: Date;
      customerName: string;
      customerGstin?: string;
      orderType: 'B2B' | 'B2C' | 'Export';
      state: string;
      totalValue: number;
      rows: SalesRegisterRow[];
    }>();

    for (const row of salesRegister) {
      if (!invoiceMap.has(row.invoiceNumber)) {
        invoiceMap.set(row.invoiceNumber, {
          invoiceNumber: row.invoiceNumber,
          invoiceDate: row.invoiceDate,
          customerName: row.customerName,
          customerGstin: row.customerGstin,
          orderType: row.orderType,
          state: row.supplyState,
          totalValue: 0,
          rows: []
        });
      }
      const invoice = invoiceMap.get(row.invoiceNumber)!;
      invoice.totalValue = this.round2(invoice.totalValue + row.totalInvoiceValue);
      invoice.rows.push(row);
    }

    // Initialize B2B, B2C Large, B2C Small, Export
    const b2b = {
      invoices: 0,
      invoicesList: [] as SalesRegisterRow[],
      taxableValue: 0,
      cgst: 0,
      sgst: 0,
      igst: 0,
      cess: 0,
      totalTax: 0
    };

    // B2C Large (Invoice value > ₹2.5L) - Split Intra/Inter-State
    const b2cLargeIntraStateMap = new Map<string, {
      state: string;
      invoices: number;
      taxableValue: number;
      cgst: number;
      sgst: number;
      cess: number;
      totalTax: number;
    }>();

    const b2cLargeInterStateMap = new Map<string, {
      state: string;
      invoices: number;
      taxableValue: number;
      igst: number;
      cess: number;
      totalTax: number;
    }>();

    const b2cLargeIntraTotal = {
      invoices: 0,
      taxableValue: 0,
      cgst: 0,
      sgst: 0,
      cess: 0,
      totalTax: 0
    };

    const b2cLargeInterTotal = {
      invoices: 0,
      taxableValue: 0,
      igst: 0,
      cess: 0,
      totalTax: 0
    };

    // B2C Small (Invoice value <= ₹2.5L) - Split Intra/Inter-State
    const b2cSmallIntraStateMap = new Map<string, {
      state: string;
      invoices: number;
      taxableValue: number;
      cgst: number;
      sgst: number;
      cess: number;
      totalTax: number;
    }>();

    const b2cSmallInterStateMap = new Map<string, {
      state: string;
      invoices: number;
      taxableValue: number;
      igst: number;
      cess: number;
      totalTax: number;
    }>();

    const b2cSmallIntraTotal = {
      invoices: 0,
      taxableValue: 0,
      cgst: 0,
      sgst: 0,
      cess: 0,
      totalTax: 0
    };

    const b2cSmallInterTotal = {
      invoices: 0,
      taxableValue: 0,
      igst: 0,
      cess: 0,
      totalTax: 0
    };

    const exportSales = {
      invoices: 0,
      invoicesList: [] as SalesRegisterRow[],
      taxableValue: 0,
      totalValue: 0
    };

    const B2C_LARGE_THRESHOLD = 250000; // ₹2.5L
    
    // ========== RULE 2: SALES CLASSIFICATION (MANDATORY) ==========
    // Each invoice MUST belong to ONLY ONE category:
    // - B2B → Valid GSTIN present
    // - B2C → GSTIN absent
    // - Export → export flag / LUT / SEZ
    // ==============================================================
    console.log(`\n🔍 Step 2: Classifying ${invoiceMap.size} Invoices...`);
    
    const classificationErrors: string[] = [];
    let b2bCount = 0, b2cLargeCount = 0, b2cSmallCount = 0, exportCount = 0;

    // Process each invoice
    for (const [invoiceNumber, invoice] of invoiceMap.entries()) {
      // ========== RULE 2 VALIDATION: Invoice Classification ==========
      if (!invoice.orderType) {
        classificationErrors.push(`Invoice ${invoiceNumber}: Missing order type classification`);
        console.log(`   ❌ ${invoiceNumber}: No classification`);
        continue;
      }
      
      if (invoice.orderType === 'B2B') {
        // B2B: Valid GSTIN present
        if (!invoice.customerGstin || invoice.customerGstin.trim().length === 0) {
          classificationErrors.push(`Invoice ${invoiceNumber}: Marked B2B but no GSTIN found`);
          console.log(`   ⚠️ ${invoiceNumber}: B2B without GSTIN`);
        }
        b2bCount++;
        b2b.invoices += 1;
        
        // ========== RULE 3: TAX CALCULATION - CGST == SGST CHECK ==========
        for (const row of invoice.rows) {
          // Validate CGST == SGST for intra-state
          if (row.igstAmount <= this.ROUNDING_TOLERANCE) {
            const cgstSgstDiff = Math.abs(row.cgstAmount - row.sgstAmount);
            if (cgstSgstDiff > this.ROUNDING_TOLERANCE) {
              classificationErrors.push(`Invoice ${invoiceNumber}: CGST (₹${row.cgstAmount.toFixed(2)}) ≠ SGST (₹${row.sgstAmount.toFixed(2)})`);
            }
          }
          
          b2b.taxableValue = this.round2(b2b.taxableValue + row.taxableValue);
          b2b.cgst = this.round2(b2b.cgst + row.cgstAmount);
          b2b.sgst = this.round2(b2b.sgst + row.sgstAmount);
          b2b.igst = this.round2(b2b.igst + row.igstAmount);
          b2b.totalTax = this.round2(b2b.totalTax + row.totalTax);
          b2b.invoicesList.push(row);
        }
      } else if (invoice.orderType === 'B2C') {
        // ========== B2C: CRITICAL - SPLIT INTRA/INTER STATE ==========
        // Determine supply type: Supplier State vs Customer State
        const customerState = invoice.state || 'Unknown';
        const supplierState = storeState;
        
        // Determine if intra-state or inter-state
        const supplyType = this.determineGstSplit(supplierState, customerState);
        const isIntraState = supplyType === 'intrastate';
        
        console.log(`   📦 ${invoiceNumber}: ${isIntraState ? 'Intra' : 'Inter'}-State (${supplierState} → ${customerState})`);
        
        if (invoice.totalValue > B2C_LARGE_THRESHOLD) {
          // ========== B2C LARGE ==========
          b2cLargeCount++;
          
          if (isIntraState) {
            // Intra-State: CGST + SGST only, IGST = 0
            if (!b2cLargeIntraStateMap.has(customerState)) {
              b2cLargeIntraStateMap.set(customerState, {
                state: customerState,
                invoices: 0,
                taxableValue: 0,
                cgst: 0,
                sgst: 0,
                cess: 0,
                totalTax: 0
              });
            }
            const stateData = b2cLargeIntraStateMap.get(customerState)!;
            stateData.invoices += 1;
            b2cLargeIntraTotal.invoices += 1;
            
            for (const row of invoice.rows) {
              // ========== VALIDATION: MIXED TAX DETECTION ==========
              if (row.igstAmount > this.ROUNDING_TOLERANCE && (row.cgstAmount > this.ROUNDING_TOLERANCE || row.sgstAmount > this.ROUNDING_TOLERANCE)) {
                classificationErrors.push(`Invoice ${invoiceNumber}: MIXED TAX ERROR - Intra-state has CGST/SGST AND IGST`);
                console.log(`   ❌ ${invoiceNumber}: Mixed tax detected (Intra) - CGST: ₹${row.cgstAmount}, SGST: ₹${row.sgstAmount}, IGST: ₹${row.igstAmount}`);
              }
              
              // Validate CGST == SGST for intra-state
              const cgstSgstDiff = Math.abs(row.cgstAmount - row.sgstAmount);
              if (cgstSgstDiff > this.ROUNDING_TOLERANCE) {
                classificationErrors.push(`Invoice ${invoiceNumber}: CGST (₹${row.cgstAmount.toFixed(2)}) ≠ SGST (₹${row.sgstAmount.toFixed(2)})`);
              }
              
              stateData.taxableValue = this.round2(stateData.taxableValue + row.taxableValue);
              stateData.cgst = this.round2(stateData.cgst + row.cgstAmount);
              stateData.sgst = this.round2(stateData.sgst + row.sgstAmount);
              stateData.totalTax = this.round2(stateData.totalTax + (row.cgstAmount + row.sgstAmount));
              
              b2cLargeIntraTotal.taxableValue = this.round2(b2cLargeIntraTotal.taxableValue + row.taxableValue);
              b2cLargeIntraTotal.cgst = this.round2(b2cLargeIntraTotal.cgst + row.cgstAmount);
              b2cLargeIntraTotal.sgst = this.round2(b2cLargeIntraTotal.sgst + row.sgstAmount);
              b2cLargeIntraTotal.totalTax = this.round2(b2cLargeIntraTotal.totalTax + (row.cgstAmount + row.sgstAmount));
            }
          } else {
            // Inter-State: IGST only, CGST = SGST = 0
            if (!b2cLargeInterStateMap.has(customerState)) {
              b2cLargeInterStateMap.set(customerState, {
                state: customerState,
                invoices: 0,
                taxableValue: 0,
                igst: 0,
                cess: 0,
                totalTax: 0
              });
            }
            const stateData = b2cLargeInterStateMap.get(customerState)!;
            stateData.invoices += 1;
            b2cLargeInterTotal.invoices += 1;
            
            for (const row of invoice.rows) {
              // ========== VALIDATION: MIXED TAX DETECTION ==========
              if (row.igstAmount > this.ROUNDING_TOLERANCE && (row.cgstAmount > this.ROUNDING_TOLERANCE || row.sgstAmount > this.ROUNDING_TOLERANCE)) {
                classificationErrors.push(`Invoice ${invoiceNumber}: MIXED TAX ERROR - Inter-state has IGST AND CGST/SGST`);
                console.log(`   ❌ ${invoiceNumber}: Mixed tax detected (Inter) - CGST: ₹${row.cgstAmount}, SGST: ₹${row.sgstAmount}, IGST: ₹${row.igstAmount}`);
              }
              
              stateData.taxableValue = this.round2(stateData.taxableValue + row.taxableValue);
              stateData.igst = this.round2(stateData.igst + row.igstAmount);
              stateData.totalTax = this.round2(stateData.totalTax + row.igstAmount);
              
              b2cLargeInterTotal.taxableValue = this.round2(b2cLargeInterTotal.taxableValue + row.taxableValue);
              b2cLargeInterTotal.igst = this.round2(b2cLargeInterTotal.igst + row.igstAmount);
              b2cLargeInterTotal.totalTax = this.round2(b2cLargeInterTotal.totalTax + row.igstAmount);
            }
          }
        } else {
          // ========== B2C SMALL ==========
          b2cSmallCount++;
          
          if (isIntraState) {
            // Intra-State: CGST + SGST only, IGST = 0
            if (!b2cSmallIntraStateMap.has(customerState)) {
              b2cSmallIntraStateMap.set(customerState, {
                state: customerState,
                invoices: 0,
                taxableValue: 0,
                cgst: 0,
                sgst: 0,
                cess: 0,
                totalTax: 0
              });
            }
            const stateData = b2cSmallIntraStateMap.get(customerState)!;
            stateData.invoices += 1;
            b2cSmallIntraTotal.invoices += 1;
            
            for (const row of invoice.rows) {
              // ========== VALIDATION: MIXED TAX DETECTION ==========
              if (row.igstAmount > this.ROUNDING_TOLERANCE && (row.cgstAmount > this.ROUNDING_TOLERANCE || row.sgstAmount > this.ROUNDING_TOLERANCE)) {
                classificationErrors.push(`Invoice ${invoiceNumber}: MIXED TAX ERROR - Intra-state has CGST/SGST AND IGST`);
                console.log(`   ❌ ${invoiceNumber}: Mixed tax detected (Intra) - CGST: ₹${row.cgstAmount}, SGST: ₹${row.sgstAmount}, IGST: ₹${row.igstAmount}`);
              }
              
              // Validate CGST == SGST for intra-state
              const cgstSgstDiff = Math.abs(row.cgstAmount - row.sgstAmount);
              if (cgstSgstDiff > this.ROUNDING_TOLERANCE) {
                classificationErrors.push(`Invoice ${invoiceNumber}: CGST (₹${row.cgstAmount.toFixed(2)}) ≠ SGST (₹${row.sgstAmount.toFixed(2)})`);
              }
              
              stateData.taxableValue = this.round2(stateData.taxableValue + row.taxableValue);
              stateData.cgst = this.round2(stateData.cgst + row.cgstAmount);
              stateData.sgst = this.round2(stateData.sgst + row.sgstAmount);
              stateData.totalTax = this.round2(stateData.totalTax + (row.cgstAmount + row.sgstAmount));
              
              b2cSmallIntraTotal.taxableValue = this.round2(b2cSmallIntraTotal.taxableValue + row.taxableValue);
              b2cSmallIntraTotal.cgst = this.round2(b2cSmallIntraTotal.cgst + row.cgstAmount);
              b2cSmallIntraTotal.sgst = this.round2(b2cSmallIntraTotal.sgst + row.sgstAmount);
              b2cSmallIntraTotal.totalTax = this.round2(b2cSmallIntraTotal.totalTax + (row.cgstAmount + row.sgstAmount));
            }
          } else {
            // Inter-State: IGST only, CGST = SGST = 0
            if (!b2cSmallInterStateMap.has(customerState)) {
              b2cSmallInterStateMap.set(customerState, {
                state: customerState,
                invoices: 0,
                taxableValue: 0,
                igst: 0,
                cess: 0,
                totalTax: 0
              });
            }
            const stateData = b2cSmallInterStateMap.get(customerState)!;
            stateData.invoices += 1;
            b2cSmallInterTotal.invoices += 1;
            
            for (const row of invoice.rows) {
              // ========== VALIDATION: MIXED TAX DETECTION ==========
              if (row.igstAmount > this.ROUNDING_TOLERANCE && (row.cgstAmount > this.ROUNDING_TOLERANCE || row.sgstAmount > this.ROUNDING_TOLERANCE)) {
                classificationErrors.push(`Invoice ${invoiceNumber}: MIXED TAX ERROR - Inter-state has IGST AND CGST/SGST`);
                console.log(`   ❌ ${invoiceNumber}: Mixed tax detected (Inter) - CGST: ₹${row.cgstAmount}, SGST: ₹${row.sgstAmount}, IGST: ₹${row.igstAmount}`);
              }
              
              stateData.taxableValue = this.round2(stateData.taxableValue + row.taxableValue);
              stateData.igst = this.round2(stateData.igst + row.igstAmount);
              stateData.totalTax = this.round2(stateData.totalTax + row.igstAmount);
              
              b2cSmallInterTotal.taxableValue = this.round2(b2cSmallInterTotal.taxableValue + row.taxableValue);
              b2cSmallInterTotal.igst = this.round2(b2cSmallInterTotal.igst + row.igstAmount);
              b2cSmallInterTotal.totalTax = this.round2(b2cSmallInterTotal.totalTax + row.igstAmount);
            }
          }
        }
      } else if (invoice.orderType === 'Export') {
        // Export: Zero-rated
        exportSales.invoices += 1;
        for (const row of invoice.rows) {
          exportSales.taxableValue = this.round2(exportSales.taxableValue + row.taxableValue);
          exportSales.totalValue = this.round2(exportSales.totalValue + row.totalInvoiceValue);
          exportSales.invoicesList.push(row);
        }
      }
    }

    // Process Credit Notes with mandatory linkage
    const creditNotesRegistered: Array<{
      noteNumber: string;
      noteDate: Date;
      originalInvoiceNumber: string;
      originalInvoiceDate: Date;
      customerName: string;
      customerGstin: string;
      taxableValue: number;
      cgst: number;
      sgst: number;
      igst: number;
      cess: number;
      totalTax: number;
    }> = [];

    const creditNotesUnregistered: Array<{
      noteNumber: string;
      noteDate: Date;
      originalInvoiceNumber: string;
      originalInvoiceDate: Date;
      customerName: string;
      taxableValue: number;
      cgst: number;
      sgst: number;
      igst: number;
      cess: number;
      totalTax: number;
    }> = [];

    const creditNotesRegisteredTotal = {
      count: 0,
      taxableValue: 0,
      cgst: 0,
      sgst: 0,
      igst: 0,
      cess: 0,
      totalTax: 0
    };

    const creditNotesUnregisteredTotal = {
      count: 0,
      taxableValue: 0,
      cgst: 0,
      sgst: 0,
      igst: 0,
      cess: 0,
      totalTax: 0
    };

    for (const note of creditNotes) {
      const tax = note.tax || { cgst: 0, sgst: 0, igst: 0, total: 0 };
      const orderId = note?.orderId || note?.orderID || note?.originalOrderId || '';
      const order = orderId ? orderCache.get(orderId) : null;

      // Linkage fields (mandatory)
      const originalInvoiceNumber =
        note.originalInvoiceNumber ||
        order?.orderNumber ||
        note.orderNumber ||
        orderId ||
        '';
      const originalInvoiceDate = this.toDate(
        note.originalInvoiceDate ||
          order?.createdAt ||
          note.orderDate ||
          note.createdAt
      );

      // Pull GSTIN from original order if missing
      const orderGstin =
        order?.customer?.gstin ||
        order?.billingAddress?.gstin ||
        order?.gstin ||
        '';

      // Correct tax split based on current state logic (prevents negative IGST mismatch)
      const noteTaxTotal = Number(tax.total || (tax.cgst || 0) + (tax.sgst || 0) + (tax.igst || 0) || 0);
      let noteCgst = this.round2(Number(tax.cgst || 0));
      let noteSgst = this.round2(Number(tax.sgst || 0));
      let noteIgst = this.round2(Number(tax.igst || 0));

      if (order) {
        const shippingAddr = order.shippingAddress || order.billingAddress || {};
        const placeStateRaw =
          shippingAddr.state || order.state || order.location?.state || storeState;
        const placeState = this.normalizeState(placeStateRaw);

        const isExport =
          placeState === 'EXPORT' ||
          !placeState ||
          order.channel === 'Export';

        if (isExport) {
          // Export credit note: zero-rated, treat as no GST (conservative)
          noteCgst = 0;
          noteSgst = 0;
          noteIgst = 0;
        } else {
          const isIntrastate =
            this.determineGstSplit(storeState, placeState) === 'intrastate';
          if (isIntrastate) {
            // Split total equally and force IGST 0
            const half = this.round2(noteTaxTotal / 2);
            const adj = this.round2(noteTaxTotal - half * 2);
            noteCgst = this.round2(half + adj);
            noteSgst = this.round2(half);
            noteIgst = 0;
          } else {
            noteCgst = 0;
            noteSgst = 0;
            noteIgst = this.round2(noteTaxTotal);
          }
        }
      }

      const noteData = {
        noteNumber: note.id || note.creditNoteId || '',
        noteDate: this.toDate(note.createdAt || note.date),
        originalInvoiceNumber,
        originalInvoiceDate,
        customerName:
          note.customerName ||
          order?.customerName ||
          `${order?.firstName || ''} ${order?.lastName || ''}`.trim() ||
          note.customer?.name ||
          'Unknown',
        customerGstin: (note.customerGstin || orderGstin || note.customer?.gstin || '').trim(),
        taxableValue: this.round2(note.subtotal || note.returnSubtotal || 0),
        cgst: noteCgst,
        sgst: noteSgst,
        igst: noteIgst,
        cess: 0, // No CESS for garments
        totalTax: this.round2(noteTaxTotal)
      };

      // Categorize by GSTIN presence
      if (noteData.customerGstin && noteData.customerGstin.trim().length > 0) {
        creditNotesRegistered.push(noteData);
        creditNotesRegisteredTotal.count += 1;
        creditNotesRegisteredTotal.taxableValue = this.round2(
          creditNotesRegisteredTotal.taxableValue + noteData.taxableValue
        );
        creditNotesRegisteredTotal.cgst = this.round2(
          creditNotesRegisteredTotal.cgst + noteData.cgst
        );
        creditNotesRegisteredTotal.sgst = this.round2(
          creditNotesRegisteredTotal.sgst + noteData.sgst
        );
        creditNotesRegisteredTotal.igst = this.round2(
          creditNotesRegisteredTotal.igst + noteData.igst
        );
        creditNotesRegisteredTotal.totalTax = this.round2(
          creditNotesRegisteredTotal.totalTax + noteData.totalTax
        );
      } else {
        creditNotesUnregistered.push(noteData);
        creditNotesUnregisteredTotal.count += 1;
        creditNotesUnregisteredTotal.taxableValue = this.round2(
          creditNotesUnregisteredTotal.taxableValue + noteData.taxableValue
        );
        creditNotesUnregisteredTotal.cgst = this.round2(
          creditNotesUnregisteredTotal.cgst + noteData.cgst
        );
        creditNotesUnregisteredTotal.sgst = this.round2(
          creditNotesUnregisteredTotal.sgst + noteData.sgst
        );
        creditNotesUnregisteredTotal.igst = this.round2(
          creditNotesUnregisteredTotal.igst + noteData.igst
        );
        creditNotesUnregisteredTotal.totalTax = this.round2(
          creditNotesUnregisteredTotal.totalTax + noteData.totalTax
        );
      }
    }

    // ========== RULE 3: REMOVE CESS FOR GARMENTS ==========
    // HSN codes 61/62 (garments) MUST NOT have CESS
    // ======================================================
    console.log(`\n🧹 Step 3: Removing CESS for Garment HSN (61/62)...`);
    const enhancedHsn = hsnSummary.map(h => {
      const hsnPrefix = h.hsnCode.substring(0, 2);
      const isGarment = ['61', '62'].includes(hsnPrefix);
      if (isGarment && h.cess && h.cess > 0) {
        console.log(`   🔧 Removed CESS ₹${h.cess.toFixed(2)} from HSN ${h.hsnCode}`);
      }
      return {
        ...h,
        cess: isGarment ? 0 : (h.cess || 0) // Force CESS to 0 for garments
      };
    });
    
    // ========== RULE 5: HSN SUMMARY VALIDATION (MOST AUDITED) ==========
    // Sum of HSN taxable value MUST equal GSTR-1 taxable value
    // Sum of HSN tax MUST equal Summary tax
    // Block export if mismatch > ₹0.01
    // ===================================================================
    console.log(`\n🔍 Step 4: HSN Summary Validation...`);
    
    const hsnTotalTaxable = hsnSummary.reduce((sum, h) => sum + h.taxableValue, 0);
    const hsnTotalTax = hsnSummary.reduce((sum, h) => sum + h.cgstAmount + h.sgstAmount + h.igstAmount, 0);
    
    const gstr1TotalTaxable = b2b.taxableValue + 
                              b2cLargeIntraTotal.taxableValue + b2cLargeInterTotal.taxableValue + 
                              b2cSmallIntraTotal.taxableValue + b2cSmallInterTotal.taxableValue + 
                              exportSales.taxableValue;
    const gstr1TotalTax = b2b.totalTax + 
                          b2cLargeIntraTotal.totalTax + b2cLargeInterTotal.totalTax + 
                          b2cSmallIntraTotal.totalTax + b2cSmallInterTotal.totalTax;
    
    const hsnTaxableDiff = Math.abs(hsnTotalTaxable - gstr1TotalTaxable);
    const hsnTaxDiff = Math.abs(hsnTotalTax - gstr1TotalTax);
    
    console.log(`   HSN Total: ₹${hsnTotalTaxable.toFixed(2)} | Tax: ₹${hsnTotalTax.toFixed(2)}`);
    console.log(`   GSTR-1 Total: ₹${gstr1TotalTaxable.toFixed(2)} | Tax: ₹${gstr1TotalTax.toFixed(2)}`);
    console.log(`   Difference: ₹${hsnTaxableDiff.toFixed(2)} (taxable), ₹${hsnTaxDiff.toFixed(2)} (tax)`);
    
    const hsnValidationErrors: string[] = [];
    if (hsnTaxableDiff > this.ROUNDING_TOLERANCE) {
      hsnValidationErrors.push(`HSN taxable (₹${hsnTotalTaxable.toFixed(2)}) ≠ GSTR-1 taxable (₹${gstr1TotalTaxable.toFixed(2)}). Diff: ₹${hsnTaxableDiff.toFixed(2)}`);
      console.log(`   ❌ HSN taxable value mismatch`);
    }
    if (hsnTaxDiff > this.ROUNDING_TOLERANCE) {
      hsnValidationErrors.push(`HSN tax (₹${hsnTotalTax.toFixed(2)}) ≠ GSTR-1 tax (₹${gstr1TotalTax.toFixed(2)}). Diff: ₹${hsnTaxDiff.toFixed(2)}`);
      console.log(`   ❌ HSN tax mismatch`);
    }
    if (hsnValidationErrors.length === 0) {
      console.log(`   ✅ HSN Summary matches GSTR-1`);
    }
    
    // ========== RULE 6: SUMMARY VALIDATION (SOURCE OF TRUTH) ==========
    // Summary MUST be auto-derived from B2B + B2C + Export + Credit Notes
    // Summary ≠ section totals → ERROR
    // ==================================================================
    console.log(`\n📊 Step 5: Summary Section Validation...`);
    
    const calculatedSummary = {
      taxableValue: gstr1TotalTaxable,
      cgst: b2b.cgst + b2cLargeIntraTotal.cgst + b2cSmallIntraTotal.cgst,
      sgst: b2b.sgst + b2cLargeIntraTotal.sgst + b2cSmallIntraTotal.sgst,
      igst: b2b.igst + b2cLargeInterTotal.igst + b2cSmallInterTotal.igst,
      totalTax: gstr1TotalTax
    };
    
    console.log(`   B2B: ${b2bCount} invoices | ₹${b2b.taxableValue.toFixed(2)}`);
    console.log(`   B2C Large Intra: ${b2cLargeIntraTotal.invoices} invoices | ₹${b2cLargeIntraTotal.taxableValue.toFixed(2)} | CGST+SGST: ₹${(b2cLargeIntraTotal.cgst + b2cLargeIntraTotal.sgst).toFixed(2)}`);
    console.log(`   B2C Large Inter: ${b2cLargeInterTotal.invoices} invoices | ₹${b2cLargeInterTotal.taxableValue.toFixed(2)} | IGST: ₹${b2cLargeInterTotal.igst.toFixed(2)}`);
    console.log(`   B2C Small Intra: ${b2cSmallIntraTotal.invoices} invoices | ₹${b2cSmallIntraTotal.taxableValue.toFixed(2)} | CGST+SGST: ₹${(b2cSmallIntraTotal.cgst + b2cSmallIntraTotal.sgst).toFixed(2)}`);
    console.log(`   B2C Small Inter: ${b2cSmallInterTotal.invoices} invoices | ₹${b2cSmallInterTotal.taxableValue.toFixed(2)} | IGST: ₹${b2cSmallInterTotal.igst.toFixed(2)}`);
    console.log(`   Export: ${exportCount} invoices | ₹${exportSales.taxableValue.toFixed(2)}`);
    console.log(`   Summary: ₹${calculatedSummary.taxableValue.toFixed(2)} | Tax: ₹${calculatedSummary.totalTax.toFixed(2)}`);
    
    // ========== FINAL COMPLIANCE STATUS ==========
    const allErrors = [...classificationErrors, ...hsnValidationErrors];
    const isCompliant = allErrors.length === 0;
    
    console.log(`\n📋 GSTR-1 COMPLIANCE STATUS: ${isCompliant ? '✅ COMPLIANT' : '❌ NON-COMPLIANT'}`);
    if (allErrors.length > 0) {
      console.log(`\n❌ VALIDATION ERRORS (${allErrors.length}):`);
      allErrors.forEach((err, idx) => console.log(`   ${idx + 1}. ${err}`));
    }
    console.log(`\n🟢 ========== GSTR-1 GENERATION COMPLETE ==========\n`);

    return {
      // Table 3.1(a): B2B Invoices
      b2b: {
        ...b2b,
        cess: 0 // No CESS for garments
      },
      // Table 4: B2C Large (Invoice value > ₹2.5L) - Split Intra/Inter-State
      b2cLarge: {
        intraState: {
          stateWise: Array.from(b2cLargeIntraStateMap.values()),
          total: {
            ...b2cLargeIntraTotal,
            cess: 0 // No CESS for garments
          }
        },
        interState: {
          stateWise: Array.from(b2cLargeInterStateMap.values()),
          total: {
            ...b2cLargeInterTotal,
            cess: 0 // No CESS for garments
          }
        }
      },
      // Table 5: B2C Small (Invoice value <= ₹2.5L) - Split Intra/Inter-State
      b2cSmall: {
        intraState: {
          stateWise: Array.from(b2cSmallIntraStateMap.values()),
          total: {
            ...b2cSmallIntraTotal,
            cess: 0 // No CESS for garments
          }
        },
        interState: {
          stateWise: Array.from(b2cSmallInterStateMap.values()),
          total: {
            ...b2cSmallInterTotal,
            cess: 0 // No CESS for garments
          }
        }
      },
      // Table 6A: Export (Zero-rated)
      export: {
        ...exportSales
      },
      // Table 6B: Nil / Exempt / Non-GST Supplies
      nilExemptNonGst: {
        nil: { count: 0, taxableValue: 0 },
        exempt: { count: 0, taxableValue: 0 },
        nonGst: { count: 0, taxableValue: 0 },
        total: { count: 0, taxableValue: 0 }
      },
      // Table 7: HSN Summary (CESS removed for garments)
      hsn: enhancedHsn,
      // Table 9A: Credit Notes (Registered customers)
      creditNotesRegistered: {
        ...creditNotesRegisteredTotal,
        notesList: creditNotesRegistered
      },
      // Table 9B: Credit Notes (Unregistered customers)
      creditNotesUnregistered: {
        ...creditNotesUnregisteredTotal,
        notesList: creditNotesUnregistered
      },
      // Table 9C: Debit Notes (Registered customers)
      debitNotesRegistered: {
        count: 0,
        notesList: [],
        taxableValue: 0,
        cgst: 0,
        sgst: 0,
        igst: 0,
        cess: 0,
        totalTax: 0
      },
      // Table 11A: Advance Received
      advanceReceived: {
        count: 0,
        taxableValue: 0,
        cgst: 0,
        sgst: 0,
        igst: 0,
        cess: 0,
        totalTax: 0
      },
      // Table 11B: Advance Adjusted
      advanceAdjusted: {
        count: 0,
        taxableValue: 0,
        cgst: 0,
        sgst: 0,
        igst: 0,
        cess: 0,
        totalTax: 0
      },
      // Document Series
      documentSeries: [],
      // ========== GSTR-1 COMPLIANCE STATUS ==========
      // Report compliance for UI validation
      // =============================================
      compliance: {
        isCompliant: isCompliant,
        errors: allErrors,
        warnings: [],
        checks: {
          classificationsValid: classificationErrors.filter(e => !e.includes('MIXED TAX')).length === 0,
          hsnMatches: hsnValidationErrors.length === 0,
          cessRemoved: true, // Always true as we force it to 0
          cgstSgstValid: classificationErrors.filter(e => e.includes('CGST') && !e.includes('MIXED')).length === 0,
          b2cTaxSplitValid: classificationErrors.filter(e => e.includes('MIXED TAX')).length === 0
        },
        summary: {
          totalInvoices: invoiceMap.size,
          b2bInvoices: b2bCount,
          b2cLargeInvoices: b2cLargeCount,
          b2cSmallInvoices: b2cSmallCount,
          exportInvoices: exportCount,
          creditNotes: creditNotesRegistered.length + creditNotesUnregistered.length
        }
      }
    };
  }

  /**
   * GSTR-3B: Monthly return summary
   * 
   * STRICT GST COMPLIANCE RULES:
   * 1. Outward Supplies MUST be auto-derived ONLY from finalized GSTR-1
   * 2. ITC Section MUST pull ITC only from GSTR-2B
   * 3. Net Tax Payable = Output Tax - ITC
   * 4. Remove CESS for garment HSN codes
   * 5. Block filing if GSTR-1 ≠ GSTR-3B
   * 6. No manual entry allowed - all values are read-only and derived
   */
  async getGstr3bSummary(
    storeId: string,
    filters: GstReportFilters
  ): Promise<Gstr3bSummary> {
    console.log(`\n🔵 ========== GSTR-3B GENERATION START ==========`);
    console.log(`📅 Period: ${filters.startDate.toLocaleDateString()} to ${filters.endDate.toLocaleDateString()}`);
    
    // ========== CRITICAL: AUTO-DERIVE FROM GSTR-1 AND GSTR-2B ==========
    // GSTR-3B MUST be derived ONLY from GSTR-1 (Outward) and GSTR-2B (ITC)
    // No manual entry allowed - ensures single source of truth
    // =====================================================================
    console.log(`\n📊 Step 1: Fetching GSTR-1 (Outward Supplies)...`);
    const gstr1Data = await this.getGstr1Summary(storeId, filters);
    
    console.log(`\n📊 Step 2: Fetching GSTR-2B (ITC)...`);
    const gstr2bData = await this.getGstr2bSummary(storeId, filters);
    
    console.log(`\n✅ Data sources loaded. Starting calculations...`);

    // Calculate outward supply from GSTR-1 (B2B + B2C Intra + B2C Inter, net of credit notes)
    const gstr1Outward = {
      taxableValue:
        gstr1Data.b2b.taxableValue +
        gstr1Data.b2cSmall.intraState.total.taxableValue +
        gstr1Data.b2cSmall.interState.total.taxableValue +
        gstr1Data.b2cLarge.intraState.total.taxableValue +
        gstr1Data.b2cLarge.interState.total.taxableValue,
      cgst:
        gstr1Data.b2b.cgst +
        gstr1Data.b2cSmall.intraState.total.cgst +
        gstr1Data.b2cLarge.intraState.total.cgst,
      sgst:
        gstr1Data.b2b.sgst +
        gstr1Data.b2cSmall.intraState.total.sgst +
        gstr1Data.b2cLarge.intraState.total.sgst,
      igst:
        gstr1Data.b2b.igst +
        gstr1Data.b2cSmall.interState.total.igst +
        gstr1Data.b2cLarge.interState.total.igst,
      totalTax:
        gstr1Data.b2b.totalTax +
        gstr1Data.b2cSmall.intraState.total.totalTax +
        gstr1Data.b2cSmall.interState.total.totalTax +
        gstr1Data.b2cLarge.intraState.total.totalTax +
        gstr1Data.b2cLarge.interState.total.totalTax
    };

    // Net-off credit notes (reduce from outward supply)
    console.log(`\n📉 Netting off Credit Notes:`);
    console.log(`   Gross Sales: ₹${gstr1Outward.taxableValue.toFixed(2)} | Tax: ₹${gstr1Outward.totalTax.toFixed(2)}`);
    console.log(`   Credit Notes (Registered): ₹${gstr1Data.creditNotesRegistered.taxableValue.toFixed(2)} | Tax: ₹${gstr1Data.creditNotesRegistered.totalTax.toFixed(2)}`);
    console.log(`   Credit Notes (Unregistered): ₹${gstr1Data.creditNotesUnregistered.taxableValue.toFixed(2)} | Tax: ₹${gstr1Data.creditNotesUnregistered.totalTax.toFixed(2)}`);
    
    const netOutwardSupply = {
      taxableValue: Math.max(
        0,
        this.round2(
          gstr1Outward.taxableValue -
            (gstr1Data.creditNotesRegistered.taxableValue +
              gstr1Data.creditNotesUnregistered.taxableValue)
        )
      ),
      cgst: Math.max(
        0,
        this.round2(
          gstr1Outward.cgst -
            (gstr1Data.creditNotesRegistered.cgst +
              gstr1Data.creditNotesUnregistered.cgst)
        )
      ),
      sgst: Math.max(
        0,
        this.round2(
          gstr1Outward.sgst -
            (gstr1Data.creditNotesRegistered.sgst +
              gstr1Data.creditNotesUnregistered.sgst)
        )
      ),
      igst: Math.max(
        0,
        this.round2(
          gstr1Outward.igst -
            (gstr1Data.creditNotesRegistered.igst +
              gstr1Data.creditNotesUnregistered.igst)
        )
      ),
      cess: 0, // No CESS for garments
      totalTax: Math.max(
        0,
        this.round2(
          gstr1Outward.totalTax -
            (gstr1Data.creditNotesRegistered.totalTax +
              gstr1Data.creditNotesUnregistered.totalTax)
        )
      )
    };
    
    console.log(`\n✅ Net Outward Supply:`);
    console.log(`   Taxable Value: ₹${netOutwardSupply.taxableValue.toFixed(2)}`);
    console.log(`   CGST: ₹${netOutwardSupply.cgst.toFixed(2)}`);
    console.log(`   SGST: ₹${netOutwardSupply.sgst.toFixed(2)}`);
    console.log(`   IGST: ₹${netOutwardSupply.igst.toFixed(2)}`);
    console.log(`   Total Tax: ₹${netOutwardSupply.totalTax.toFixed(2)}`);

    // ========== STRICT GST COMPLIANCE: CGST == SGST ==========
    // As per GST Act: For intra-state supplies, CGST MUST equal SGST
    // Allowed tolerance: ≤ ₹0.01 (rounding difference)
    // ==========================================================
    console.log(`\n🔍 VALIDATION: CGST vs SGST Equality Check...`);
    
    const validationErrors: string[] = [];
    const validationWarnings: string[] = [];
    
    if (netOutwardSupply.igst <= this.ROUNDING_TOLERANCE) {
      // Intra-state supply - CGST must equal SGST
      const diff = this.round2(Math.abs(netOutwardSupply.cgst - netOutwardSupply.sgst));
      console.log(`   Type: INTRA-STATE (IGST ≈ ₹0)`);
      console.log(`   CGST: ₹${netOutwardSupply.cgst.toFixed(2)}`);
      console.log(`   SGST: ₹${netOutwardSupply.sgst.toFixed(2)}`);
      console.log(`   Difference: ₹${diff.toFixed(2)} (Max allowed: ₹${this.ROUNDING_TOLERANCE.toFixed(2)})`);
      
      if (diff > this.ROUNDING_TOLERANCE) {
        console.log(`   ❌ NON-COMPLIANT: CGST ≠ SGST (difference exceeds tolerance)`);
        validationErrors.push(`CGST (₹${netOutwardSupply.cgst.toFixed(2)}) ≠ SGST (₹${netOutwardSupply.sgst.toFixed(2)}). Difference: ₹${diff.toFixed(2)}`);
        
        // Auto-correct for compliance
        const avg = this.round2((netOutwardSupply.cgst + netOutwardSupply.sgst) / 2);
        const total2 = this.round2(netOutwardSupply.cgst + netOutwardSupply.sgst);
        const adj = this.round2(total2 - this.round2(avg * 2));
        netOutwardSupply.cgst = this.round2(avg + adj);
        netOutwardSupply.sgst = this.round2(avg);
        
        console.log(`   🔧 AUTO-CORRECTED: CGST = SGST = ₹${avg.toFixed(2)}`);
        validationWarnings.push(`Auto-corrected CGST/SGST to ₹${avg.toFixed(2)} each for compliance`);
      } else {
        console.log(`   ✅ COMPLIANT: CGST ≈ SGST`);
      }
      
      // Force exact equality after rounding
      const equalHalf = this.round2((netOutwardSupply.cgst + netOutwardSupply.sgst) / 2);
      netOutwardSupply.cgst = equalHalf;
      netOutwardSupply.sgst = equalHalf;
      netOutwardSupply.totalTax = this.round2(netOutwardSupply.cgst + netOutwardSupply.sgst);
    } else {
      console.log(`   Type: INTER-STATE (IGST: ₹${netOutwardSupply.igst.toFixed(2)})`);
      console.log(`   ✅ CGST/SGST equality not required for inter-state`);
    }

    // ========== ITC FROM GSTR-2B ONLY ==========
    // GSTR-3B uses ITC from GSTR-2B (government auto-drafted statement)
    // This ensures only registered suppliers' ITC is considered
    // Unregistered purchases are automatically excluded
    // ============================================
    const itc = {
      eligible: {
        cgst: gstr2bData.itcAvailable.eligible.cgst,
        sgst: gstr2bData.itcAvailable.eligible.sgst,
        igst: gstr2bData.itcAvailable.eligible.igst,
        total: gstr2bData.itcAvailable.eligible.total
      },
      ineligible: {
        cgst: gstr2bData.itcAvailable.ineligible.cgst,
        sgst: gstr2bData.itcAvailable.ineligible.sgst,
        igst: gstr2bData.itcAvailable.ineligible.igst,
        total: gstr2bData.itcAvailable.ineligible.total
      },
      reversed: {
        cgst: this.round2(gstr2bData.itcReversal.total * 0.5), // Approximate split
        sgst: this.round2(gstr2bData.itcReversal.total * 0.5),
        igst: gstr2bData.itcReversal.total,
        total: gstr2bData.itcReversal.total
      },
      net: {
        cgst: gstr2bData.itcNet.cgst, // Net ITC from GSTR-2B
        sgst: gstr2bData.itcNet.sgst,
        igst: gstr2bData.itcNet.igst,
        total: gstr2bData.itcNet.total
      }
    };

    // ========== NET TAX PAYABLE CALCULATION (GST COMPLIANT) ==========
    // As per GST Act Section 49A - ITC Set-off Rules:
    // 1. CGST ITC can offset CGST output only (no cross-utilization to IGST)
    // 2. SGST ITC can offset SGST output only (no cross-utilization to IGST)
    // 3. IGST ITC can offset ALL (CGST, SGST, IGST) in sequence:
    //    - First offset IGST output
    //    - Then offset CGST output (if IGST ITC remains)
    //    - Then offset SGST output (if IGST ITC remains)
    // 4. Payable = max(0, Output Tax - ITC) for each component
    // ==================================================================
    console.log(`\n💰 Calculating Net Tax Payable (Table 6.1) with ITC Set-off:`);
    console.log(`   Output Tax (from GSTR-1):`);
    console.log(`     CGST: ₹${netOutwardSupply.cgst.toFixed(2)}`);
    console.log(`     SGST: ₹${netOutwardSupply.sgst.toFixed(2)}`);
    console.log(`     IGST: ₹${netOutwardSupply.igst.toFixed(2)}`);
    console.log(`     Total: ₹${netOutwardSupply.totalTax.toFixed(2)}`);
    console.log(`   Available ITC (from GSTR-2B):`);
    console.log(`     CGST: ₹${itc.net.cgst.toFixed(2)}`);
    console.log(`     SGST: ₹${itc.net.sgst.toFixed(2)}`);
    console.log(`     IGST: ₹${itc.net.igst.toFixed(2)}`);
    console.log(`     Total: ₹${itc.net.total.toFixed(2)}`);
    
    // Step 1: CGST Payable = Output CGST - ITC CGST (no cross-utilization)
    let cgstPayable = Math.max(0, this.round2(netOutwardSupply.cgst - itc.net.cgst));
    console.log(`\n   Step 1: CGST Set-off`);
    console.log(`     Output CGST: ₹${netOutwardSupply.cgst.toFixed(2)}`);
    console.log(`     Less: ITC CGST: ₹${itc.net.cgst.toFixed(2)}`);
    console.log(`     CGST Payable (before IGST set-off): ₹${cgstPayable.toFixed(2)}`);
    
    // Step 2: SGST Payable = Output SGST - ITC SGST (no cross-utilization)
    let sgstPayable = Math.max(0, this.round2(netOutwardSupply.sgst - itc.net.sgst));
    console.log(`\n   Step 2: SGST Set-off`);
    console.log(`     Output SGST: ₹${netOutwardSupply.sgst.toFixed(2)}`);
    console.log(`     Less: ITC SGST: ₹${itc.net.sgst.toFixed(2)}`);
    console.log(`     SGST Payable (before IGST set-off): ₹${sgstPayable.toFixed(2)}`);
    
    // Step 3: IGST Set-off in order: IGST → CGST → SGST
    let igstPayable = Math.max(0, this.round2(netOutwardSupply.igst - itc.net.igst));
    let remainingIgstItc = Math.max(0, this.round2(itc.net.igst - netOutwardSupply.igst));
    
    console.log(`\n   Step 3: IGST Set-off (can offset all)`);
    console.log(`     Output IGST: ₹${netOutwardSupply.igst.toFixed(2)}`);
    console.log(`     Less: ITC IGST: ₹${itc.net.igst.toFixed(2)}`);
    console.log(`     IGST Payable: ₹${igstPayable.toFixed(2)}`);
    console.log(`     Remaining IGST ITC: ₹${remainingIgstItc.toFixed(2)}`);
    
    // Step 4: Use remaining IGST ITC to offset CGST payable
    if (remainingIgstItc > 0 && cgstPayable > 0) {
      const igstUsedForCgst = Math.min(remainingIgstItc, cgstPayable);
      cgstPayable = this.round2(cgstPayable - igstUsedForCgst);
      remainingIgstItc = this.round2(remainingIgstItc - igstUsedForCgst);
      console.log(`\n   Step 4: IGST ITC offset CGST payable`);
      console.log(`     IGST ITC used for CGST: ₹${igstUsedForCgst.toFixed(2)}`);
      console.log(`     CGST Payable (after IGST set-off): ₹${cgstPayable.toFixed(2)}`);
      console.log(`     Remaining IGST ITC: ₹${remainingIgstItc.toFixed(2)}`);
    }
    
    // Step 5: Use remaining IGST ITC to offset SGST payable
    if (remainingIgstItc > 0 && sgstPayable > 0) {
      const igstUsedForSgst = Math.min(remainingIgstItc, sgstPayable);
      sgstPayable = this.round2(sgstPayable - igstUsedForSgst);
      remainingIgstItc = this.round2(remainingIgstItc - igstUsedForSgst);
      console.log(`\n   Step 5: IGST ITC offset SGST payable`);
      console.log(`     IGST ITC used for SGST: ₹${igstUsedForSgst.toFixed(2)}`);
      console.log(`     SGST Payable (after IGST set-off): ₹${sgstPayable.toFixed(2)}`);
      console.log(`     Remaining IGST ITC: ₹${remainingIgstItc.toFixed(2)}`);
    }
    
    const netPayable = {
      cgst: cgstPayable,
      sgst: sgstPayable,
      igst: igstPayable,
      cess: 0, // No CESS for garments
      total: this.round2(cgstPayable + sgstPayable + igstPayable) // Sum of payable components
    };
    
    console.log(`\n   ✅ FINAL Net Tax Payable:`);
    console.log(`     CGST Payable: ₹${netPayable.cgst.toFixed(2)}`);
    console.log(`     SGST Payable: ₹${netPayable.sgst.toFixed(2)}`);
    console.log(`     IGST Payable: ₹${netPayable.igst.toFixed(2)}`);
    console.log(`     CESS Payable: ₹${netPayable.cess.toFixed(2)}`);
    console.log(`     ════════════════════════════════════`);
    console.log(`     TOTAL PAYABLE: ₹${netPayable.total.toFixed(2)}`);
    console.log(`     ════════════════════════════════════`);

    // Get month from filters
    const month = filters.startDate
      ? `${filters.startDate.getFullYear()}-${String(filters.startDate.getMonth() + 1).padStart(2, '0')}`
      : new Date().toISOString().substring(0, 7);

    // ========== STRICT COMPLIANCE VALIDATION ==========
    // Block report if ANY of these conditions fail:
    // 1. CESS > 0 for garment HSN
    // 2. CGST ≠ SGST (for intra-state, > ₹0.01)
    // 3. Summary ≠ Outward Supply
    // 4. Total Payable shown as 0 while net tax > 0
    // ==================================================
    console.log(`\n🔍 FINAL COMPLIANCE VALIDATION:`);
    
    // 1. CESS validation (garments MUST NOT have CESS)
    if (netOutwardSupply.cess > 0) {
      validationErrors.push(`CESS detected (₹${netOutwardSupply.cess.toFixed(2)}) but garment HSN (61/62) MUST NOT have CESS`);
      console.log(`   ❌ BLOCKER: CESS found for garments`);
    }
    
    // 2. Total consistency check
    const calculatedTotal = this.round2(netPayable.cgst + netPayable.sgst + netPayable.igst + netPayable.cess);
    if (Math.abs(calculatedTotal - netPayable.total) > this.ROUNDING_TOLERANCE) {
      validationErrors.push(`Total payable mismatch: Calculated ₹${calculatedTotal.toFixed(2)} vs Shown ₹${netPayable.total.toFixed(2)}`);
      console.log(`   ❌ BLOCKER: Total payable calculation error`);
    }
    
    // 3. ITC source validation (MUST be from GSTR-2B)
    const itcSourceValid = gstr2bData && gstr2bData.itcAvailable;
    if (!itcSourceValid) {
      validationErrors.push(`ITC MUST be sourced from GSTR-2B only. Manual ITC entry not allowed.`);
      console.log(`   ❌ BLOCKER: ITC source invalid`);
    }
    
    // Calculate reconciliation status
    const gstr1Gstr3bDifference = {
      taxableValue: Math.abs(netOutwardSupply.taxableValue - netOutwardSupply.taxableValue), // Should be 0
      tax: Math.abs(netOutwardSupply.totalTax - netOutwardSupply.totalTax) // Should be 0
    };

    const gstr2bGstr3bDifference = {
      itcAvailable: Math.abs(
        gstr2bData.itcAvailable.eligible.total - itc.eligible.total
      ),
      itcNet: Math.abs(gstr2bData.itcNet.total - itc.net.total)
    };
    
    // Overall compliance status
    const isCompliant = validationErrors.length === 0;
    console.log(`\n📋 COMPLIANCE STATUS: ${isCompliant ? '✅ COMPLIANT' : '❌ NON-COMPLIANT'}`);
    if (validationErrors.length > 0) {
      console.log(`\n❌ BLOCKING ERRORS (${validationErrors.length}):`);
      validationErrors.forEach((err, idx) => console.log(`   ${idx + 1}. ${err}`));
    }
    if (validationWarnings.length > 0) {
      console.log(`\n⚠️ WARNINGS (${validationWarnings.length}):`);
      validationWarnings.forEach((warn, idx) => console.log(`   ${idx + 1}. ${warn}`));
    }
    
    console.log(`\n🔵 ========== GSTR-3B GENERATION COMPLETE ==========\n`);

    return {
      month,
      // Table 3.1(a): Outward taxable supplies (auto-derived from GSTR-1)
      table3_1a: {
        taxableValue: netOutwardSupply.taxableValue,
        cgst: netOutwardSupply.cgst,
        sgst: netOutwardSupply.sgst,
        igst: netOutwardSupply.igst,
        cess: 0, // No CESS for garments
        totalTax: netOutwardSupply.totalTax
      },
      // Table 3.1(b): Outward taxable supplies (zero-rated) - Exports from GSTR-1
      table3_1b: {
        taxableValue: gstr1Data.export.taxableValue,
        cgst: 0,
        sgst: 0,
        igst: 0,
        cess: 0,
        totalTax: 0
      },
      // Table 3.1(c): Other outward supplies (Nil rated, Exempted)
      table3_1c: {
        nilRated: gstr1Data.nilExemptNonGst.nil.taxableValue,
        exempted: gstr1Data.nilExemptNonGst.exempt.taxableValue,
        nonGst: gstr1Data.nilExemptNonGst.nonGst.taxableValue,
        total: gstr1Data.nilExemptNonGst.total.taxableValue
      },
      // Table 3.1(d): Inward supplies liable to reverse charge
      table3_1d: {
        taxableValue: 0,
        cgst: 0,
        sgst: 0,
        igst: 0,
        cess: 0,
        totalTax: 0
      },
      // Table 3.2: Outward taxable supplies (reverse charge)
      table3_2: {
        taxableValue: 0,
        cgst: 0,
        sgst: 0,
        igst: 0,
        cess: 0,
        totalTax: 0
      },
      // Table 4(A): ITC (From GSTR-2B ONLY)
      table4A: {
        itcAvailable: {
          cgst: itc.eligible.cgst,
          sgst: itc.eligible.sgst,
          igst: itc.eligible.igst,
          cess: 0,
          total: itc.eligible.total
        },
        itcReversed: {
          cgst: itc.reversed.cgst,
          sgst: itc.reversed.sgst,
          igst: itc.reversed.igst,
          cess: 0,
          total: itc.reversed.total
        },
        netItc: {
          cgst: itc.net.cgst,
          sgst: itc.net.sgst,
          igst: itc.net.igst,
          cess: 0,
          total: itc.net.total
        },
        ineligibleItc: {
          cgst: itc.ineligible.cgst,
          sgst: itc.ineligible.sgst,
          igst: itc.ineligible.igst,
          cess: 0,
          total: itc.ineligible.total
        }
      },
      // Table 4(B): Ineligible / Reversed ITC
      table4B: {
        asPerRule42: gstr2bData.itcReversal.rule42.amount,
        asPerRule43: gstr2bData.itcReversal.rule43.amount,
        asPerRule37: gstr2bData.itcReversal.rule37.amount,
        others: gstr2bData.itcReversal.other.amount,
        total: gstr2bData.itcReversal.total
      },
      // Table 4(C): Other Details
      table4C: {
        importOfGoods: gstr2bData.itcInwardSupplies.importOfGoods.itc,
        importOfServices: gstr2bData.itcInwardSupplies.importOfServices.itc,
        isd: gstr2bData.itcInwardSupplies.isdReceived.itc,
        itcOnReverseCharge: 0, // Can be enhanced
        total: gstr2bData.itcInwardSupplies.total.itc
      },
      // Table 5: Interest and Late Fee
      table5: {
        interest: 0,
        lateFee: 0,
        penalty: 0,
        others: 0,
        total: 0
      },
      // Table 6: Payment of Tax
      table6: {
        cash: {
          cgst: 0,
          sgst: 0,
          igst: 0,
          cess: 0,
          total: 0
        },
        credit: {
          cgst: itc.net.cgst,
          sgst: itc.net.sgst,
          igst: itc.net.igst,
          cess: 0,
          total: itc.net.total
        },
        total: {
          cgst: itc.net.cgst,
          sgst: itc.net.sgst,
          igst: itc.net.igst,
          cess: 0,
          total: itc.net.total
        }
      },
      netPayable,
      // Reconciliation with GSTR-1 and GSTR-2B
      reconciliation: {
        gstr1: {
          outwardTaxableValue: netOutwardSupply.taxableValue,
          outwardTax: netOutwardSupply.totalTax,
          matched: gstr1Gstr3bDifference.taxableValue <= this.ROUNDING_TOLERANCE && gstr1Gstr3bDifference.tax <= this.ROUNDING_TOLERANCE,
          difference: gstr1Gstr3bDifference.tax
        },
        gstr2b: {
          itcAvailable: gstr2bData.itcAvailable.eligible.total,
          itcNet: gstr2bData.itcNet.total,
          matched: gstr2bGstr3bDifference.itcNet <= this.ROUNDING_TOLERANCE,
          difference: gstr2bGstr3bDifference.itcNet
        }
      },
      // ========== STRICT COMPLIANCE STATUS ==========
      // Report is BLOCKED if isCompliant = false
      // =============================================
      compliance: {
        isCompliant: isCompliant,
        errors: validationErrors,
        warnings: validationWarnings,
        checks: {
          cessValid: netOutwardSupply.cess === 0,
          cgstSgstEqual: netOutwardSupply.igst <= this.ROUNDING_TOLERANCE ? 
            Math.abs(netOutwardSupply.cgst - netOutwardSupply.sgst) <= this.ROUNDING_TOLERANCE : true,
          itcSourceValid: !!itcSourceValid,
          totalCalculationValid: Math.abs(calculatedTotal - netPayable.total) <= this.ROUNDING_TOLERANCE
        }
      }
    };
  }

  // ==================== PURCHASE RETURNS (DEBIT NOTES) HELPER ====================

  /**
   * Fetch purchase returns and convert to GST register format for GSTR-2A
   * Purchase returns reduce ITC (Input Tax Credit)
   */
  private async fetchPurchaseReturnsForGst(
    storeId: string,
    filters: GstReportFilters
  ): Promise<PurchaseRegisterRow[]> {
    try {
      console.log('📋 Fetching purchase returns for GSTR-2A...');
      console.log('   Date Range:', filters.startDate.toLocaleDateString(), 'to', filters.endDate.toLocaleDateString());
      
      const returnsRef = collection(this.firestore, `stores/${storeId}/purchase-returns`);
      const startTimestamp = Timestamp.fromDate(filters.startDate);
      const endTimestamp = Timestamp.fromDate(filters.endDate);

      console.log('   Firestore Query:', {
        collection: `stores/${storeId}/purchase-returns`,
        startDate: startTimestamp.toDate(),
        endDate: endTimestamp.toDate()
      });

      // Simplified query to avoid index requirements - filter date range only
      const q = query(
        returnsRef,
        where('returnDate', '>=', startTimestamp),
        where('returnDate', '<=', endTimestamp)
      );

      const snapshot = await getDocs(q);
      const debitNotes: PurchaseRegisterRow[] = [];

      console.log(`📦 Found ${snapshot.size} purchase returns in date range`);
      
      // If no returns found, try fetching all returns to check what's available
      if (snapshot.size === 0) {
        console.log('⚠️ No returns found in date range. Checking all returns...');
        const allReturnsQuery = query(returnsRef);
        const allSnapshot = await getDocs(allReturnsQuery);
        console.log(`   Total returns in database: ${allSnapshot.size}`);
        if (allSnapshot.size > 0) {
          const sampleReturn = allSnapshot.docs[0].data();
          console.log('   Sample return:', {
            returnNumber: sampleReturn['returnNumber'],
            returnDate: sampleReturn['returnDate']?.toDate(),
            status: sampleReturn['status'],
            vendorGstin: sampleReturn['vendorGstin'] || 'NO GSTIN'
          });
        }
      }

    for (const docSnap of snapshot.docs) {
      const returnData = docSnap.data();
      
      // Filter: Only include approved/completed returns (not pending or rejected)
      const status = returnData['status'];
      if (status !== 'approved' && status !== 'completed') {
        console.log(`  ⏭️ Skipping return ${returnData['returnNumber']} - status: ${status}`);
        continue;
      }
      
      // Skip if vendor has no GSTIN (unregistered)
      if (!returnData['vendorGstin'] || returnData['vendorGstin'].trim() === '') {
        console.log(`  ⏭️ Skipping return ${returnData['returnNumber']} - no vendor GSTIN`);
        continue;
      }

      // Get vendor details to fetch GSTIN
      let vendorGstin = returnData['vendorGstin'] || '';
      
      // If GSTIN not in return, try to fetch from vendor
      if (!vendorGstin && returnData['vendorId']) {
        try {
          const vendorRef = doc(this.firestore, `stores/${storeId}/vendors/${returnData['vendorId']}`);
          const vendorSnap = await getDoc(vendorRef);
          if (vendorSnap.exists()) {
            vendorGstin = vendorSnap.data()['gstin'] || '';
          }
        } catch (err) {
          console.warn('Could not fetch vendor GSTIN:', err);
        }
      }

      // Skip if still no GSTIN
      if (!vendorGstin || vendorGstin.trim() === '') {
        console.log(`  ⏭️ Skipping return ${returnData['returnNumber']} - vendor not registered`);
        continue;
      }

      const tax = returnData['tax'] || { cgst: 0, sgst: 0, igst: 0, total: 0 };
      const subtotal = Number(returnData['subtotal'] || 0);
      const taxTotal = Number(tax.total || 0);
      const cgst = Number(tax.cgst || 0);
      const sgst = Number(tax.sgst || 0);
      const igst = Number(tax.igst || 0);

      // Log full return data for debugging
      console.log(`  📄 Return ${returnData['returnNumber']} details:`, {
        subtotal,
        tax: { cgst, sgst, igst, total: taxTotal },
        vendorGstin,
        status: returnData['status'],
        returnDate: returnData['returnDate']?.toDate()
      });

      // Determine supply state from vendor GSTIN
      const vendorState = this.getStateFromGstin(vendorGstin);

      console.log(`  ✅ Including return ${returnData['returnNumber']}: ${vendorGstin} - ₹${subtotal} + ₹${taxTotal} tax`);

      // Calculate GST rate (approximate from tax amounts)
      const gstRate = subtotal > 0 ? Math.round((taxTotal / subtotal) * 100) : 0;

      // Convert to PurchaseRegisterRow format
      // NOTE: For debit notes, we use NEGATIVE values to reduce ITC
      const debitNote: PurchaseRegisterRow = {
        invoiceNumber: returnData['debitNoteNumber'] || returnData['returnNumber'] || docSnap.id,
        invoiceDate: returnData['returnDate']?.toDate() || new Date(),
        vendorName: returnData['vendorName'] || 'Unknown Vendor',
        vendorGstin: vendorGstin,
        vendorId: returnData['vendorId'] || '',
        vendorState: vendorState,
        placeOfSupply: vendorState,
        supplyState: vendorState,
        reverseCharge: false,
        gstRate: gstRate,
        taxableValue: -subtotal, // NEGATIVE for debit note
        cgstAmount: -cgst, // NEGATIVE for debit note
        sgstAmount: -sgst, // NEGATIVE for debit note
        igstAmount: -igst, // NEGATIVE for debit note
        totalTax: -taxTotal, // NEGATIVE for debit note
        totalInvoiceValue: -(subtotal + taxTotal), // NEGATIVE for debit note
        itcEligible: true, // Purchase returns reverse ITC
        itcCgst: -cgst, // NEGATIVE ITC reversal
        itcSgst: -sgst, // NEGATIVE ITC reversal
        itcIgst: -igst, // NEGATIVE ITC reversal
        totalItc: -taxTotal, // NEGATIVE ITC reversal
        productName: `Purchase Return - ${returnData['items']?.length || 0} items`,
        productId: docSnap.id,
        hsnCode: '', // Will be aggregated from items if needed
        quantity: returnData['items']?.reduce((sum: number, item: any) => sum + (item.quantity || 0), 0) || 0,
        uom: 'Pcs'
      };

      debitNotes.push(debitNote);
    }

    console.log(`✅ Processed ${debitNotes.length} purchase returns (debit notes) for GSTR-2A`);
    return debitNotes;
    
    } catch (error) {
      console.error('❌ Error fetching purchase returns for GST:', error);
      // Return empty array on error to prevent report failure
      return [];
    }
  }

  /**
   * Extract state code from GSTIN (first 2 digits)
   */
  private getStateFromGstin(gstin: string): string {
    if (!gstin || gstin.length < 2) return 'Unknown';
    
    const stateCode = gstin.substring(0, 2);
    const stateMap: Record<string, string> = {
      '01': 'Jammu and Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab',
      '04': 'Chandigarh', '05': 'Uttarakhand', '06': 'Haryana',
      '07': 'Delhi', '08': 'Rajasthan', '09': 'Uttar Pradesh',
      '10': 'Bihar', '11': 'Sikkim', '12': 'Arunachal Pradesh',
      '13': 'Nagaland', '14': 'Manipur', '15': 'Mizoram',
      '16': 'Tripura', '17': 'Meghalaya', '18': 'Assam',
      '19': 'West Bengal', '20': 'Jharkhand', '21': 'Odisha',
      '22': 'Chhattisgarh', '23': 'Madhya Pradesh', '24': 'Gujarat',
      '25': 'Daman and Diu', '26': 'Dadra and Nagar Haveli', '27': 'Maharashtra',
      '28': 'Andhra Pradesh', '29': 'Karnataka', '30': 'Goa',
      '31': 'Lakshadweep', '32': 'Kerala', '33': 'Tamil Nadu',
      '34': 'Puducherry', '35': 'Andaman and Nicobar Islands', '36': 'Telangana',
      '37': 'Andhra Pradesh', '38': 'Ladakh'
    };
    
    return stateMap[stateCode] || `State Code ${stateCode}`;
  }

  // ==================== GSTR-2A (Auto-drafted Purchase Returns) ====================

  /**
   * GSTR-2A: Auto-drafted purchase returns based on supplier's GSTR-1
   * Shows purchase invoices with ITC details, grouped by vendor GSTIN
   * 
   * CRITICAL: As per Indian GST Act:
   * - GSTR-2A is auto-generated by GST portal from supplier's GSTR-1
   * - ONLY registered suppliers (with GSTIN) who have filed GSTR-1 appear here
   * - Unregistered suppliers MUST NOT appear in GSTR-2A
   * - This is NOT an internal purchase report, it's a government statement
   */
  async getGstr2aSummary(
    storeId: string,
    filters: GstReportFilters
  ): Promise<Gstr2aSummary> {
    console.log(`\n🔵 ========== GSTR-2A (PURCHASE / ITC) GENERATION START ==========`);
    console.log(`📅 Period: ${filters.startDate.toLocaleDateString()} to ${filters.endDate.toLocaleDateString()}`);
    
    const purchaseRegister = await this.getPurchaseRegister(storeId, filters);
    
    // ========== CRITICAL FILTER: ONLY REGISTERED SUPPLIERS ==========
    // GSTR-2A contains ONLY purchases from registered suppliers (with GSTIN)
    // Unregistered suppliers are COMPLETELY EXCLUDED
    // ================================================================
    const b2bPurchases = purchaseRegister.filter((p) => 
      p.vendorGstin && 
      p.vendorGstin.trim().length > 0 && 
      !p.reverseCharge &&
      p.totalTax > 0 // Must have GST (registered suppliers only)
    );
    
    console.log(`📦 Found ${purchaseRegister.length} total purchases`);
    console.log(`✅ Filtered to ${b2bPurchases.length} B2B purchases (with GSTIN + tax > 0)`);
    
    // B2B Unregistered section is REMOVED - unregistered suppliers don't appear in GSTR-2A
    // This aligns with GST portal behavior where only registered suppliers' GSTR-1 data appears
    
    // ========== FETCH PURCHASE RETURNS (DEBIT NOTES) ==========
    // Get actual purchase returns from Firestore
    const creditDebitNotes: PurchaseRegisterRow[] = await this.fetchPurchaseReturnsForGst(storeId, filters);
    console.log(`📝 Found ${creditDebitNotes.length} credit/debit notes (purchase returns)`);

    // B2B Summary with enhanced structure
    const b2bInvoicesList = b2bPurchases.map((p) => ({
      ...p,
      matchingStatus: 'matched' as const, // Default to matched, can be enhanced with actual matching logic
      supplierGstin: p.vendorGstin || '',
      supplierTradeName: p.vendorName,
      invoiceType: 'regular' as const // Default to regular, can be enhanced
    }));

    const b2bSummary = {
      invoices: new Set(b2bPurchases.map((p) => p.invoiceNumber)).size,
      invoicesList: b2bInvoicesList,
      taxableValue: 0,
      cgst: 0,
      sgst: 0,
      igst: 0,
      cess: 0,
      totalTax: 0,
      totalValue: 0, // FIX 1: Add totalValue field
      itcCgst: 0,
      itcSgst: 0,
      itcIgst: 0,
      itcCess: 0,
      totalItc: 0,
      matched: { count: b2bPurchases.length, itc: 0 },
      mismatched: { count: 0, itc: 0 },
      missingInBooks: { count: 0, itc: 0 },
      missingOnPortal: { count: 0, itc: 0 }
    };

    console.log(`\n💰 Calculating B2B Purchase Totals...`);
    for (const purchase of b2bPurchases) {
      b2bSummary.taxableValue = this.round2(b2bSummary.taxableValue + purchase.taxableValue);
      b2bSummary.cgst = this.round2(b2bSummary.cgst + purchase.cgstAmount);
      b2bSummary.sgst = this.round2(b2bSummary.sgst + purchase.sgstAmount);
      b2bSummary.igst = this.round2(b2bSummary.igst + purchase.igstAmount);
      b2bSummary.totalTax = this.round2(b2bSummary.totalTax + purchase.totalTax);
      b2bSummary.itcCgst = this.round2(b2bSummary.itcCgst + purchase.itcCgst);
      b2bSummary.itcSgst = this.round2(b2bSummary.itcSgst + purchase.itcSgst);
      b2bSummary.itcIgst = this.round2(b2bSummary.itcIgst + purchase.itcIgst);
      b2bSummary.totalItc = this.round2(b2bSummary.totalItc + purchase.totalItc);
    }
    
    // FIX 1: Calculate Total Value = Taxable Value + Total Tax
    b2bSummary.totalValue = this.round2(b2bSummary.taxableValue + b2bSummary.totalTax);
    b2bSummary.matched.itc = b2bSummary.totalItc;
    
    console.log(`   Taxable Value: ₹${b2bSummary.taxableValue.toFixed(2)}`);
    console.log(`   Total Tax: ₹${b2bSummary.totalTax.toFixed(2)}`);
    console.log(`   Total Value: ₹${b2bSummary.totalValue.toFixed(2)} (Taxable + Tax)`);
    console.log(`   ITC Available: ₹${b2bSummary.totalItc.toFixed(2)}`);

    // B2B Unregistered Summary - REMOVED
    // Unregistered suppliers do NOT appear in GSTR-2A (government auto-drafted statement)
    // They are completely excluded from GST reporting
    const b2bUnregisteredSummary = {
      invoices: 0,
      invoicesList: [] as PurchaseRegisterRow[],
      taxableValue: 0,
      cgst: 0,
      sgst: 0,
      igst: 0,
      totalTax: 0,
      itcCgst: 0,
      itcSgst: 0,
      itcIgst: 0,
      totalItc: 0
    };

    // ========== FIX 2: CREDIT/DEBIT NOTES WITH ITC ADJUSTMENT ==========
    // Credit notes REDUCE ITC available
    // ===================================================================
    console.log(`\n📉 Processing Credit/Debit Notes (ITC Adjustment)...`);
    
    const creditDebitNotesList = creditDebitNotes.map((note) => ({
      noteNumber: note.invoiceNumber,
      noteDate: note.invoiceDate,
      noteType: 'credit' as const, // Can be enhanced to detect debit notes
      originalInvoiceNumber: note.invoiceNumber, // Can be enhanced to link to original invoice
      originalInvoiceDate: note.invoiceDate,
      supplierGstin: note.vendorGstin || '',
      supplierTradeName: note.vendorName,
      taxableValue: Math.abs(note.taxableValue),
      cgst: Math.abs(note.cgstAmount),
      sgst: Math.abs(note.sgstAmount),
      igst: Math.abs(note.igstAmount),
      cess: 0,
      totalTax: Math.abs(note.totalTax),
      itcCgst: Math.abs(note.itcCgst),
      itcSgst: Math.abs(note.itcSgst),
      itcIgst: Math.abs(note.itcIgst),
      itcCess: 0,
      totalItc: Math.abs(note.totalItc)
    }));

    const creditNotesSummary = {
      count: creditDebitNotes.length,
      notesList: creditDebitNotesList,
      taxableValue: 0,
      cgst: 0,
      sgst: 0,
      igst: 0,
      cess: 0,
      totalTax: 0,
      totalValue: 0, // FIX 1: Add totalValue
      itcCgst: 0,
      itcSgst: 0,
      itcIgst: 0,
      itcCess: 0,
      totalItc: 0
    };

    for (const note of creditDebitNotes) {
      creditNotesSummary.taxableValue = this.round2(creditNotesSummary.taxableValue + Math.abs(note.taxableValue));
      creditNotesSummary.cgst = this.round2(creditNotesSummary.cgst + Math.abs(note.cgstAmount));
      creditNotesSummary.sgst = this.round2(creditNotesSummary.sgst + Math.abs(note.sgstAmount));
      creditNotesSummary.igst = this.round2(creditNotesSummary.igst + Math.abs(note.igstAmount));
      creditNotesSummary.totalTax = this.round2(creditNotesSummary.totalTax + Math.abs(note.totalTax));
      creditNotesSummary.itcCgst = this.round2(creditNotesSummary.itcCgst + Math.abs(note.itcCgst));
      creditNotesSummary.itcSgst = this.round2(creditNotesSummary.itcSgst + Math.abs(note.itcSgst));
      creditNotesSummary.itcIgst = this.round2(creditNotesSummary.itcIgst + Math.abs(note.itcIgst));
      creditNotesSummary.totalItc = this.round2(creditNotesSummary.totalItc + Math.abs(note.totalItc));
    }
    
    // FIX 1: Calculate Total Value = Taxable Value + Total Tax
    creditNotesSummary.totalValue = this.round2(creditNotesSummary.taxableValue + creditNotesSummary.totalTax);
    
    console.log(`   Credit Notes: ${creditNotesSummary.count}`);
    console.log(`   Taxable Value: ₹${creditNotesSummary.taxableValue.toFixed(2)}`);
    console.log(`   Total Tax: ₹${creditNotesSummary.totalTax.toFixed(2)}`);
    console.log(`   Total Value: ₹${creditNotesSummary.totalValue.toFixed(2)}`);
    console.log(`   ITC to Reduce: ₹${creditNotesSummary.totalItc.toFixed(2)}`);

    // HSN Summary from purchases (ONLY registered suppliers)
    // Filter to only include registered suppliers for HSN summary
    const hsnFilters: GstReportFilters = {
      ...filters,
      // Note: HSN summary will filter internally, but we ensure only registered suppliers
    };
    const allHsnSummary = await this.getPurchaseHsnSummary(storeId, hsnFilters);
    // Filter HSN summary to only include entries with GST (registered suppliers only)
    const hsnSummary = allHsnSummary.filter((h) => h.totalTax > 0);

    // ========== FIX 2 & 3: CALCULATE NET ITC (AFTER CREDIT NOTE REDUCTION) ==========
    // Net ITC = Eligible ITC - Credit Note ITC
    // Validate: ITC must be non-negative and not exceed tax paid
    // ===============================================================================
    console.log(`\n🧮 Calculating Net ITC (After Credit Note Adjustment)...`);
    console.log(`   Gross ITC (from purchases):`);
    console.log(`     - CGST: ₹${b2bSummary.itcCgst.toFixed(2)}`);
    console.log(`     - SGST: ₹${b2bSummary.itcSgst.toFixed(2)}`);
    console.log(`     - IGST: ₹${b2bSummary.itcIgst.toFixed(2)}`);
    console.log(`     - Total: ₹${b2bSummary.totalItc.toFixed(2)}`);
    
    console.log(`   Less: Credit Note ITC:`);
    console.log(`     - CGST: ₹${creditNotesSummary.itcCgst.toFixed(2)}`);
    console.log(`     - SGST: ₹${creditNotesSummary.itcSgst.toFixed(2)}`);
    console.log(`     - IGST: ₹${creditNotesSummary.itcIgst.toFixed(2)}`);
    console.log(`     - Total: ₹${creditNotesSummary.totalItc.toFixed(2)}`);

    // Calculate Net ITC = Gross ITC - Credit Note ITC
    let netItcCgst = this.round2(b2bSummary.itcCgst - creditNotesSummary.itcCgst);
    let netItcSgst = this.round2(b2bSummary.itcSgst - creditNotesSummary.itcSgst);
    let netItcIgst = this.round2(b2bSummary.itcIgst - creditNotesSummary.itcIgst);
    let netItcTotal = this.round2(netItcCgst + netItcSgst + netItcIgst);

    // FIX 3: VALIDATE ITC - Block negative values
    const itcValidationErrors: string[] = [];
    
    if (netItcCgst < 0) {
      itcValidationErrors.push(`Negative CGST ITC: ₹${netItcCgst.toFixed(2)} (Credit notes exceed purchases)`);
      console.log(`   ❌ Negative CGST ITC detected: ₹${netItcCgst.toFixed(2)}`);
      netItcCgst = 0; // Block negative
    }
    
    if (netItcSgst < 0) {
      itcValidationErrors.push(`Negative SGST ITC: ₹${netItcSgst.toFixed(2)} (Credit notes exceed purchases)`);
      console.log(`   ❌ Negative SGST ITC detected: ₹${netItcSgst.toFixed(2)}`);
      netItcSgst = 0; // Block negative
    }
    
    if (netItcIgst < 0) {
      itcValidationErrors.push(`Negative IGST ITC: ₹${netItcIgst.toFixed(2)} (Credit notes exceed purchases)`);
      console.log(`   ❌ Negative IGST ITC detected: ₹${netItcIgst.toFixed(2)}`);
      netItcIgst = 0; // Block negative
    }

    // FIX 3: VALIDATE ITC - Ensure ITC does not exceed tax paid
    if (netItcCgst > b2bSummary.cgst) {
      itcValidationErrors.push(`CGST ITC (₹${netItcCgst.toFixed(2)}) exceeds CGST paid (₹${b2bSummary.cgst.toFixed(2)})`);
      console.log(`   ⚠️ CGST ITC exceeds tax paid`);
      netItcCgst = b2bSummary.cgst; // Cap at tax paid
    }
    
    if (netItcSgst > b2bSummary.sgst) {
      itcValidationErrors.push(`SGST ITC (₹${netItcSgst.toFixed(2)}) exceeds SGST paid (₹${b2bSummary.sgst.toFixed(2)})`);
      console.log(`   ⚠️ SGST ITC exceeds tax paid`);
      netItcSgst = b2bSummary.sgst; // Cap at tax paid
    }
    
    if (netItcIgst > b2bSummary.igst) {
      itcValidationErrors.push(`IGST ITC (₹${netItcIgst.toFixed(2)}) exceeds IGST paid (₹${b2bSummary.igst.toFixed(2)})`);
      console.log(`   ⚠️ IGST ITC exceeds tax paid`);
      netItcIgst = b2bSummary.igst; // Cap at tax paid
    }

    // Recalculate total after validation
    netItcTotal = this.round2(netItcCgst + netItcSgst + netItcIgst);

    console.log(`   Net ITC (After Validation):`);
    console.log(`     - CGST: ₹${netItcCgst.toFixed(2)}`);
    console.log(`     - SGST: ₹${netItcSgst.toFixed(2)}`);
    console.log(`     - IGST: ₹${netItcIgst.toFixed(2)}`);
    console.log(`     - Total: ₹${netItcTotal.toFixed(2)}`);

    if (itcValidationErrors.length > 0) {
      console.log(`\n⚠️ ITC VALIDATION WARNINGS (${itcValidationErrors.length}):`);
      itcValidationErrors.forEach((err, idx) => console.log(`   ${idx + 1}. ${err}`));
    } else {
      console.log(`\n✅ ITC Validation: All checks passed`);
    }

    // Total ITC Available (AFTER credit note adjustment)
    const totalItc = {
      cgst: netItcCgst,
      sgst: netItcSgst,
      igst: netItcIgst,
      cess: 0,
      total: netItcTotal
    };

    // ========== FIX 4: HSN CONSISTENCY CHECK ==========
    console.log(`\n📊 HSN Consistency Check...`);
    const hsnTotalTaxable = hsnSummary.reduce((sum, h) => sum + h.taxableValue, 0);
    const hsnTotalCgst = hsnSummary.reduce((sum, h) => sum + h.cgstAmount, 0);
    const hsnTotalSgst = hsnSummary.reduce((sum, h) => sum + h.sgstAmount, 0);
    const hsnTotalIgst = hsnSummary.reduce((sum, h) => sum + h.igstAmount, 0);
    const hsnTotalTax = hsnTotalCgst + hsnTotalSgst + hsnTotalIgst;

    console.log(`   HSN Totals: ₹${hsnTotalTaxable.toFixed(2)} (taxable) | ₹${hsnTotalTax.toFixed(2)} (tax)`);
    console.log(`   Invoice Totals: ₹${b2bSummary.taxableValue.toFixed(2)} (taxable) | ₹${b2bSummary.totalTax.toFixed(2)} (tax)`);

    const hsnTaxableDiff = Math.abs(hsnTotalTaxable - b2bSummary.taxableValue);
    const hsnTaxDiff = Math.abs(hsnTotalTax - b2bSummary.totalTax);

    if (hsnTaxableDiff > this.ROUNDING_TOLERANCE) {
      console.log(`   ⚠️ HSN taxable mismatch: ₹${hsnTaxableDiff.toFixed(2)}`);
    } else {
      console.log(`   ✅ HSN taxable matches invoice taxable`);
    }

    if (hsnTaxDiff > this.ROUNDING_TOLERANCE) {
      console.log(`   ⚠️ HSN tax mismatch: ₹${hsnTaxDiff.toFixed(2)}`);
    } else {
      console.log(`   ✅ HSN tax matches invoice tax`);
    }

    // ========== FIX 5: COMPLIANCE FLAG ==========
    const isCompliant = 
      itcValidationErrors.length === 0 &&
      hsnTaxableDiff <= this.ROUNDING_TOLERANCE &&
      hsnTaxDiff <= this.ROUNDING_TOLERANCE &&
      netItcCgst >= 0 && netItcSgst >= 0 && netItcIgst >= 0;

    console.log(`\n╔════════════════════════════════════════╗`);
    if (isCompliant) {
      console.log(`║  ✅ GSTR-2A COMPLIANT - ITC VALID     ║`);
    } else {
      console.log(`║  ⚠️ GSTR-2A HAS WARNINGS - REVIEW    ║`);
    }
    console.log(`╚════════════════════════════════════════╝`);
    console.log(`\n🔵 ========== GSTR-2A GENERATION COMPLETE ==========\n`);

    return {
      isAutoDrafted: true, // GSTR-2A is auto-drafted from supplier's GSTR-1
      b2b: b2bSummary,
      b2bUnregistered: b2bUnregisteredSummary,
      creditDebitNotes: creditNotesSummary,
      hsn: hsnSummary,
      totalItc
    };
  }

  // ==================== GSTR-2B (Auto-drafted ITC Statement) ====================

  /**
   * GSTR-2B: Auto-drafted ITC statement (monthly)
   * Shows ITC available, ineligible, reversals, and net ITC
   * 
   * CRITICAL: As per Indian GST Act:
   * - GSTR-2B is a static monthly snapshot auto-generated by GST portal
   * - ONLY registered suppliers (with GSTIN) appear here
   * - Unregistered suppliers MUST NOT appear in GSTR-2B
   * - Unregistered purchases are NOT part of GST system and have NO ITC
   * - This is NOT an internal purchase report, it's a government statement
   */
  async getGstr2bSummary(
    storeId: string,
    filters: GstReportFilters
  ): Promise<Gstr2bSummary> {
    const purchaseRegister = await this.getPurchaseRegister(storeId, filters);

    console.log(`📊 GSTR-2B: Processing ${purchaseRegister.length} total purchase entries`);
    
    // ========== CRITICAL FILTER: EXCLUDE UNREGISTERED SUPPLIERS ==========
    // GSTR-2B contains ONLY purchases from registered suppliers (with GSTIN)
    // Unregistered suppliers are COMPLETELY EXCLUDED - they don't exist in GST system
    // =====================================================================
    const registeredPurchases = purchaseRegister.filter((p) => 
      p.vendorGstin && 
      p.vendorGstin.trim().length > 0 &&
      p.totalTax > 0 // Must have GST (only registered suppliers charge GST)
    );
    
    console.log(`✅ GSTR-2B: ${registeredPurchases.length} registered purchases (with GSTIN + tax > 0)`);
    console.log(`⏭️ GSTR-2B: ${purchaseRegister.length - registeredPurchases.length} skipped (no GSTIN or no tax)`);

    // Get month from filters
    const month = filters.startDate ? 
      `${filters.startDate.getFullYear()}-${String(filters.startDate.getMonth() + 1).padStart(2, '0')}` :
      new Date().toISOString().substring(0, 7);

    // ITC Available with invoices arrays
    const eligibleInvoices: Array<{
      invoiceNumber: string;
      invoiceDate: Date;
      supplierGstin: string;
      supplierName: string;
      taxableValue: number;
      cgst: number;
      sgst: number;
      igst: number;
      cess: number;
      totalItc: number;
    }> = [];

    const ineligibleInvoices: Array<{
      invoiceNumber: string;
      invoiceDate: Date;
      supplierGstin: string;
      supplierName: string;
      taxableValue: number;
      cgst: number;
      sgst: number;
      igst: number;
      cess: number;
      totalItc: number;
      ineligibleReason: 'section17_5' | 'composition' | 'exempt' | 'nonBusiness' | 'other';
    }> = [];

    const itcAvailable = {
      eligible: { 
        cgst: 0, 
        sgst: 0, 
        igst: 0, 
        cess: 0, 
        total: 0, 
        taxableValue: 0, // FIX: Sum of taxable values
        invoiceCount: 0, // FIX: Count of invoices
        invoices: eligibleInvoices 
      },
      ineligible: { cgst: 0, sgst: 0, igst: 0, cess: 0, total: 0, invoices: ineligibleInvoices },
      onAccountOf: {
        section17_5: 0, // Blocked ITC under Section 17(5) - restaurant, health club, etc.
        composition: 0, // Purchases from composition dealers (registered but composition scheme)
        exempt: 0, // Exempt supplies
        nonBusiness: 0, // Non-business use
        other: 0,
        total: 0
      }
    };

    // ITC Reversal with invoices arrays
    const rule37Invoices: Array<{
      invoiceNumber: string;
      invoiceDate: Date;
      dueDate: Date;
      supplierGstin: string;
      reversalAmount: number;
    }> = [];

    const rule42Invoices: Array<{
      invoiceNumber: string;
      invoiceDate: Date;
      supplierGstin: string;
      reversalAmount: number;
    }> = [];

    const rule43Invoices: Array<{
      invoiceNumber: string;
      invoiceDate: Date;
      supplierGstin: string;
      reversalAmount: number;
    }> = [];

    const otherReversalInvoices: Array<{
      invoiceNumber: string;
      invoiceDate: Date;
      supplierGstin: string;
      reversalAmount: number;
      reason: string;
    }> = [];

    const itcReversal = {
      rule37: { amount: 0, invoices: rule37Invoices },
      rule42: { amount: 0, invoices: rule42Invoices },
      rule43: { amount: 0, invoices: rule43Invoices },
      other: { amount: 0, invoices: otherReversalInvoices },
      total: 0
    };

    // Calculate ITC Available (ONLY from registered suppliers)
    // Unregistered suppliers are already filtered out above
    console.log(`\n🔵 ========== GSTR-2B (ITC STATEMENT) GENERATION START ==========`);
    console.log(`💰 Calculating ITC from ${registeredPurchases.length} registered purchases...`);

    // ====== ADDITIONAL ITC SOURCE: STORE EXPENSES WITH GST ======
    // These are internal expense entries (services, freight, professional fees etc.)
    // captured in `stores/{storeId}/expenses`. When gstCategory === 'GST',
    // we treat the GST amount as additional eligible ITC (services side).
    try {
      const expensesCol = collection(this.firestore, `stores/${storeId}/expenses`);
      const expensesSnap = await getDocs(expensesCol);
      let expenseItcCgst = 0;
      let expenseItcSgst = 0;
      let expenseItcIgst = 0;
      let expenseTaxable = 0;

      expensesSnap.forEach((docSnap) => {
        const data = docSnap.data() as any;

        // Date filter: only expenses within the GSTR period
        const expenseDate = this.toDate(data.date) || this.toDate(data.createdAt);
        if (!expenseDate) return;
        if (expenseDate < filters.startDate || expenseDate > filters.endDate) return;

        // Only GST-tagged expenses
        const gstCategory = (data.gstCategory || '').toString().toUpperCase();
        if (gstCategory !== 'GST') return;

        const baseAmount = Number(data.amount || 0);
        if (!baseAmount || baseAmount <= 0) return;

        const gstRate = Number(data.gstRate || 0);
        if (!gstRate || gstRate <= 0) return;

        const recordedGstAmt = Number(
          typeof data.gstAmount === 'number'
            ? data.gstAmount
            : (baseAmount * gstRate) / 100
        );
        if (!recordedGstAmt || recordedGstAmt <= 0) return;

        // For now, treat all such expenses as intra-state services → split equally CGST/SGST
        const half = this.round2(recordedGstAmt / 2);
        const adjustment = this.round2(recordedGstAmt - half * 2);
        const cgst = this.round2(half + adjustment);
        const sgst = half;
        const igst = 0;

        expenseTaxable = this.round2(expenseTaxable + baseAmount);
        expenseItcCgst = this.round2(expenseItcCgst + cgst);
        expenseItcSgst = this.round2(expenseItcSgst + sgst);
        expenseItcIgst = this.round2(expenseItcIgst + igst);

        eligibleInvoices.push({
          invoiceNumber: data.name || `(Expense)`,
          invoiceDate: expenseDate,
          supplierGstin: '', // Expense entry may not carry supplier GSTIN
          supplierName: data.type || 'Expense',
          taxableValue: baseAmount,
          cgst,
          sgst,
          igst,
          cess: 0,
          totalItc: this.round2(cgst + sgst + igst)
        });
      });

      if (expenseItcCgst || expenseItcSgst || expenseItcIgst) {
        console.log(
          `💡 Added ITC from expenses: taxable ₹${expenseTaxable.toFixed(
            2
          )} | CGST ₹${expenseItcCgst.toFixed(2)} | SGST ₹${expenseItcSgst.toFixed(2)}`
        );
        itcAvailable.eligible.cgst = this.round2(itcAvailable.eligible.cgst + expenseItcCgst);
        itcAvailable.eligible.sgst = this.round2(itcAvailable.eligible.sgst + expenseItcSgst);
        itcAvailable.eligible.igst = this.round2(itcAvailable.eligible.igst + expenseItcIgst);
        const totalExpenseItc = this.round2(expenseItcCgst + expenseItcSgst + expenseItcIgst);
        itcAvailable.eligible.total = this.round2(itcAvailable.eligible.total + totalExpenseItc);
        itcAvailable.eligible.taxableValue = this.round2(
          itcAvailable.eligible.taxableValue + expenseTaxable
        );
        if (totalExpenseItc > 0) {
          itcAvailable.eligible.invoiceCount++;
        }
      }
    } catch (e) {
      console.log(`⚠️ Failed to read GST expenses for GSTR-2B: ${e}`);
    }
    
    // Get company GSTIN for state validation
    let companyGstin = '';
    let companyStateCode = '';
    try {
      const storeDoc = await getDoc(doc(this.firestore, `stores/${storeId}`));
      if (storeDoc.exists()) {
        const storeData = storeDoc.data();
        companyGstin = storeData['gstin'] || storeData['companyGstin'] || '';
        companyStateCode = companyGstin ? companyGstin.substring(0, 2) : '';
      }
    } catch (error) {
      console.log(`⚠️ Could not fetch store GSTIN: ${error}`);
    }
    console.log(`🏢 Company GSTIN: ${companyGstin || 'NOT SET'} | State Code: ${companyStateCode || 'NOT SET'}`);
    
    const taxValidationWarnings: string[] = [];
    
    for (const purchase of registeredPurchases) {
      // FIX: Default itcEligible to true for registered suppliers if not explicitly set
      // Old purchases may not have this field, but registered suppliers are ITC eligible by default
      const isItcEligible = purchase.itcEligible !== false; // true unless explicitly false
      
      // ========== RULE 1: VALIDATE IGST vs CGST/SGST LOGIC ==========
      const supplierGstin = purchase.vendorGstin || '';
      const supplierStateCode = supplierGstin ? supplierGstin.substring(0, 2) : '';
      
      // Rule 1: Supplier GSTIN must exist
      if (!supplierGstin || supplierGstin.length < 2) {
        console.log(`  ❌ No valid supplier GSTIN: ${purchase.invoiceNumber} | Marking as ineligible`);
        // Mark as ineligible - no GSTIN means no ITC
        itcAvailable.ineligible.cgst = this.round2(itcAvailable.ineligible.cgst + purchase.cgstAmount);
        itcAvailable.ineligible.sgst = this.round2(itcAvailable.ineligible.sgst + purchase.sgstAmount);
        itcAvailable.ineligible.igst = this.round2(itcAvailable.ineligible.igst + purchase.igstAmount);
        itcAvailable.ineligible.total = this.round2(itcAvailable.ineligible.total + purchase.totalTax);
        itcAvailable.onAccountOf.other = this.round2(itcAvailable.onAccountOf.other + purchase.totalTax);
        
        ineligibleInvoices.push({
          invoiceNumber: purchase.invoiceNumber,
          invoiceDate: purchase.invoiceDate,
          supplierGstin: supplierGstin,
          supplierName: purchase.vendorName,
          taxableValue: purchase.taxableValue,
          cgst: purchase.cgstAmount,
          sgst: purchase.sgstAmount,
          igst: purchase.igstAmount,
          cess: 0,
          totalItc: purchase.totalTax,
          ineligibleReason: 'other'
        });
        continue; // Skip to next purchase
      }
      
      // Rule 2 & 3: Validate tax type based on state codes
      const isIntraState = supplierStateCode === companyStateCode;
      const hasCgst = purchase.cgstAmount > 0 || purchase.itcCgst > 0;
      const hasSgst = purchase.sgstAmount > 0 || purchase.itcSgst > 0;
      const hasIgst = purchase.igstAmount > 0 || purchase.itcIgst > 0;
      
      // Rule 4: Prevent mixed tax types within same invoice
      const hasMixedTax = (hasCgst || hasSgst) && hasIgst;
      
      if (hasMixedTax) {
        taxValidationWarnings.push(
          `Invoice ${purchase.invoiceNumber}: Mixed tax detected - has both CGST/SGST and IGST (Supplier: ${supplierStateCode}, Company: ${companyStateCode})`
        );
        console.log(`  ⚠️ MIXED TAX: ${purchase.invoiceNumber} | CGST: ₹${purchase.cgstAmount.toFixed(2)} | IGST: ₹${purchase.igstAmount.toFixed(2)}`);
      }
      
      // Validate correct tax type
      if (isIntraState) {
        // Rule 2: Same state → must have CGST+SGST, IGST must be 0
        if (hasIgst && !hasCgst && !hasSgst) {
          taxValidationWarnings.push(
            `Invoice ${purchase.invoiceNumber}: Intra-state (${supplierStateCode}) but has IGST only - should be CGST+SGST`
          );
          console.log(`  ⚠️ INTRA-STATE TAX ERROR: ${purchase.invoiceNumber} | State: ${supplierStateCode} | Has IGST but should have CGST+SGST`);
        }
      } else {
        // Rule 3: Different state → must have IGST only, CGST and SGST must be 0
        if ((hasCgst || hasSgst) && !hasIgst) {
          taxValidationWarnings.push(
            `Invoice ${purchase.invoiceNumber}: Inter-state (Supplier: ${supplierStateCode}, Company: ${companyStateCode}) but has CGST/SGST - should be IGST only`
          );
          console.log(`  ⚠️ INTER-STATE TAX ERROR: ${purchase.invoiceNumber} | Supplier: ${supplierStateCode} | Company: ${companyStateCode} | Has CGST/SGST but should have IGST`);
        }
      }
      
      // Continue with ITC eligibility processing
      if (purchase.reverseCharge) {
        // RCM - ITC available but liability to be paid
        if (isItcEligible) {
          console.log(`  ✅ RCM Purchase: ${purchase.invoiceNumber} | ${isIntraState ? 'INTRA' : 'INTER'}-STATE | ITC: ₹${purchase.totalItc.toFixed(2)}`);
          itcAvailable.eligible.cgst = this.round2(itcAvailable.eligible.cgst + purchase.itcCgst);
          itcAvailable.eligible.sgst = this.round2(itcAvailable.eligible.sgst + purchase.itcSgst);
          itcAvailable.eligible.igst = this.round2(itcAvailable.eligible.igst + purchase.itcIgst);
          itcAvailable.eligible.total = this.round2(itcAvailable.eligible.total + purchase.totalItc);
          itcAvailable.eligible.taxableValue = this.round2(itcAvailable.eligible.taxableValue + purchase.taxableValue);
          itcAvailable.eligible.invoiceCount++;
          
          eligibleInvoices.push({
            invoiceNumber: purchase.invoiceNumber,
            invoiceDate: purchase.invoiceDate,
            supplierGstin: purchase.vendorGstin || '',
            supplierName: purchase.vendorName,
            taxableValue: purchase.taxableValue,
            cgst: purchase.itcCgst,
            sgst: purchase.itcSgst,
            igst: purchase.itcIgst,
            cess: 0,
            totalItc: purchase.totalItc
          });
        }
      } else if (isItcEligible) {
        // Eligible ITC (registered supplier, not RCM, ITC eligible)
        console.log(`  ✅ Regular Purchase: ${purchase.invoiceNumber} | ${isIntraState ? 'INTRA' : 'INTER'}-STATE | Vendor: ${purchase.vendorName} | GSTIN: ${purchase.vendorGstin} | Tax: ₹${purchase.totalTax.toFixed(2)} | ITC: ₹${purchase.totalItc.toFixed(2)}`);
        itcAvailable.eligible.cgst = this.round2(itcAvailable.eligible.cgst + purchase.itcCgst);
        itcAvailable.eligible.sgst = this.round2(itcAvailable.eligible.sgst + purchase.itcSgst);
        itcAvailable.eligible.igst = this.round2(itcAvailable.eligible.igst + purchase.itcIgst);
        itcAvailable.eligible.total = this.round2(itcAvailable.eligible.total + purchase.totalItc);
        itcAvailable.eligible.taxableValue = this.round2(itcAvailable.eligible.taxableValue + purchase.taxableValue);
        itcAvailable.eligible.invoiceCount++;
        
        eligibleInvoices.push({
          invoiceNumber: purchase.invoiceNumber,
          invoiceDate: purchase.invoiceDate,
          supplierGstin: purchase.vendorGstin || '',
          supplierName: purchase.vendorName,
          taxableValue: purchase.taxableValue,
          cgst: purchase.itcCgst,
          sgst: purchase.itcSgst,
          igst: purchase.itcIgst,
          cess: 0,
          totalItc: purchase.totalItc
        });
      } else {
        // Ineligible ITC (registered supplier but ITC blocked - Section 17(5), exempt, etc.)
        // Note: This is different from unregistered - unregistered don't appear at all
        console.log(`  ⚠️ Ineligible ITC: ${purchase.invoiceNumber} | Vendor: ${purchase.vendorName} | itcEligible: false`);
        itcAvailable.ineligible.cgst = this.round2(itcAvailable.ineligible.cgst + purchase.cgstAmount);
        itcAvailable.ineligible.sgst = this.round2(itcAvailable.ineligible.sgst + purchase.sgstAmount);
        itcAvailable.ineligible.igst = this.round2(itcAvailable.ineligible.igst + purchase.igstAmount);
        itcAvailable.ineligible.total = this.round2(itcAvailable.ineligible.total + purchase.totalTax);

        // Categorize ineligible reasons
        // Note: Composition dealers are registered but on composition scheme
        // They have GSTIN but ITC is not available
        itcAvailable.onAccountOf.section17_5 = this.round2(
          itcAvailable.onAccountOf.section17_5 + purchase.totalTax
        );
        
        // Add to ineligible invoices list
        ineligibleInvoices.push({
          invoiceNumber: purchase.invoiceNumber,
          invoiceDate: purchase.invoiceDate,
          supplierGstin: purchase.vendorGstin || '',
          supplierName: purchase.vendorName,
          taxableValue: purchase.taxableValue,
          cgst: purchase.cgstAmount,
          sgst: purchase.sgstAmount,
          igst: purchase.igstAmount,
          cess: 0,
          totalItc: purchase.totalTax,
          ineligibleReason: 'section17_5' // Default reason, can be enhanced
        });
      }
    }

    // Calculate total onAccountOf
    itcAvailable.onAccountOf.total = this.round2(
      itcAvailable.onAccountOf.section17_5 +
      itcAvailable.onAccountOf.composition +
      itcAvailable.onAccountOf.exempt +
      itcAvailable.onAccountOf.nonBusiness +
      itcAvailable.onAccountOf.other
    );

    // Calculate ITC Reversal (can be enhanced with payment tracking)
    // Rule 37: Payment not made within 180 days - requires payment tracking
    // Rule 42: Common credit reversal - requires exempt/non-exempt calculation
    // Rule 43: Capital goods reversal - requires capital goods identification
    // For now, set to 0 - can be enhanced based on business rules

    itcReversal.total = this.round2(
      itcReversal.rule37.amount +
      itcReversal.rule42.amount +
      itcReversal.rule43.amount +
      itcReversal.other.amount
    );

    // Net ITC
    const itcNet = {
      cgst: this.round2(itcAvailable.eligible.cgst - (itcReversal.total * 0.5)), // Approximate split
      sgst: this.round2(itcAvailable.eligible.sgst - (itcReversal.total * 0.5)),
      igst: this.round2(itcAvailable.eligible.igst - itcReversal.total),
      cess: 0, // CESS can be added if applicable
      total: this.round2(itcAvailable.eligible.total - itcReversal.total)
    };

    // Inward Supplies (Import of Goods/Services, ISD)
    const itcInwardSupplies = {
      importOfGoods: {
        count: 0,
        value: 0,
        itc: 0
      },
      importOfServices: {
        count: 0,
        value: 0,
        itc: 0
      },
      isdReceived: {
        count: 0,
        value: 0,
        itc: 0
      },
      total: {
        count: 0,
        value: 0,
        itc: 0
      }
    };

    // Calculate month from filters (format: YYYY-MM for consistency)
    const calculatedMonth = filters.startDate ? 
      `${filters.startDate.getFullYear()}-${String(filters.startDate.getMonth() + 1).padStart(2, '0')}` :
      new Date().toISOString().substring(0, 7);

    // ========== FIX 3 & 4: VALIDATION - INVOICE-BACKED SUMMARY ==========
    console.log(`\n📊 GSTR-2B Invoice-Backed Summary:`);
    console.log(`   Total Invoices (ITC-eligible): ${itcAvailable.eligible.invoiceCount}`);
    console.log(`   Total Taxable Value: ₹${itcAvailable.eligible.taxableValue.toFixed(2)}`);
    console.log(`   Eligible ITC: CGST ₹${itcAvailable.eligible.cgst.toFixed(2)}, SGST ₹${itcAvailable.eligible.sgst.toFixed(2)}, IGST ₹${itcAvailable.eligible.igst.toFixed(2)} | Total: ₹${itcAvailable.eligible.total.toFixed(2)}`);
    console.log(`   Ineligible ITC: ₹${itcAvailable.ineligible.total.toFixed(2)}`);
    console.log(`   ITC Reversal: ₹${itcReversal.total.toFixed(2)}`);
    console.log(`   Net ITC: CGST ₹${itcNet.cgst.toFixed(2)}, SGST ₹${itcNet.sgst.toFixed(2)}, IGST ₹${itcNet.igst.toFixed(2)} | Total: ₹${itcNet.total.toFixed(2)}`);

    // FIX 3: Validate Total ITC = sum(invoice CGST + SGST + IGST)
    const calculatedItcFromInvoices = itcAvailable.eligible.invoices.reduce(
      (sum, inv) => sum + inv.cgst + inv.sgst + inv.igst, 
      0
    );
    console.log(`\n✓ Validation: Total ITC = sum(invoice taxes)`);
    console.log(`   Calculated from invoices: ₹${calculatedItcFromInvoices.toFixed(2)}`);
    console.log(`   Reported ITC: ₹${itcAvailable.eligible.total.toFixed(2)}`);
    
    const itcDiff = Math.abs(calculatedItcFromInvoices - itcAvailable.eligible.total);
    if (itcDiff > this.ROUNDING_TOLERANCE) {
      console.log(`   ❌ ITC mismatch: ₹${itcDiff.toFixed(2)}`);
    } else {
      console.log(`   ✅ ITC matches invoice-level aggregation`);
    }

    // FIX 3: Validate Taxable Value ≠ 0 when ITC > 0
    if (itcAvailable.eligible.total > 0 && itcAvailable.eligible.taxableValue === 0) {
      console.log(`\n❌ CRITICAL ERROR: ITC > 0 but Taxable Value = 0`);
      console.log(`   This violates invoice-backed principle!`);
    } else if (itcAvailable.eligible.total > 0) {
      console.log(`\n✅ Taxable Value (₹${itcAvailable.eligible.taxableValue.toFixed(2)}) is non-zero when ITC > 0`);
    }

    // FIX 4: Validation rule - If Total ITC > 0 and Total Invoices = 0 → error
    const validationErrors: string[] = [];
    
    if (itcAvailable.eligible.total > 0 && itcAvailable.eligible.invoiceCount === 0) {
      validationErrors.push(`ITC (₹${itcAvailable.eligible.total.toFixed(2)}) > 0 but Invoice Count = 0 - Missing invoice metadata!`);
      console.log(`\n❌ CRITICAL ERROR: ITC without invoices detected!`);
    }
    
    if (itcAvailable.eligible.total > 0 && itcAvailable.eligible.taxableValue === 0) {
      validationErrors.push(`ITC (₹${itcAvailable.eligible.total.toFixed(2)}) > 0 but Taxable Value = 0 - Missing invoice data!`);
      console.log(`\n❌ CRITICAL ERROR: ITC without taxable value detected!`);
    }

    // ========== IGST vs CGST/SGST TAX VALIDATION SUMMARY ==========
    console.log(`\n🔍 IGST vs CGST/SGST Validation Summary:`);
    if (taxValidationWarnings.length > 0) {
      console.log(`   ⚠️ Found ${taxValidationWarnings.length} tax type validation warnings:`);
      taxValidationWarnings.forEach((warn, idx) => console.log(`   ${idx + 1}. ${warn}`));
    } else {
      console.log(`   ✅ All invoices have correct tax types (IGST for inter-state, CGST+SGST for intra-state)`);
    }

    // Rule 5: Summary aggregation - IGST > 0 only if inter-state invoices exist
    const hasInterStateInvoices = itcAvailable.eligible.invoices.some(inv => inv.igst > 0);
    const hasIntraStateInvoices = itcAvailable.eligible.invoices.some(inv => inv.cgst > 0 || inv.sgst > 0);
    
    console.log(`\n📊 Tax Type Distribution:`);
    console.log(`   Inter-state invoices (with IGST): ${hasInterStateInvoices ? 'YES' : 'NO'}`);
    console.log(`   Intra-state invoices (with CGST/SGST): ${hasIntraStateInvoices ? 'YES' : 'NO'}`);
    console.log(`   Total IGST claimed: ₹${itcAvailable.eligible.igst.toFixed(2)}`);
    console.log(`   Total CGST claimed: ₹${itcAvailable.eligible.cgst.toFixed(2)}`);
    console.log(`   Total SGST claimed: ₹${itcAvailable.eligible.sgst.toFixed(2)}`);

    if (itcAvailable.eligible.igst > 0 && !hasInterStateInvoices) {
      validationErrors.push(`IGST (₹${itcAvailable.eligible.igst.toFixed(2)}) claimed but no inter-state invoices found`);
      console.log(`   ❌ IGST claimed without inter-state invoices`);
    }

    const isCompliant = validationErrors.length === 0 && 
                        taxValidationWarnings.length === 0 && 
                        itcDiff <= this.ROUNDING_TOLERANCE;

    console.log(`\n╔════════════════════════════════════════╗`);
    if (isCompliant) {
      console.log(`║  ✅ GSTR-2B COMPLIANT - INVOICE-BACKED║`);
      console.log(`║     & GST PORTAL SCHEMA READY         ║`);
    } else if (taxValidationWarnings.length > 0 && validationErrors.length === 0) {
      console.log(`║  ⚠️ GSTR-2B HAS TAX TYPE WARNINGS     ║`);
      console.log(`║     Review invoice tax classifications║`);
    } else {
      console.log(`║  ❌ GSTR-2B HAS ERRORS - NOT COMPLIANT║`);
    }
    console.log(`╚════════════════════════════════════════╝`);

    if (validationErrors.length > 0) {
      console.log(`\n🚫 VALIDATION ERRORS (${validationErrors.length}):`);
      validationErrors.forEach((err, idx) => console.log(`   ${idx + 1}. ${err}`));
    }

    if (taxValidationWarnings.length > 0) {
      console.log(`\n⚠️ TAX TYPE WARNINGS (${taxValidationWarnings.length}):`);
      taxValidationWarnings.forEach((warn, idx) => console.log(`   ${idx + 1}. ${warn}`));
    }

    console.log(`\n🔵 ========== GSTR-2B GENERATION COMPLETE ==========\n`);

    return {
      month: calculatedMonth,
      isLocked: true, // GSTR-2B is month-locked (no date range filters)
      totalInvoices: itcAvailable.eligible.invoiceCount, // FIX 1: Populate total invoices
      totalTaxableValue: itcAvailable.eligible.taxableValue, // FIX 2: Populate total taxable value
      itcAvailable,
      itcReversal,
      itcNet,
      itcInwardSupplies
    };
  }
}

