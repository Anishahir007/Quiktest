import { Injectable } from '@angular/core';
import { Firestore, doc, getDoc } from '@angular/fire/firestore';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';

export interface BoutiqueMeasurement {
  name: string;
  value: string;
}

export interface BoutiqueInvoiceItem {
  productName: string;
  quantity: number;
  unitPrice: number;
  total: number;
  baseAmount?: number;
  gstAmount?: number;
  totalWithGst?: number;
  gstRate?: number;
  measurements: BoutiqueMeasurement[];
  details: string;
  trialDate?: string;
  deliveryDate?: string;
  managementNotes?: string;
}

export interface BoutiqueInvoiceData {
  orderId: string;
  orderNumber: string;
  date: Date;
  customer: { name: string; phone?: string; email?: string; address?: string; city?: string; state?: string; pin?: string };
  items: BoutiqueInvoiceItem[];
  subtotal: number;
  total: number;
  totalGst?: number;
  cgst?: number;
  sgst?: number;
  igst?: number;
  pricingMode?: 'inclusive' | 'exclusive';
  storeName?: string;
  storeAddress?: string;
  storePhone?: string;
  storeEmail?: string;
  storeLogo?: string;
  paymentMethod?: string;
  status?: string;
  /** Advance already paid (₹) */
  advancePaid?: number;
  /** Amount paid in this transaction (₹) */
  amountPaidNow?: number;
  /** Balance due / Pending (₹) */
  pendingAmount?: number;
  /** Custom footer text (from store settings) */
  customFooter?: string;
  /** Invoice header badge text (from store settings, e.g. BOUTIQUE ORDER) */
  invoiceHeaderTitle?: string;
}

/** Form-based template config: no HTML from user; all options via UI */
export interface BoutiqueInvoiceTemplateConfig {
  headerTitle: string;
  showLogo: boolean;
  showStoreName: boolean;
  showStoreAddress: boolean;
  showStorePhone: boolean;
  primaryColor: string;
  accentColor: string;
  /** Column id, display label, visible */
  columns: { id: string; label: string; visible: boolean }[];
  labelAdvancePaid: string;
  labelPaidNow: string;
  labelBalanceDue: string;
  customFooter: string;
  showFooter: boolean;
  /** Invoice container max width (px) */
  invoiceWidth: number;
  /** Table font size (px) */
  tableFontSize: number;
  /** Inner padding of invoice card (px) */
  contentPadding: number;
}

export const DEFAULT_BOUTIQUE_INVOICE_CONFIG: BoutiqueInvoiceTemplateConfig = {
  headerTitle: 'BOUTIQUE ORDER',
  showLogo: true,
  showStoreName: true,
  showStoreAddress: true,
  showStorePhone: true,
  primaryColor: '#0f172a',
  accentColor: '#334155',
  columns: [
    { id: 'index', label: '#', visible: true },
    { id: 'description', label: 'Description', visible: true },
    { id: 'details', label: 'Details', visible: true },
    { id: 'measurements', label: 'Measurements', visible: true },
    { id: 'qty', label: 'Qty', visible: true },
    { id: 'rate', label: 'Rate (₹)', visible: true },
    { id: 'amount', label: 'Amount (₹)', visible: true },
    { id: 'trialDate', label: 'Trial Date', visible: true },
    { id: 'deliveryDate', label: 'Delivery Date', visible: true },
    { id: 'notes', label: 'Notes', visible: true },
  ],
  labelAdvancePaid: 'Advance paid',
  labelPaidNow: 'Paid now',
  labelBalanceDue: 'Balance due',
  customFooter: '',
  showFooter: true,
  invoiceWidth: 800,
  tableFontSize: 11,
  contentPadding: 24,
};

@Injectable({ providedIn: 'root' })
export class BoutiqueInvoiceService {
  constructor(private firestore?: Firestore) {}

  async loadStoreForInvoice(storeId: string): Promise<{ name: string; address: string; phone: string; email: string; logo?: string }> {
    if (!this.firestore || !storeId) return { name: 'Store', address: '', phone: '', email: '' };
    try {
      const profileRef = doc(this.firestore, `stores/${storeId}/settings/profile`);
      const customRef = doc(this.firestore, `stores/${storeId}/settings/customisation`);
      const storeRef = doc(this.firestore, `stores/${storeId}`);
      const [profileSnap, customSnap, storeSnap] = await Promise.all([getDoc(profileRef), getDoc(customRef), getDoc(storeRef)]);
      const profile = profileSnap.exists() ? (profileSnap.data() as any) : {};
      const custom = customSnap.exists() ? (customSnap.data() as any) : {};
      const store = storeSnap.exists() ? (storeSnap.data() as any) : {};
      return {
        name: profile?.brandName || store?.name || 'Store',
        address: profile?.address || store?.address || '',
        phone: profile?.contactNo || store?.phone || '',
        email: profile?.email || store?.email || '',
        logo: custom?.logo || '',
      };
    } catch (e) {
      console.error('BoutiqueInvoiceService loadStore', e);
      return { name: 'Store', address: '', phone: '', email: '' };
    }
  }

  private mergeTemplateConfig(
    defaults: BoutiqueInvoiceTemplateConfig,
    from: Record<string, unknown>
  ): BoutiqueInvoiceTemplateConfig {
    const cols = from['columns'] as BoutiqueInvoiceTemplateConfig['columns'] | undefined;
    return {
      headerTitle: (from['headerTitle'] as string) ?? defaults.headerTitle,
      showLogo: (from['showLogo'] as boolean) ?? defaults.showLogo,
      showStoreName: (from['showStoreName'] as boolean) ?? defaults.showStoreName,
      showStoreAddress: (from['showStoreAddress'] as boolean) ?? defaults.showStoreAddress,
      showStorePhone: (from['showStorePhone'] as boolean) ?? defaults.showStorePhone,
      primaryColor: (from['primaryColor'] as string) ?? defaults.primaryColor,
      accentColor: (from['accentColor'] as string) ?? defaults.accentColor,
      columns: Array.isArray(cols) && cols.length
        ? cols.map((c) => ({
            id: (c as any).id ?? '',
            label: (c as any).label ?? (c as any).id ?? '',
            visible: (c as any).visible !== false,
          }))
        : defaults.columns,
      labelAdvancePaid: (from['labelAdvancePaid'] as string) ?? defaults.labelAdvancePaid,
      labelPaidNow: (from['labelPaidNow'] as string) ?? defaults.labelPaidNow,
      labelBalanceDue: (from['labelBalanceDue'] as string) ?? defaults.labelBalanceDue,
      customFooter: (from['customFooter'] as string) ?? defaults.customFooter,
      showFooter: (from['showFooter'] as boolean) ?? defaults.showFooter,
      invoiceWidth: typeof from['invoiceWidth'] === 'number' ? from['invoiceWidth'] : defaults.invoiceWidth,
      tableFontSize: typeof from['tableFontSize'] === 'number' ? from['tableFontSize'] : defaults.tableFontSize,
      contentPadding: typeof from['contentPadding'] === 'number' ? from['contentPadding'] : defaults.contentPadding,
    };
  }

  /** Returns full invoice HTML for preview or custom export. */
  getInvoiceHtml(data: BoutiqueInvoiceData, config: BoutiqueInvoiceTemplateConfig): string {
    return this.getBoutiqueInvoiceTemplate(data, config);
  }

  async downloadInvoice(data: BoutiqueInvoiceData, storeId?: string): Promise<void> {
    const store = storeId ? await this.loadStoreForInvoice(storeId) : null;
    if (store) {
      data.storeName = data.storeName || store.name;
      data.storeAddress = data.storeAddress || store.address;
      data.storePhone = data.storePhone || store.phone;
      data.storeEmail = data.storeEmail || store.email;
      data.storeLogo = data.storeLogo || store.logo;
    }
    let config: BoutiqueInvoiceTemplateConfig = { ...DEFAULT_BOUTIQUE_INVOICE_CONFIG };
    if (storeId) {
      try {
        const settingsRef = doc(this.firestore!, `stores/${storeId}/settings/boutiqueInvoice`);
        const settingsSnap = await getDoc(settingsRef);
        if (settingsSnap.exists()) {
          const s = settingsSnap.data() as any;
          if (s.customFooter) data.customFooter = s.customFooter;
          if (s.headerTitle) data.invoiceHeaderTitle = s.headerTitle;
          if (s.templateConfig && typeof s.templateConfig === 'object') {
            config = this.mergeTemplateConfig(DEFAULT_BOUTIQUE_INVOICE_CONFIG, s.templateConfig);
          }
        }
      } catch (_) {}
    }
    const template = this.getBoutiqueInvoiceTemplate(data, config);
    const tempDiv = document.createElement('div');
    tempDiv.style.position = 'absolute';
    tempDiv.style.left = '-9999px';
    tempDiv.style.width = '210mm';
    tempDiv.style.padding = '20px';
    tempDiv.style.backgroundColor = 'white';
    tempDiv.innerHTML = template;
    document.body.appendChild(tempDiv);
    try {
      await new Promise((r) => setTimeout(r, 150));
      const canvas = await html2canvas(tempDiv, { scale: 2, useCORS: true, allowTaint: true, logging: false, backgroundColor: '#ffffff' });
      const pdf = new jsPDF('p', 'mm', 'a4');
      const w = pdf.internal.pageSize.getWidth();
      const h = (canvas.height * w) / canvas.width;
      pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, w, h, '', 'FAST');
      pdf.save(`Boutique-Invoice-${data.orderNumber}-${Date.now()}.pdf`);
    } catch (err) {
      console.error('Boutique PDF error', err);
    } finally {
      document.body.removeChild(tempDiv);
    }
  }

  private getBoutiqueInvoiceTemplate(data: BoutiqueInvoiceData, config: BoutiqueInvoiceTemplateConfig): string {
    const primary = config.primaryColor || '#0f172a';
    const accent = config.accentColor || '#334155';
    const dateStr = new Intl.DateTimeFormat('en-IN', { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(data.date);
    const escapeHtml = (s: string) => {
      if (!s) return '';
      const div = document.createElement('div');
      div.textContent = s;
      return div.innerHTML;
    };
    const visibleCols = config.columns.filter((c) => c.visible);

    const thStyle = (id: string) => {
      if (id === 'index') return 'width:36px;';
      if (id === 'qty') return 'width:70px;text-align:center;';
      if (id === 'rate' || id === 'amount') return 'width:90px;text-align:right;';
      if (id === 'trialDate' || id === 'deliveryDate') return 'width:90px;';
      return '';
    };
    const thead = visibleCols.map((c) => `<th style="${thStyle(c.id)}">${escapeHtml(c.label)}</th>`).join('');

    const cell = (item: BoutiqueInvoiceItem, i: number, colId: string): string => {
      const pad = 'padding:10px;border:1px solid #e5e7eb;vertical-align:top;';
      switch (colId) {
        case 'index':
          return `<td style="${pad}">${i + 1}</td>`;
        case 'description':
          return `<td style="${pad}"><strong>${escapeHtml(item.productName)}</strong></td>`;
        case 'details':
          return `<td style="${pad}">${item.details ? `<small style="color:#6b7280;">${escapeHtml(item.details)}</small>` : '—'}</td>`;
        case 'measurements':
          return `<td style="${pad}">${item.measurements?.length ? `<div style="font-size:10px;color:#4b5563;"><ul style="margin:0;padding-left:14px;">${item.measurements.map((m) => `<li>${escapeHtml(m.name)}: ${escapeHtml(m.value)}</li>`).join('')}</ul></div>` : '—'}</td>`;
        case 'qty':
          return `<td style="${pad};text-align:center;">${item.quantity}</td>`;
        case 'rate':
          return `<td style="${pad};text-align:right;">₹${Number(item.unitPrice).toFixed(2)}</td>`;
        case 'amount':
          return `<td style="${pad};text-align:right;font-weight:600;">₹${Number(item.total).toFixed(2)}</td>`;
        case 'trialDate':
          return `<td style="${pad}">${item.trialDate ? escapeHtml(item.trialDate) : '—'}</td>`;
        case 'deliveryDate':
          return `<td style="${pad}">${item.deliveryDate ? escapeHtml(item.deliveryDate) : '—'}</td>`;
        case 'notes':
          return `<td style="${pad}">${item.managementNotes ? escapeHtml(item.managementNotes) : '—'}</td>`;
        default:
          return `<td style="${pad}">—</td>`;
      }
    };

    const itemsRows = data.items
      .map(
        (item, i) => `<tr>${visibleCols.map((c) => cell(item, i, c.id)).join('')}</tr>`
      )
      .join('');

    let headerLeft = '';
    if (config.showLogo && data.storeLogo) {
      headerLeft += `<div style="margin-bottom:8px;"><img src="${escapeHtml(data.storeLogo)}" alt="Logo" style="max-height:48px;max-width:160px;object-fit:contain;" /></div>`;
    }
    if (config.showStoreName) {
      headerLeft += `<div class="store-name">${escapeHtml(data.storeName || 'Boutique')}</div>`;
    }
    if (config.showStoreAddress || config.showStorePhone) {
      const parts = [];
      if (config.showStoreAddress && data.storeAddress) parts.push(escapeHtml(data.storeAddress));
      if (config.showStorePhone && data.storePhone) parts.push('Ph: ' + escapeHtml(data.storePhone));
      if (parts.length) headerLeft += `<div style="font-size:11px;color:#6b7280;">${parts.join('<br>')}</div>`;
    }
    if (!headerLeft) headerLeft = `<div class="store-name">${escapeHtml(data.storeName || 'Boutique')}</div>`;

    const footerText = config.customFooter || data.customFooter || '';
    const showFooter = config.showFooter && footerText;

    const paymentRows =
      (data.advancePaid != null && data.advancePaid > 0) ||
      (data.amountPaidNow != null && data.amountPaidNow > 0) ||
      (data.pendingAmount != null && data.pendingAmount >= 0)
        ? `
<div style="margin-top:10px;padding:10px;background:#f8fafc;border-radius:8px;font-size:11px;border:1px solid #e2e8f0;">
${data.advancePaid != null && data.advancePaid > 0 ? `<div style="display:flex;justify-content:space-between;margin-bottom:4px;"><span>${escapeHtml(config.labelAdvancePaid)}</span><span>₹${Number(data.advancePaid).toFixed(2)}</span></div>` : ''}
${data.amountPaidNow != null && data.amountPaidNow > 0 ? `<div style="display:flex;justify-content:space-between;margin-bottom:4px;"><span>${escapeHtml(config.labelPaidNow)}</span><span>₹${Number(data.amountPaidNow).toFixed(2)}</span></div>` : ''}
<div style="display:flex;justify-content:space-between;font-weight:600;color:${primary};margin-top:6px;padding-top:6px;border-top:1px solid #e2e8f0;"><span>${escapeHtml(config.labelBalanceDue)}</span><span>₹${Number(data.pendingAmount ?? 0).toFixed(2)}</span></div>
</div>`
        : '';

    return `
<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Boutique Order - ${escapeHtml(data.orderNumber)}</title>
<style>
*{margin:0;padding:0;box-sizing:border-box;}
body{font-family:'Segoe UI',system-ui,sans-serif;padding:16px;font-size:12px;background:#f8fafc;}
.inv{max-width:${typeof config.invoiceWidth === 'number' ? config.invoiceWidth : 800}px;margin:0 auto;background:#fff;padding:${typeof config.contentPadding === 'number' ? config.contentPadding : 24}px;box-shadow:0 1px 3px rgba(0,0,0,0.06);border-radius:12px;border:1px solid #e2e8f0;}
.head{border-bottom:2px solid ${primary};padding-bottom:16px;margin-bottom:20px;display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:16px;}
.store-name{font-size:22px;font-weight:700;color:${primary};}
.badge{display:inline-block;padding:6px 12px;border-radius:6px;background:${primary};color:#fff;font-size:13px;font-weight:600;}
.bill-to{margin-bottom:20px;padding:14px;background:#f8fafc;border-radius:8px;border-left:4px solid ${accent};}
table{width:100%;border-collapse:collapse;margin-bottom:20px;font-size:${typeof config.tableFontSize === 'number' ? config.tableFontSize : 11}px;}
th{background:${primary};color:#fff;padding:10px 12px;text-align:left;font-weight:600;}
.total-row{border-top:1px solid #e2e8f0;padding-top:12px;margin-top:8px;font-size:16px;font-weight:700;color:${primary};}
</style></head><body>
<div class="inv">
<div class="head"><div>${headerLeft}</div>
<div><div class="badge">${escapeHtml(config.headerTitle || data.invoiceHeaderTitle || 'BOUTIQUE ORDER')}</div><div style="margin-top:12px;font-size:11px;"><strong>Order No:</strong> ${escapeHtml(data.orderNumber)}<br><strong>Date:</strong> ${dateStr}</div></div></div>
<div class="bill-to"><strong>Bill To:</strong><br>${escapeHtml(data.customer.name)}<br>${data.customer.phone ? 'Ph: ' + escapeHtml(data.customer.phone) + '<br>' : ''}</div>
<table><thead><tr>${thead}</tr></thead><tbody>${itemsRows}</tbody></table>
<div style="display:flex;justify-content:flex-end;"><div style="width:280px;">
<div style="display:flex;justify-content:space-between;margin-bottom:4px;"><span>Subtotal</span><span>₹${Number(data.subtotal).toFixed(2)}</span></div>
${(data.cgst != null && data.cgst > 0) || (data.sgst != null && data.sgst > 0) || (data.igst != null && data.igst > 0) ? `
${data.cgst != null && data.cgst > 0 ? `<div style="display:flex;justify-content:space-between;margin-bottom:4px;font-size:11px;color:#64748b;"><span>CGST</span><span>₹${Number(data.cgst).toFixed(2)}</span></div>` : ''}
${data.sgst != null && data.sgst > 0 ? `<div style="display:flex;justify-content:space-between;margin-bottom:4px;font-size:11px;color:#64748b;"><span>SGST</span><span>₹${Number(data.sgst).toFixed(2)}</span></div>` : ''}
${data.igst != null && data.igst > 0 ? `<div style="display:flex;justify-content:space-between;margin-bottom:4px;font-size:11px;color:#64748b;"><span>IGST</span><span>₹${Number(data.igst).toFixed(2)}</span></div>` : ''}
` : ''}
<div class="total-row" style="display:flex;justify-content:space-between;margin-top:6px;padding-top:6px;border-top:1px solid #e2e8f0;"><span>Total</span><span>₹${Number(data.total).toFixed(2)}</span></div>
${paymentRows}
</div></div>
${showFooter ? `<div style="margin-top:20px;padding-top:12px;border-top:1px solid #e2e8f0;font-size:10px;color:#64748b;text-align:center;">${escapeHtml(footerText)}</div>` : ''}
</div></body></html>`;
  }
}
