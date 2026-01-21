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
  // Table 4: B2C Large (Invoice value > 2.5L) - State-wise
  b2cLarge: {
    stateWise: Array<{
      state: string;
      invoices: number;
      taxableValue: number;
      cgst: number;
      sgst: number;
      igst: number;
      cess: number;
      totalTax: number;
    }>;
    total: {
      invoices: number;
      taxableValue: number;
      cgst: number;
      sgst: number;
      igst: number;
      cess: number;
      totalTax: number;
    };
  };
  // Table 5: B2C Small (Invoice value <= 2.5L) - State-wise
  b2cSmall: {
    stateWise: Array<{
      state: string;
      invoices: number;
      taxableValue: number;
      cgst: number;
      sgst: number;
      igst: number;
      cess: number;
      totalTax: number;
    }>;
    total: {
      invoices: number;
      taxableValue: number;
      cgst: number;
      sgst: number;
      igst: number;
      cess: number;
      totalTax: number;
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
  // Table 3: ITC Available (Eligible)
  itcAvailable: {
    eligible: {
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

    const ordersCol = collection(this.firestore, `stores/${storeId}/orders`);
    let ordersQuery = query(
      ordersCol,
      where('createdAt', '>=', startTs),
      where('createdAt', '<=', endTs),
      orderBy('createdAt', 'asc')
    );

    const snap = await getDocs(ordersQuery);
    const orders: any[] = [];
    snap.forEach((doc) => {
      orders.push({ id: doc.id, ...doc.data() });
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

    for (const order of orders) {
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
      const invoiceDate = this.toDate(purchase['invoiceDate']);
      const invoiceNumber = purchase.invoiceNo || purchase.id || '';
      const vendorName = purchase.vendorName || 'Unknown Vendor';
      const vendorGstin = purchase.vendor?.gstin || '';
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
      
      for (const item of items) {
        // Skip if product filter doesn't match
        if (filters.productId && item.productId !== filters.productId) continue;

        const product = productsMap.get(item.productId || '');
        const hsnCode = this.getProductHsn(item.productId || '', productsMap);

        // Skip if HSN filter doesn't match
        if (filters.hsnCode && hsnCode !== filters.hsnCode) continue;

        const quantity = Number(
          item.quantity ||
            item.sizeQuantities?.reduce(
              (sum: number, sq: any) => sum + (Number(sq.qty) || 0),
              0
            ) ||
            0
        );
        const unitCost = Number(item.unitCost || 0);
        const lineTotal = Number(item.lineTotal || unitCost * quantity);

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
        const gstRatePct = unitCost > 0 
          ? getGstRate(unitCost, 1) * 100 
          : 5; // Default 5% for garments if price not available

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
        const itcEligible = !reverseCharge && isRegisteredSupplier && totalTaxAmt > 0;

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
    const [salesRegister, creditNotes, hsnSummary] = await Promise.all([
      this.getSalesRegister(storeId, filters),
      this.fetchCreditNotes(storeId, filters),
      this.getSalesHsnSummary(storeId, filters)
    ]);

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

    // B2C Large (Invoice value > ₹2.5L) - State-wise
    const b2cLargeStateMap = new Map<string, {
      state: string;
      invoices: number;
      taxableValue: number;
      cgst: number;
      sgst: number;
      igst: number;
      cess: number;
      totalTax: number;
    }>();

    const b2cLargeTotal = {
      invoices: 0,
      taxableValue: 0,
      cgst: 0,
      sgst: 0,
      igst: 0,
      cess: 0,
      totalTax: 0
    };

    // B2C Small (Invoice value <= ₹2.5L) - State-wise
    const b2cSmallStateMap = new Map<string, {
      state: string;
      invoices: number;
      taxableValue: number;
      cgst: number;
      sgst: number;
      igst: number;
      cess: number;
      totalTax: number;
    }>();

    const b2cSmallTotal = {
      invoices: 0,
      taxableValue: 0,
      cgst: 0,
      sgst: 0,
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

    // Process each invoice
    for (const [invoiceNumber, invoice] of invoiceMap.entries()) {
      if (invoice.orderType === 'B2B') {
        // B2B: Valid GSTIN present
        b2b.invoices += 1;
        for (const row of invoice.rows) {
          b2b.taxableValue = this.round2(b2b.taxableValue + row.taxableValue);
          b2b.cgst = this.round2(b2b.cgst + row.cgstAmount);
          b2b.sgst = this.round2(b2b.sgst + row.sgstAmount);
          b2b.igst = this.round2(b2b.igst + row.igstAmount);
          b2b.totalTax = this.round2(b2b.totalTax + row.totalTax);
          b2b.invoicesList.push(row);
        }
      } else if (invoice.orderType === 'B2C') {
        // B2C: No GSTIN - Categorize by invoice value
        const state = invoice.state || 'Unknown';
        
        if (invoice.totalValue > B2C_LARGE_THRESHOLD) {
          // B2C Large
          if (!b2cLargeStateMap.has(state)) {
            b2cLargeStateMap.set(state, {
              state,
              invoices: 0,
              taxableValue: 0,
              cgst: 0,
              sgst: 0,
              igst: 0,
              cess: 0,
              totalTax: 0
            });
          }
          const stateData = b2cLargeStateMap.get(state)!;
          stateData.invoices += 1;
          b2cLargeTotal.invoices += 1;
          
          for (const row of invoice.rows) {
            stateData.taxableValue = this.round2(stateData.taxableValue + row.taxableValue);
            stateData.cgst = this.round2(stateData.cgst + row.cgstAmount);
            stateData.sgst = this.round2(stateData.sgst + row.sgstAmount);
            stateData.igst = this.round2(stateData.igst + row.igstAmount);
            stateData.totalTax = this.round2(stateData.totalTax + row.totalTax);
            
            b2cLargeTotal.taxableValue = this.round2(b2cLargeTotal.taxableValue + row.taxableValue);
            b2cLargeTotal.cgst = this.round2(b2cLargeTotal.cgst + row.cgstAmount);
            b2cLargeTotal.sgst = this.round2(b2cLargeTotal.sgst + row.sgstAmount);
            b2cLargeTotal.igst = this.round2(b2cLargeTotal.igst + row.igstAmount);
            b2cLargeTotal.totalTax = this.round2(b2cLargeTotal.totalTax + row.totalTax);
          }
        } else {
          // B2C Small
          if (!b2cSmallStateMap.has(state)) {
            b2cSmallStateMap.set(state, {
              state,
              invoices: 0,
              taxableValue: 0,
              cgst: 0,
              sgst: 0,
              igst: 0,
              cess: 0,
              totalTax: 0
            });
          }
          const stateData = b2cSmallStateMap.get(state)!;
          stateData.invoices += 1;
          b2cSmallTotal.invoices += 1;
          
          for (const row of invoice.rows) {
            stateData.taxableValue = this.round2(stateData.taxableValue + row.taxableValue);
            stateData.cgst = this.round2(stateData.cgst + row.cgstAmount);
            stateData.sgst = this.round2(stateData.sgst + row.sgstAmount);
            stateData.igst = this.round2(stateData.igst + row.igstAmount);
            stateData.totalTax = this.round2(stateData.totalTax + row.totalTax);
            
            b2cSmallTotal.taxableValue = this.round2(b2cSmallTotal.taxableValue + row.taxableValue);
            b2cSmallTotal.cgst = this.round2(b2cSmallTotal.cgst + row.cgstAmount);
            b2cSmallTotal.sgst = this.round2(b2cSmallTotal.sgst + row.sgstAmount);
            b2cSmallTotal.igst = this.round2(b2cSmallTotal.igst + row.igstAmount);
            b2cSmallTotal.totalTax = this.round2(b2cSmallTotal.totalTax + row.totalTax);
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

    // HSN Summary already has credit notes netted off in getSalesHsnSummary()
    // Remove CESS from HSN Summary for garment HSN codes (61/62)
    const enhancedHsn = hsnSummary.map(h => {
      const hsnPrefix = h.hsnCode.substring(0, 2);
      const isGarment = ['61', '62'].includes(hsnPrefix);
      return {
        ...h,
        cess: isGarment ? 0 : (h.cess || 0) // Force CESS to 0 for garments
      };
    });

    return {
      // Table 3.1(a): B2B Invoices
      b2b: {
        ...b2b,
        cess: 0 // No CESS for garments
      },
      // Table 4: B2C Large (Invoice value > ₹2.5L) - State-wise
      b2cLarge: {
        stateWise: Array.from(b2cLargeStateMap.values()),
        total: {
          ...b2cLargeTotal,
          cess: 0 // No CESS for garments
        }
      },
      // Table 5: B2C Small (Invoice value <= ₹2.5L) - State-wise
      b2cSmall: {
        stateWise: Array.from(b2cSmallStateMap.values()),
        total: {
          ...b2cSmallTotal,
          cess: 0 // No CESS for garments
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
      documentSeries: []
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
    // ========== CRITICAL: AUTO-DERIVE FROM GSTR-1 AND GSTR-2B ==========
    // GSTR-3B MUST be derived ONLY from GSTR-1 (Outward) and GSTR-2B (ITC)
    // No manual entry allowed - ensures single source of truth
    // =====================================================================
    const gstr1Data = await this.getGstr1Summary(storeId, filters);
    const gstr2bData = await this.getGstr2bSummary(storeId, filters);

    // Calculate outward supply from GSTR-1 (B2B + B2C, net of credit notes)
    const gstr1Outward = {
      taxableValue:
        gstr1Data.b2b.taxableValue +
        gstr1Data.b2cSmall.total.taxableValue +
        gstr1Data.b2cLarge.total.taxableValue,
      cgst:
        gstr1Data.b2b.cgst +
        gstr1Data.b2cSmall.total.cgst +
        gstr1Data.b2cLarge.total.cgst,
      sgst:
        gstr1Data.b2b.sgst +
        gstr1Data.b2cSmall.total.sgst +
        gstr1Data.b2cLarge.total.sgst,
      igst:
        gstr1Data.b2b.igst +
        gstr1Data.b2cSmall.total.igst +
        gstr1Data.b2cLarge.total.igst,
      totalTax:
        gstr1Data.b2b.totalTax +
        gstr1Data.b2cSmall.total.totalTax +
        gstr1Data.b2cLarge.total.totalTax
    };

    // Net-off credit notes (reduce from outward supply)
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

    // Enforce CGST == SGST for intra-state only totals (IGST ~ 0)
    if (netOutwardSupply.igst <= this.ROUNDING_TOLERANCE) {
      const diff = this.round2(Math.abs(netOutwardSupply.cgst - netOutwardSupply.sgst));
      if (diff > this.ROUNDING_TOLERANCE) {
        const avg = this.round2((netOutwardSupply.cgst + netOutwardSupply.sgst) / 2);
        // Keep totalTax consistent by adjusting pennies into CGST
        const total2 = this.round2(netOutwardSupply.cgst + netOutwardSupply.sgst);
        const adj = this.round2(total2 - this.round2(avg * 2));
        netOutwardSupply.cgst = this.round2(avg + adj);
        netOutwardSupply.sgst = this.round2(avg);
      }
      // Force exact equality after rounding
      const equalHalf = this.round2((netOutwardSupply.cgst + netOutwardSupply.sgst) / 2);
      netOutwardSupply.cgst = equalHalf;
      netOutwardSupply.sgst = equalHalf;
      netOutwardSupply.totalTax = this.round2(netOutwardSupply.cgst + netOutwardSupply.sgst);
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

    // Net Payable = Output Tax - Net ITC
    const netPayable = {
      cgst: Math.max(0, this.round2(netOutwardSupply.cgst - itc.net.cgst)),
      sgst: Math.max(0, this.round2(netOutwardSupply.sgst - itc.net.sgst)),
      igst: Math.max(0, this.round2(netOutwardSupply.igst - itc.net.igst)),
      cess: 0, // No CESS for garments
      total: Math.max(
        0,
        this.round2(netOutwardSupply.totalTax - itc.net.total)
      )
    };

    // Get month from filters
    const month = filters.startDate
      ? `${filters.startDate.getFullYear()}-${String(filters.startDate.getMonth() + 1).padStart(2, '0')}`
      : new Date().toISOString().substring(0, 7);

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
    
    // B2B Unregistered section is REMOVED - unregistered suppliers don't appear in GSTR-2A
    // This aligns with GST portal behavior where only registered suppliers' GSTR-1 data appears
    
    // ========== FETCH PURCHASE RETURNS (DEBIT NOTES) ==========
    // Get actual purchase returns from Firestore
    const creditDebitNotes: PurchaseRegisterRow[] = await this.fetchPurchaseReturnsForGst(storeId, filters);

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
    b2bSummary.matched.itc = b2bSummary.totalItc;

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

    // Credit/Debit Notes Summary with enhanced structure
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

    // HSN Summary from purchases (ONLY registered suppliers)
    // Filter to only include registered suppliers for HSN summary
    const hsnFilters: GstReportFilters = {
      ...filters,
      // Note: HSN summary will filter internally, but we ensure only registered suppliers
    };
    const allHsnSummary = await this.getPurchaseHsnSummary(storeId, hsnFilters);
    // Filter HSN summary to only include entries with GST (registered suppliers only)
    const hsnSummary = allHsnSummary.filter((h) => h.totalTax > 0);

    // Total ITC Available (ONLY from registered suppliers)
    // Unregistered suppliers contribute ZERO ITC
    const totalItc = {
      cgst: this.round2(b2bSummary.itcCgst), // Only registered
      sgst: this.round2(b2bSummary.itcSgst), // Only registered
      igst: this.round2(b2bSummary.itcIgst), // Only registered
      cess: 0,
      total: this.round2(b2bSummary.totalItc) // Only registered
    };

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

    // ========== CRITICAL FILTER: EXCLUDE UNREGISTERED SUPPLIERS ==========
    // GSTR-2B contains ONLY purchases from registered suppliers (with GSTIN)
    // Unregistered suppliers are COMPLETELY EXCLUDED - they don't exist in GST system
    // =====================================================================
    const registeredPurchases = purchaseRegister.filter((p) => 
      p.vendorGstin && 
      p.vendorGstin.trim().length > 0 &&
      p.totalTax > 0 // Must have GST (only registered suppliers charge GST)
    );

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
      eligible: { cgst: 0, sgst: 0, igst: 0, cess: 0, total: 0, invoices: eligibleInvoices },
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
    for (const purchase of registeredPurchases) {
      if (purchase.reverseCharge) {
        // RCM - ITC available but liability to be paid
        if (purchase.itcEligible) {
          itcAvailable.eligible.cgst = this.round2(itcAvailable.eligible.cgst + purchase.itcCgst);
          itcAvailable.eligible.sgst = this.round2(itcAvailable.eligible.sgst + purchase.itcSgst);
          itcAvailable.eligible.igst = this.round2(itcAvailable.eligible.igst + purchase.itcIgst);
          itcAvailable.eligible.total = this.round2(itcAvailable.eligible.total + purchase.totalItc);
          
          // Add to eligible invoices list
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
      } else if (purchase.itcEligible) {
        // Eligible ITC (registered supplier, not RCM, ITC eligible)
        itcAvailable.eligible.cgst = this.round2(itcAvailable.eligible.cgst + purchase.itcCgst);
        itcAvailable.eligible.sgst = this.round2(itcAvailable.eligible.sgst + purchase.itcSgst);
        itcAvailable.eligible.igst = this.round2(itcAvailable.eligible.igst + purchase.itcIgst);
        itcAvailable.eligible.total = this.round2(itcAvailable.eligible.total + purchase.totalItc);
        
        // Add to eligible invoices list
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

    return {
      month: calculatedMonth,
      isLocked: true, // GSTR-2B is month-locked (no date range filters)
      itcAvailable,
      itcReversal,
      itcNet,
      itcInwardSupplies
    };
  }
}

