export type ReturnReason = 
  | 'defective'
  | 'wrong-item'
  | 'damaged'
  | 'not-as-described'
  | 'size-issue'
  | 'color-issue'
  | 'quality-issue'
  | 'customer-request'
  | 'other';

export interface ReturnItem {
  id: string;
  originalOrderId: string;
  orderItemId: string;
  productId: string;
  productName: string;
  quantity: number;
  originalQuantity: number;
  unitPrice: number;
  reason: ReturnReason;
  reasonDescription?: string;
  selectedSize?: string; // Size being returned (if applicable)
  selectedSetSizes?: string[]; // Set sizes being returned (if applicable)
  returnAmount: number;
  taxAmount: number;
  subtotal: number;
  status: 'pending' | 'approved' | 'rejected' | 'processed';
  createdAt: any; // Timestamp
  processedAt?: any; // Timestamp
  processedBy?: string;
}

export interface ReturnEntry {
  id: string;
  returnItems: ReturnItem[];
  returnSubtotal: number;
  returnTax: { cgst: number; sgst: number; igst: number; total: number };
  returnTotal: number;
  returnDiscount?: number;
  refundMethod: 'cash' | 'card' | 'upi' | 'wallet' | 'credit-note';
  refundTransactionId?: string;
  notes?: string;
  processedBy: string;
  createdAt: any; // Timestamp
}

export interface ReturnCalculation {
  subtotal: number;
  tax: { cgst: number; sgst: number; igst: number; total: number };
  total: number;
  discount?: number;
}

export interface CreditNoteEntry {
  id: string;
  returnId: string;
  orderId: string;
  orderNumber?: string;
  storeId?: string;
  customerId?: string;
  customerName?: string;
  customerPhone?: string;
  customerEmail?: string;
  amount: number;
  subtotal: number;
  tax: { cgst: number; sgst: number; igst: number; total: number };
  items: Array<{
    productId: string;
    name: string;
    quantity: number;
    unitPrice: number;
    total: number;
  }>;
  notes?: string;
  status?: 'issued' | 'redeemed' | 'void';
  redeemedOrderId?: string;
  redeemedOrderNumber?: string;
  redeemedAt?: any;
  redeemedAmount?: number;
  remainingAmount?: number;
  usedPercent?: number;
  usageHistory?: Array<{
    orderId: string;
    orderNumber?: string;
    amountUsed: number;
    usedAt: any;
    redeemedBy?: string;
    redeemedByName?: string;
  }>;
  redeemedBy?: string;
  redeemedByName?: string;
  issuedBy: string;
  createdAt: any; // Timestamp
}

