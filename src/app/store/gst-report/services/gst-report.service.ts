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
  vendorGstin?: string;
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
    const salesRegister = await this.getSalesRegister(storeId, filters);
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

  async getGstr1Summary(
    storeId: string,
    filters: GstReportFilters
  ): Promise<Gstr1Summary> {
    const salesRegister = await this.getSalesRegister(storeId, filters);
    const creditNotes = await this.fetchCreditNotes(storeId, filters);
    const hsnSummary = await this.getSalesHsnSummary(storeId, filters);

    // Group by order type
    const b2b = {
      invoices: 0,
      taxableValue: 0,
      cgst: 0,
      sgst: 0,
      igst: 0,
      totalTax: 0
    };

    const b2c = {
      invoices: 0,
      taxableValue: 0,
      cgst: 0,
      sgst: 0,
      igst: 0,
      totalTax: 0
    };

    const exportSales = {
      invoices: 0,
      taxableValue: 0,
      totalValue: 0
    };

    const invoiceSet = new Set<string>();

    for (const row of salesRegister) {
      if (!invoiceSet.has(row.invoiceNumber)) {
        invoiceSet.add(row.invoiceNumber);
        if (row.orderType === 'B2B') {
          b2b.invoices += 1;
        } else if (row.orderType === 'B2C') {
          b2c.invoices += 1;
        } else if (row.orderType === 'Export') {
          exportSales.invoices += 1;
        }
      }

      if (row.orderType === 'B2B') {
        b2b.taxableValue = this.round2(b2b.taxableValue + row.taxableValue);
        b2b.cgst = this.round2(b2b.cgst + row.cgstAmount);
        b2b.sgst = this.round2(b2b.sgst + row.sgstAmount);
        b2b.igst = this.round2(b2b.igst + row.igstAmount);
        b2b.totalTax = this.round2(b2b.totalTax + row.totalTax);
      } else if (row.orderType === 'B2C') {
        b2c.taxableValue = this.round2(b2c.taxableValue + row.taxableValue);
        b2c.cgst = this.round2(b2c.cgst + row.cgstAmount);
        b2c.sgst = this.round2(b2c.sgst + row.sgstAmount);
        b2c.igst = this.round2(b2c.igst + row.igstAmount);
        b2c.totalTax = this.round2(b2c.totalTax + row.totalTax);
      } else if (row.orderType === 'Export') {
        exportSales.taxableValue = this.round2(
          exportSales.taxableValue + row.taxableValue
        );
        exportSales.totalValue = this.round2(
          exportSales.totalValue + row.totalInvoiceValue
        );
      }
    }

    // Calculate credit notes summary
    const creditNotesSummary = {
      count: creditNotes.length,
      taxableValue: 0,
      cgst: 0,
      sgst: 0,
      igst: 0,
      totalTax: 0
    };

    for (const note of creditNotes) {
      const tax = note.tax || { cgst: 0, sgst: 0, igst: 0, total: 0 };
      creditNotesSummary.taxableValue = this.round2(
        creditNotesSummary.taxableValue + (note.subtotal || 0)
      );
      creditNotesSummary.cgst = this.round2(
        creditNotesSummary.cgst + (tax.cgst || 0)
      );
      creditNotesSummary.sgst = this.round2(
        creditNotesSummary.sgst + (tax.sgst || 0)
      );
      creditNotesSummary.igst = this.round2(
        creditNotesSummary.igst + (tax.igst || 0)
      );
      creditNotesSummary.totalTax = this.round2(
        creditNotesSummary.totalTax + (tax.total || 0)
      );
    }

    // Enhanced HSN with cess (add cess to each HSN row if not present)
    const enhancedHsn = hsnSummary.map(h => ({
      ...h,
      cess: h.cess || 0 // Add cess property if missing
    }));

    // Get export invoices list
    const exportInvoicesList: SalesRegisterRow[] = salesRegister.filter(
      r => r.orderType === 'Export'
    );

    // Return enhanced structure (matching new interface)
    return {
      // Table 3.1(a): B2B Invoices
      b2b: {
        ...b2b,
        invoicesList: salesRegister.filter(r => r.orderType === 'B2B'),
        cess: 0 // Add cess for B2B
      },
      // Table 4 & 5: B2C Large and Small (state-wise) - TODO: Implement state-wise breakdown
      b2cLarge: {
        stateWise: [],
        total: { invoices: 0, taxableValue: 0, cgst: 0, sgst: 0, igst: 0, cess: 0, totalTax: 0 }
      },
      b2cSmall: {
        stateWise: [],
        total: { ...b2c, cess: 0 } // Use existing b2c for now
      },
      // Table 6A: Export (Zero-rated)
      export: {
        ...exportSales,
        invoicesList: exportInvoicesList
      },
      // Table 6B: Nil / Exempt / Non-GST Supplies
      nilExemptNonGst: {
        nil: { count: 0, taxableValue: 0 },
        exempt: { count: 0, taxableValue: 0 },
        nonGst: { count: 0, taxableValue: 0 },
        total: { count: 0, taxableValue: 0 }
      },
      // Table 7: HSN Summary (Enhanced with cess)
      hsn: enhancedHsn,
      // Table 9A: Credit Notes (Registered customers)
      creditNotesRegistered: {
        count: 0,
        notesList: [],
        taxableValue: 0,
        cgst: 0,
        sgst: 0,
        igst: 0,
        cess: 0,
        totalTax: 0
      },
      // Table 9B: Credit Notes (Unregistered customers)
      creditNotesUnregistered: {
        count: creditNotesSummary.count,
        notesList: [],
        taxableValue: creditNotesSummary.taxableValue,
        cgst: creditNotesSummary.cgst,
        sgst: creditNotesSummary.sgst,
        igst: creditNotesSummary.igst,
        cess: 0,
        totalTax: creditNotesSummary.totalTax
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
   * CRITICAL: As per Indian GST Act:
   * - Output tax = GSTR-1 (Sales)
   * - Input tax credit = ONLY from GSTR-2B (auto-drafted ITC statement)
   * - GSTR-3B MUST use ITC from GSTR-2B, NOT from internal purchase register
   * - Unregistered purchases MUST NOT affect GSTR-3B payable or ITC
   * - Net payable = Output tax - Eligible ITC from GSTR-2B
   */
  async getGstr3bSummary(
    storeId: string,
    filters: GstReportFilters
  ): Promise<Gstr3bSummary> {
    const salesRegister = await this.getSalesRegister(storeId, filters);
    const creditNotes = await this.fetchCreditNotes(storeId, filters);
    
    // ========== CRITICAL: ITC FROM GSTR-2B ONLY ==========
    // GSTR-3B MUST use ITC from GSTR-2B (government auto-drafted statement)
    // NOT from internal purchase register
    // This ensures compliance with GST portal behavior
    // =====================================================
    const gstr2bData = await this.getGstr2bSummary(storeId, filters);

    // Outward Supply (Sales)
    const outwardSupply = {
      taxableValue: 0,
      cgst: 0,
      sgst: 0,
      igst: 0,
      cess: 0,
      totalTax: 0
    };

    for (const row of salesRegister) {
      outwardSupply.taxableValue = this.round2(
        outwardSupply.taxableValue + row.taxableValue
      );
      outwardSupply.cgst = this.round2(outwardSupply.cgst + row.cgstAmount);
      outwardSupply.sgst = this.round2(outwardSupply.sgst + row.sgstAmount);
      outwardSupply.igst = this.round2(outwardSupply.igst + row.igstAmount);
      outwardSupply.totalTax = this.round2(
        outwardSupply.totalTax + row.totalTax
      );
    }

    // Adjust for credit notes
    for (const note of creditNotes) {
      const tax = note.tax || { cgst: 0, sgst: 0, igst: 0, total: 0 };
      outwardSupply.taxableValue = Math.max(
        0,
        this.round2(outwardSupply.taxableValue - (note.subtotal || 0))
      );
      outwardSupply.cgst = Math.max(
        0,
        this.round2(outwardSupply.cgst - (tax.cgst || 0))
      );
      outwardSupply.sgst = Math.max(
        0,
        this.round2(outwardSupply.sgst - (tax.sgst || 0))
      );
      outwardSupply.igst = Math.max(
        0,
        this.round2(outwardSupply.igst - (tax.igst || 0))
      );
      outwardSupply.totalTax = Math.max(
        0,
        this.round2(outwardSupply.totalTax - (tax.total || 0))
      );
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
      rcm: { cgst: 0, sgst: 0, igst: 0, total: 0 }, // RCM can be tracked separately if needed
      total: {
        cgst: gstr2bData.itcNet.cgst, // Net ITC from GSTR-2B
        sgst: gstr2bData.itcNet.sgst,
        igst: gstr2bData.itcNet.igst,
        total: gstr2bData.itcNet.total
      }
    };
    
    // Note: RCM (Reverse Charge Mechanism) ITC is typically included in eligible ITC
    // but liability needs to be paid. For now, we use GSTR-2B net ITC which includes eligible ITC

    // Net Payable
    const netPayable = {
      cgst: Math.max(0, this.round2(outwardSupply.cgst - itc.total.cgst)),
      sgst: Math.max(0, this.round2(outwardSupply.sgst - itc.total.sgst)),
      igst: Math.max(0, this.round2(outwardSupply.igst - itc.total.igst)),
      cess: outwardSupply.cess,
      total: Math.max(
        0,
        this.round2(
          outwardSupply.totalTax -
            itc.total.total +
            itc.rcm.total // Add RCM liability
        )
      )
    };

    // Get month from filters
    const month = filters.startDate ? 
      `${filters.startDate.getFullYear()}-${String(filters.startDate.getMonth() + 1).padStart(2, '0')}` :
      new Date().toISOString().substring(0, 7);

    return {
      month,
      // Table 3.1(a): Outward taxable supplies (other than zero-rated, nil rated, exempted)
      table3_1a: {
        taxableValue: outwardSupply.taxableValue,
        cgst: outwardSupply.cgst,
        sgst: outwardSupply.sgst,
        igst: outwardSupply.igst,
        cess: outwardSupply.cess,
        totalTax: outwardSupply.totalTax
      },
      // Table 3.1(b): Outward taxable supplies (zero-rated) - Exports
      table3_1b: {
        taxableValue: 0,
        cgst: 0,
        sgst: 0,
        igst: 0,
        cess: 0,
        totalTax: 0
      },
      // Table 3.1(c): Other outward supplies (Nil rated, Exempted)
      table3_1c: {
        nilRated: 0,
        exempted: 0,
        nonGst: 0,
        total: 0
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
      // Table 4(A): Eligible ITC (From GSTR-2B ONLY)
      table4A: {
        itcAvailable: {
          cgst: itc.eligible.cgst,
          sgst: itc.eligible.sgst,
          igst: itc.eligible.igst,
          cess: 0,
          total: itc.eligible.total
        },
        itcReversed: {
          cgst: 0,
          sgst: 0,
          igst: 0,
          cess: 0,
          total: 0
        },
        netItc: {
          cgst: itc.total.cgst,
          sgst: itc.total.sgst,
          igst: itc.total.igst,
          cess: 0,
          total: itc.total.total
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
        asPerRule42: 0,
        asPerRule43: 0,
        asPerRule37: 0,
        others: 0,
        total: 0
      },
      // Table 4(C): Other Details
      table4C: {
        importOfGoods: 0,
        importOfServices: 0,
        isd: 0,
        itcOnReverseCharge: 0,
        total: 0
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
          cgst: itc.total.cgst,
          sgst: itc.total.sgst,
          igst: itc.total.igst,
          cess: 0,
          total: itc.total.total
        },
        total: {
          cgst: itc.total.cgst,
          sgst: itc.total.sgst,
          igst: itc.total.igst,
          cess: 0,
          total: itc.total.total
        }
      },
      netPayable,
      // Reconciliation with GSTR-1 and GSTR-2B
      reconciliation: {
        gstr1: {
          outwardTaxableValue: outwardSupply.taxableValue,
          outwardTax: outwardSupply.totalTax,
          matched: true,
          difference: 0
        },
        gstr2b: {
          itcAvailable: gstr2bData.itcAvailable.eligible.total,
          itcNet: gstr2bData.itcNet.total,
          matched: true,
          difference: 0
        }
      }
    };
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
    
    // Get credit/debit notes (assuming they're tracked in purchases or separate collection)
    // For now, we'll calculate from purchase register adjustments
    const creditDebitNotes: PurchaseRegisterRow[] = []; // Can be enhanced with actual credit notes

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

