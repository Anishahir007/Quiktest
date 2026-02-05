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

  async downloadInvoice(data: BoutiqueInvoiceData, storeId?: string): Promise<void> {
    const store = storeId ? await this.loadStoreForInvoice(storeId) : null;
    if (store) {
      data.storeName = data.storeName || store.name;
      data.storeAddress = data.storeAddress || store.address;
      data.storePhone = data.storePhone || store.phone;
      data.storeEmail = data.storeEmail || store.email;
      data.storeLogo = data.storeLogo || store.logo;
    }
    if (storeId) {
      try {
        const settingsRef = doc(this.firestore!, `stores/${storeId}/settings/boutiqueInvoice`);
        const settingsSnap = await getDoc(settingsRef);
        if (settingsSnap.exists()) {
          const s = settingsSnap.data() as any;
          if (s.customFooter) data.customFooter = s.customFooter;
          if (s.headerTitle) data.invoiceHeaderTitle = s.headerTitle;
        }
      } catch (_) {}
    }
    const template = this.getBoutiqueInvoiceTemplate(data);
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

  private getBoutiqueInvoiceTemplate(data: BoutiqueInvoiceData): string {
    const headerColor = '#0f172a';
    const accentColor = '#334155';
    const dateStr = new Intl.DateTimeFormat('en-IN', { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(data.date);
    const escapeHtml = (s: string) => {
      if (!s) return '';
      const div = document.createElement('div');
      div.textContent = s;
      return div.innerHTML;
    };
    const itemsRows = data.items
      .map(
        (item, i) => `
        <tr>
          <td style="padding:10px;border:1px solid #e5e7eb;vertical-align:top;">${i + 1}</td>
          <td style="padding:10px;border:1px solid #e5e7eb;vertical-align:top;">
            <strong>${escapeHtml(item.productName)}</strong>
            ${item.details ? `<br><small style="color:#6b7280;">${escapeHtml(item.details)}</small>` : ''}
            ${item.measurements?.length ? `<div style="margin-top:8px;font-size:10px;color:#4b5563;"><strong>Measurements:</strong><ul style="margin:4px 0 0 14px;padding:0;">${item.measurements.map((m) => `<li>${escapeHtml(m.name)}: ${escapeHtml(m.value)}</li>`).join('')}</ul></div>` : ''}
          </td>
          <td style="padding:10px;border:1px solid #e5e7eb;text-align:center;">${item.quantity}</td>
          <td style="padding:10px;border:1px solid #e5e7eb;text-align:right;">₹${Number(item.unitPrice).toFixed(2)}</td>
          <td style="padding:10px;border:1px solid #e5e7eb;text-align:right;font-weight:600;">₹${Number(item.total).toFixed(2)}</td>
        </tr>
      `
      )
      .join('');
    return `
<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Boutique Order - ${data.orderNumber}</title>
<style>
*{margin:0;padding:0;box-sizing:border-box;}
body{font-family:'Segoe UI',system-ui,sans-serif;padding:16px;font-size:12px;background:#f8fafc;}
.inv{max-width:800px;margin:0 auto;background:#fff;padding:24px;box-shadow:0 1px 3px rgba(0,0,0,0.06);border-radius:12px;border:1px solid #e2e8f0;}
.head{border-bottom:2px solid ${headerColor};padding-bottom:16px;margin-bottom:20px;display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:16px;}
.store-name{font-size:22px;font-weight:700;color:${headerColor};}
.badge{display:inline-block;padding:6px 12px;border-radius:6px;background:${headerColor};color:#fff;font-size:13px;font-weight:600;}
.bill-to{margin-bottom:20px;padding:14px;background:#f8fafc;border-radius:8px;border-left:4px solid ${accentColor};}
table{width:100%;border-collapse:collapse;margin-bottom:20px;font-size:11px;}
th{background:${headerColor};color:#fff;padding:10px 12px;text-align:left;font-weight:600;}
.total-row{border-top:1px solid #e2e8f0;padding-top:12px;margin-top:8px;font-size:16px;font-weight:700;color:${headerColor};}
</style></head><body>
<div class="inv">
<div class="head"><div><div class="store-name">${escapeHtml(data.storeName || 'Boutique')}</div><div style="font-size:11px;color:#6b7280;">${data.storeAddress ? escapeHtml(data.storeAddress) + '<br>' : ''}${data.storePhone ? 'Ph: ' + escapeHtml(data.storePhone) : ''}</div></div>
<div><div class="badge">${escapeHtml(data.invoiceHeaderTitle || 'BOUTIQUE ORDER')}</div><div style="margin-top:12px;font-size:11px;"><strong>Order No:</strong> ${escapeHtml(data.orderNumber)}<br><strong>Date:</strong> ${dateStr}</div></div></div>
<div class="bill-to"><strong>Bill To:</strong><br>${escapeHtml(data.customer.name)}<br>${data.customer.phone ? 'Ph: ' + escapeHtml(data.customer.phone) + '<br>' : ''}</div>
<table><thead><tr><th style="width:36px;">#</th><th>Description / Measurements</th><th style="width:70px;text-align:center;">Qty</th><th style="width:90px;text-align:right;">Rate (₹)</th><th style="width:100px;text-align:right;">Amount (₹)</th></tr></thead><tbody>${itemsRows}</tbody></table>
<div style="display:flex;justify-content:flex-end;"><div style="width:280px;">
<div style="display:flex;justify-content:space-between;margin-bottom:4px;"><span>Subtotal</span><span>₹${Number(data.subtotal).toFixed(2)}</span></div>
${(data.cgst != null && data.cgst > 0) || (data.sgst != null && data.sgst > 0) || (data.igst != null && data.igst > 0) ? `
${data.cgst != null && data.cgst > 0 ? `<div style="display:flex;justify-content:space-between;margin-bottom:4px;font-size:11px;color:#64748b;"><span>CGST</span><span>₹${Number(data.cgst).toFixed(2)}</span></div>` : ''}
${data.sgst != null && data.sgst > 0 ? `<div style="display:flex;justify-content:space-between;margin-bottom:4px;font-size:11px;color:#64748b;"><span>SGST</span><span>₹${Number(data.sgst).toFixed(2)}</span></div>` : ''}
${data.igst != null && data.igst > 0 ? `<div style="display:flex;justify-content:space-between;margin-bottom:4px;font-size:11px;color:#64748b;"><span>IGST</span><span>₹${Number(data.igst).toFixed(2)}</span></div>` : ''}
` : ''}
<div class="total-row" style="display:flex;justify-content:space-between;margin-top:6px;padding-top:6px;border-top:1px solid #e2e8f0;"><span>Total</span><span>₹${Number(data.total).toFixed(2)}</span></div>
${(data.advancePaid != null && data.advancePaid > 0) || (data.amountPaidNow != null && data.amountPaidNow > 0) || (data.pendingAmount != null && data.pendingAmount >= 0) ? `
<div style="margin-top:10px;padding:10px;background:#f8fafc;border-radius:8px;font-size:11px;border:1px solid #e2e8f0;">
<div style="display:flex;justify-content:space-between;margin-bottom:4px;">${data.advancePaid != null && data.advancePaid > 0 ? `<span>Advance paid</span><span>₹${Number(data.advancePaid).toFixed(2)}</span>` : ''}</div>
<div style="display:flex;justify-content:space-between;margin-bottom:4px;">${data.amountPaidNow != null && data.amountPaidNow > 0 ? `<span>Paid now</span><span>₹${Number(data.amountPaidNow).toFixed(2)}</span>` : ''}</div>
<div style="display:flex;justify-content:space-between;font-weight:600;color:#0f172a;margin-top:6px;padding-top:6px;border-top:1px solid #e2e8f0;"><span>Balance due</span><span>₹${Number(data.pendingAmount ?? 0).toFixed(2)}</span></div>
</div>` : ''}
</div></div>
${data.customFooter ? `<div style="margin-top:20px;padding-top:12px;border-top:1px solid #e2e8f0;font-size:10px;color:#64748b;text-align:center;">${escapeHtml(data.customFooter)}</div>` : ''}
</div></body></html>`;
  }
}
