import { Component, OnInit, ViewEncapsulation } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  Firestore,
  collection,
  collectionData,
  doc,
  getDoc,
  getDocs,
  writeBatch,
  addDoc,
  updateDoc
} from '@angular/fire/firestore';
import { Functions, httpsCallable } from '@angular/fire/functions';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ToastService } from '../../../services/toast.service';
import { PurchaseInvoiceService, PurchaseInvoiceData } from '../services/purchase-invoice.service';
import { getGstRate, determineGstSplit, normalizeState } from '../../../utils/gst-slab.util';

type Vendor = {
  id?: string;
  name: string;
  email?: string;
  phone?: string;
  state?: string;
  stateCode?: string;
  gstin?: string;
};

type Agent = {
  id?: string;
  name: string;
  commissionType?: 'percentage' | 'fixed' | 'tiered' | 'category';
  commissionRate?: number;
  fixedAmount?: number;
  tieredRanges?: { min: number; max: number; rate: number }[];
  minTransactionValue?: number;
  maxCommissionCap?: number;
};

type Product = {
  id: string;
  name: string;
  photos?: string[];
  price?: number;
  costPerItem?: number;
  trackInventory?: boolean;
  totalInventory?: number;
  sizes?: { label: string; inventory: number; price?: number }[];
  article?: string | number;
  sku: string; // SKU is mandatory
  useColorVariants?: boolean;
  /** Single color when multiple color variants is OFF (same as product edit page). */
  color?: string;
  colorVariants?: Array<{
    id: string;
    color?: string;
    photos?: string[];
    sizes?: { label: string; inventory: number; price?: number; moq?: number }[];
  }>;
};

/** One row in search: base product, or one color variant */
type ProductPick = {
  key: string;
  productId: string;
  variantId?: string;
  colorName?: string;
  name: string;
  photo?: string;
  article?: string;
  sku: string;
  sizes: { label: string; inventory?: number; price?: number; moq?: number }[];
  costPerItem?: number;
};

type PurchaseLine = {
  productId: string;
  /** Color variant id when product uses useColorVariants */
  variantId?: string;
  colorName?: string;
  productName: string;
  photo?: string;
  unitCost: number;
  sizeQuantities: { label: string; qty: number }[];
  lineTotal: number;
  article?: string;
  skuBase?: string;
};

// Define the flexible LabelItem type
type LabelItem = { 
  sku: string; 
  textTop?: string; 
  textMid?: string; 
  textBottom?: string; 
  price?: number 
};


@Component({
  selector: 'app-add-purchase',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './add-purchase.component.html',
  styleUrls: ['./add-purchase.component.css'],
  encapsulation: ViewEncapsulation.None
})
export class AddPurchaseComponent implements OnInit {
  storeId = '';
  loading = false;

  purchaseId: string | null = null;

  vendors: Vendor[] = [];
  selectedVendorId: string = '';
  agents: Agent[] = [];
  selectedAgentId: string = '';
  calculatedCommission: { amount: number; details: string } = { amount: 0, details: '' };
  invoiceNo = '';
  invoiceDate: string = new Date().toISOString().slice(0, 10);
  expectedDeliveryDate: string = '';
  notes = '';

  products: Product[] = [];
  productSearch = '';
  dropdownOpen = false;

  lines: PurchaseLine[] = [];

  subtotal = 0;
  shippingCharge = 0;
  otherCharge = 0;
  discount = 0;
  grandTotal = 0;

  // GST fields - calculated per line based on price slab
  taxCgst = 0;
  taxSgst = 0;
  taxIgst = 0;
  totalTax = 0;
  
  // Store state for inter-state calculation
  storeState = '';
  storeStateCode = '';
  vendorState = '';
  vendorStateCode = '';

  costingMethod: 'average' | 'replace' = 'average';

  // ===== Label preferences =====
  labelsPerUnit = true; 
  labelFormat: 'small' | 'medium' | 'large' = 'small';
  labelOutput: 'pdf' | 'print' = 'pdf'; 

  // ===== TEMP maintenance tool state (unchanged) =====
  showFixTools = false;
  fixRunning = false;
  fixLog = '';
  fixError = '';

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private firestore: Firestore,
    private toast: ToastService,
    private functions: Functions,
    private purchaseInvoiceService: PurchaseInvoiceService
  ) {}

  ngOnInit(): void {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    if (!slug) { alert('Invalid store ID'); return; }
    this.storeId = slug;

    this.showFixTools = this.route.snapshot.queryParamMap.get('fixInv') === '1';
    this.purchaseId = this.route.snapshot.paramMap.get('id');

    this.loadStoreState();
    this.loadVendors();
    this.loadAgents();
    this.loadProducts();

    if (this.purchaseId) {
      this.loadExistingPurchase(this.purchaseId);
    } else {
      this.recalcTotals();
    }
  }

  // ---------- Utils ----------
  private pickNonEmpty(...vals: any[]): string {
    for (const v of vals) {
      const s = String(v ?? '').trim();
      if (s) return s;
    }
    return '';
  }

  private normalizeArticleFromRow(row: any): string {
    const a = this.pickNonEmpty(
      row?.sku,
      row?.article,
      row?.articleNo, row?.article_no, row?.articleNumber, row?.articleNum,
      row?.article_code, row?.articleCode, row?.art, row?.code,
      row?.itemCode, row?.item_code, row?.productCode, row?.product_code,
      row?.articleId, row?.article_id,
      row?.details?.article, row?.meta?.article, row?.attributes?.article
    );
    return a;
  }

  private hydrateProduct(raw: any): Product {
    const article = this.normalizeArticleFromRow(raw);
    const skuRaw = String(raw?.sku ?? '').trim();
    const sku = skuRaw || article || '';
    const prod: Product = { ...raw, article, sku };
    return prod;
  }

  // ---------- Data loads ----------
  async loadStoreState() {
    try {
      const storeProfileRef = doc(this.firestore, `stores/${this.storeId}/settings/profile`);
      const storeProfileSnap = await getDoc(storeProfileRef);
      if (storeProfileSnap.exists()) {
        const profile = storeProfileSnap.data();
        this.storeState = profile['state'] || '';
        this.storeStateCode = profile['stateCode'] || '';
      }
    } catch (e) {
      console.error('Error loading store state:', e);
    }
  }

  loadVendors() {
    const ref = collection(this.firestore, `stores/${this.storeId}/vendors`);
    collectionData(ref, { idField: 'id' }).subscribe((rows: any[]) => {
      this.vendors = rows as Vendor[];
    });
  }

  async onVendorChange() {
    if (this.selectedVendorId) {
      try {
        const vendorSnap = await getDoc(doc(this.firestore, `stores/${this.storeId}/vendors/${this.selectedVendorId}`));
        if (vendorSnap.exists()) {
          const vendor = vendorSnap.data() as any;
          this.vendorState = vendor['state'] || '';
          this.vendorStateCode = vendor['stateCode'] || '';
          await this.recalcTotals();
        }
      } catch (e) {
        console.error('Error loading vendor state:', e);
      }
    }
  }

  loadAgents() {
    const ref = collection(this.firestore, `stores/${this.storeId}/agents`);
    collectionData(ref, { idField: 'id' }).subscribe((rows: any[]) => {
      this.agents = rows as Agent[];
    });
  }

  loadProducts() {
    const ref = collection(this.firestore, `stores/${this.storeId}/products`);
    collectionData(ref, { idField: 'id' }).subscribe((rows: any[]) => {
      this.products = (rows || []).map((r) => this.hydrateProduct(r)).filter((p) => {
        const hasSku = !!String(p.sku || '').trim();
        const hasArticle = !!String(p.article || '').trim();
        const hasColors = Array.isArray(p.colorVariants) && p.colorVariants.length > 0;
        return hasSku || hasArticle || hasColors;
      });
    });
  }

  async loadExistingPurchase(id: string) {
    try {
      this.loading = true;
      const pRef = doc(this.firestore, `stores/${this.storeId}/purchases/${id}`);
      const snap = await getDoc(pRef);
      if (!snap.exists()) {
        this.toast.show('Purchase not found', 'error');
        this.router.navigate([`/stores/${this.storeId}/purchase`]);
        return;
      }
      const data: any = snap.data();

      this.selectedVendorId = data.vendorId || '';
      this.selectedAgentId = data.agentId || '';
      this.invoiceNo = data.invoiceNo || '';
      
      // Recalculate commission if agent is selected
      if (this.selectedAgentId) {
        await this.recalcTotals();
      }
      const invDate = data.invoiceDate?.toDate ? data.invoiceDate.toDate() : (data.invoiceDate || new Date());
      this.invoiceDate = new Date(invDate).toISOString().slice(0, 10);
      const expDate = data.expectedDeliveryDate?.toDate
        ? data.expectedDeliveryDate.toDate()
        : (data.expectedDeliveryDate || data.deliveryDate || null);
      this.expectedDeliveryDate = expDate ? new Date(expDate).toISOString().slice(0, 10) : '';
      this.notes = data.notes || '';
      this.costingMethod = (data.costingMethod as any) || 'average';

      this.shippingCharge = Number(data?.charges?.shipping || 0);
      this.otherCharge   = Number(data?.charges?.other || 0);
      this.discount      = Number(data?.charges?.discount || 0);

      // Load existing tax data if available
      if (data.tax) {
        this.taxCgst = Number(data.tax.cgst || 0);
        this.taxSgst = Number(data.tax.sgst || 0);
        this.taxIgst = Number(data.tax.igst || 0);
        this.totalTax = Number(data.tax.total || 0);
      }

      // Load vendor state for tax calculation
      if (this.selectedVendorId) {
        await this.onVendorChange();
      }

      const items = Array.isArray(data.items) ? data.items : [];
      this.lines = items.map((it: any) => {
        const sizeQs = Array.isArray(it.sizeQuantities) ? it.sizeQuantities : [];
        const sumQty = sizeQs.reduce((a: number, b: any) => a + (Number(b?.qty) || 0), 0);
        const unitCost = Number(it.unitCost || 0);
        const skuBase  = it.sku;
        return {
          productId: it.productId,
          variantId: it.variantId || undefined,
          colorName: it.colorName || undefined,
          productName: it.productName,
          photo: it.photo || '',
          unitCost,
          sizeQuantities: sizeQs.map((s: any) => ({ label: s.label, qty: Number(s.qty || 0) })),
          lineTotal: unitCost * sumQty,
          article: this.pickNonEmpty(it.article),
          skuBase
        } as PurchaseLine;
      });

      this.recalcTotals();
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to load purchase', 'error');
    } finally {
      this.loading = false;
    }
  }

  // ---------- Product search / add ----------
  onSearchChange() { this.dropdownOpen = !!this.productSearch?.trim(); }
  private toText(v: any): string { return String(v ?? '').toLowerCase(); }

  filteredProducts(): Product[] {
    const q = this.toText(this.productSearch).trim();
    if (!q) return [];
    const results = this.products.filter((p) => this.productMatchesSearch(p, q));
    results.sort((a, b) => {
      const aExact = this.toText(a.sku) === q ? 1 : 0;
      const bExact = this.toText(b.sku) === q ? 1 : 0;
      if (bExact !== aExact) return bExact - aExact;
      const aStarts = (this.toText(a.name).startsWith(q) ? 1 : 0) + (this.toText(a.article).startsWith(q) ? 1 : 0);
      const bStarts = (this.toText(b.name).startsWith(q) ? 1 : 0) + (this.toText(b.article).startsWith(q) ? 1 : 0);
      return bStarts - aStarts;
    });
    return results;
  }

  displayProducts(): Product[] {
    return this.filteredProducts().slice(0, 12);
  }

  private productMatchesSearch(p: Product, q: string): boolean {
    if (
      this.toText(p.name).includes(q) ||
      this.toText(p.article).includes(q) ||
      this.toText(p.sku).includes(q)
    ) {
      return true;
    }
    const raw = p as Product;
    if (Array.isArray(raw.colorVariants)) {
      return raw.colorVariants.some((cv) => this.toText(cv.color).includes(q));
    }
    return false;
  }

  /** Search dropdown: one entry per color when product has color variants */
  filteredProductPicks(): ProductPick[] {
    const q = this.toText(this.productSearch).trim();
    if (!q) return [];
    const results = this.products.filter((p) => this.productMatchesSearch(p, q));
    results.sort((a, b) => {
      const aExact = this.toText(a.sku) === q ? 1 : 0;
      const bExact = this.toText(b.sku) === q ? 1 : 0;
      if (bExact !== aExact) return bExact - aExact;
      const aStarts = (this.toText(a.name).startsWith(q) ? 1 : 0) + (this.toText(a.article).startsWith(q) ? 1 : 0);
      const bStarts = (this.toText(b.name).startsWith(q) ? 1 : 0) + (this.toText(b.article).startsWith(q) ? 1 : 0);
      return bStarts - aStarts;
    });

    const out: ProductPick[] = [];
    for (const p of results) {
      const raw = p as Product;
      const baseSku = this.pickNonEmpty(p.sku, p.article, p.id ? String(p.id) : '');
      if (Array.isArray(raw.colorVariants) && raw.colorVariants.length > 0) {
        raw.colorVariants.forEach((cv, idx) => {
          const vid = String(cv.id || '').trim() || `cv-${idx}`;
          const cname = (cv.color || '').trim() || 'Color';
          out.push({
            key: `${p.id}::${vid}`,
            productId: p.id,
            variantId: vid,
            colorName: cname,
            name: `${p.name} — ${cname}`,
            photo: (cv.photos && cv.photos[0]) || p.photos?.[0],
            article: this.pickNonEmpty(p.article),
            sku: baseSku,
            sizes: Array.isArray(cv.sizes) ? cv.sizes : [],
            costPerItem: Number(p.costPerItem || 0)
          });
        });
      } else {
        const singleColor = String((p as Product).color || '').trim();
        out.push({
          key: p.id,
          productId: p.id,
          name: p.name,
          photo: p.photos?.[0],
          article: this.pickNonEmpty(p.article),
          sku: baseSku,
          sizes: p.sizes || [],
          costPerItem: Number(p.costPerItem || 0),
          colorName: singleColor || undefined
        });
      }
    }
    return out;
  }

  displayProductPicks(): ProductPick[] {
    return this.filteredProductPicks().slice(0, 12);
  }

  selectProductPick(pick: ProductPick) {
    this.dropdownOpen = false;
    this.productSearch = '';

    const skuForLine = this.pickNonEmpty(pick.sku, pick.article);
    if (!skuForLine) {
      this.toast.show('Error: Selected product is missing SKU or article number.', 'error');
      return;
    }

    if (
      this.lines.some(
        l => l.productId === pick.productId && (l.variantId || '') === (pick.variantId || '')
      )
    ) {
      return;
    }

    const sizeQuantities = (pick.sizes || []).map(s => ({ label: s.label, qty: 0 }));
    if (sizeQuantities.length === 0) sizeQuantities.push({ label: 'FS', qty: 0 });

    const line: PurchaseLine = {
      productId: pick.productId,
      variantId: pick.variantId,
      colorName: pick.colorName,
      productName: pick.name,
      photo: pick.photo,
      unitCost: Number(pick.costPerItem || 0),
      sizeQuantities,
      lineTotal: 0,
      article: this.pickNonEmpty(pick.article),
      skuBase: skuForLine
    };
    this.lines.push(line);
    this.recalcLine(line);
  }

  removeLine(line: PurchaseLine) {
    this.lines = this.lines.filter(l => l !== line);
    this.recalcTotals();
  }

  // ---------- Calculations ----------
  sumQty(line: PurchaseLine): number {
    return line.sizeQuantities.reduce((a, b) => a + (Number(b.qty) || 0), 0);
  }

  recalcLine(line: PurchaseLine) {
    const qty = this.sumQty(line);
    line.lineTotal = (Number(line.unitCost) || 0) * qty;
    this.recalcTotals();
  }

  async recalcTotals() {
    this.subtotal = this.lines.reduce((sum, l) => sum + (Number(l.lineTotal) || 0), 0);
    const ship = Number(this.shippingCharge) || 0;
    const other = Number(this.otherCharge) || 0;
    const disc = Number(this.discount) || 0;
    
    // Calculate GST per line item based on unit price slab
    let totalCgst = 0;
    let totalSgst = 0;
    let totalIgst = 0;
    
    // Determine if inter-state or intra-state
    const gstSplitType = determineGstSplit(this.storeState, this.vendorState);
    const isIntraState = gstSplitType === 'intrastate';
    
    for (const line of this.lines) {
      const unitCost = Number(line.unitCost) || 0;
      const lineTotal = Number(line.lineTotal) || 0;
      
      if (lineTotal > 0 && unitCost > 0) {
        // Get GST rate based on unit price (5% if < 2500, 18% if >= 2500)
        const gstRate = getGstRate(unitCost, 1);
        const lineGst = lineTotal * gstRate;
        
        if (isIntraState) {
          // Intra-state: Split into CGST and SGST (50-50)
          const halfTax = lineGst / 2;
          const adjustment = lineGst - (halfTax * 2); // Handle rounding
          totalCgst += halfTax + adjustment;
          totalSgst += halfTax;
        } else {
          // Inter-state: Use IGST
          totalIgst += lineGst;
        }
      }
    }
    
    // Apply GST on shipping, other charges, and discount if needed
    // Using a default 18% for charges (as they don't have unit prices)
    const chargesTotal = ship + other - disc;
    if (chargesTotal > 0) {
      const chargesGst = chargesTotal * 0.18; // 18% on charges
      
      if (isIntraState) {
        const halfTax = chargesGst / 2;
        const adjustment = chargesGst - (halfTax * 2);
        totalCgst += halfTax + adjustment;
        totalSgst += halfTax;
      } else {
        totalIgst += chargesGst;
      }
    }
    
    // Round and set final values
    this.taxCgst = this.round2(totalCgst);
    this.taxSgst = this.round2(totalSgst);
    this.taxIgst = this.round2(totalIgst);
    this.totalTax = this.round2(totalCgst + totalSgst + totalIgst);
    
    const taxableAmount = this.subtotal + ship + other - disc;
    this.grandTotal = Math.max(taxableAmount + this.totalTax, 0);
    
    // Recalculate commission if agent is selected
    if (this.selectedAgentId && this.grandTotal > 0) {
      this.calculatedCommission = await this.calculateCommission(this.selectedAgentId, this.grandTotal);
    } else {
      this.calculatedCommission = { amount: 0, details: '' };
    }
  }
  
  private round2(num: number): number {
    return Math.round(num * 100) / 100;
  }

  async onAgentChange() {
    if (this.selectedAgentId && this.grandTotal > 0) {
      this.calculatedCommission = await this.calculateCommission(this.selectedAgentId, this.grandTotal);
    } else {
      this.calculatedCommission = { amount: 0, details: '' };
    }
  }

  // Calculate commission based on agent's commission type
  async calculateCommission(agentId: string, transactionValue: number): Promise<{ amount: number; details: string }> {
    if (!agentId || transactionValue <= 0) {
      return { amount: 0, details: '' };
    }

    try {
      const agentSnap = await getDoc(doc(this.firestore, `stores/${this.storeId}/agents/${agentId}`));
      if (!agentSnap.exists()) {
        return { amount: 0, details: 'Agent not found' };
      }

      const agent = agentSnap.data() as any;
      const commissionType = agent.commissionType || 'percentage';
      let commissionAmount = 0;
      let details = '';

      // Check minimum transaction value
      if (agent.minTransactionValue && transactionValue < agent.minTransactionValue) {
        return { amount: 0, details: `Below minimum (₹${agent.minTransactionValue})` };
      }

      // Calculate based on commission type
      if (commissionType === 'percentage') {
        const rate = Number(agent.commissionRate || 0);
        commissionAmount = (transactionValue * rate) / 100;
        details = `${rate}% of ₹${transactionValue.toLocaleString('en-IN')}`;
      } else if (commissionType === 'fixed') {
        commissionAmount = Number(agent.fixedAmount || 0);
        details = `Fixed: ₹${commissionAmount.toLocaleString('en-IN')}`;
      } else if (commissionType === 'tiered') {
        const tiers = agent.tieredRanges || [];
        if (tiers.length === 0) {
          return { amount: 0, details: 'No tiers configured' };
        }
        
        const sortedTiers = [...tiers].sort((a, b) => a.min - b.min);
        let matchingTier = null;
        
        for (const tier of sortedTiers) {
          if (transactionValue >= tier.min && transactionValue <= tier.max) {
            matchingTier = tier;
            break;
          }
        }
        
        if (!matchingTier) {
          for (let i = sortedTiers.length - 1; i >= 0; i--) {
            if (transactionValue > sortedTiers[i].max) {
              matchingTier = sortedTiers[i];
              break;
            }
          }
        }
        
        if (matchingTier) {
          const rate = Number(matchingTier.rate || 0);
          commissionAmount = (transactionValue * rate) / 100;
          details = `Tiered: ${rate}% (₹${matchingTier.min.toLocaleString('en-IN')}-₹${matchingTier.max.toLocaleString('en-IN')})`;
        } else {
          return { amount: 0, details: 'No matching tier' };
        }
      } else if (commissionType === 'category') {
        const rate = Number(agent.commissionRate || 0);
        commissionAmount = (transactionValue * rate) / 100;
        details = `Category: ${rate}%`;
      }

      // Apply maximum commission cap if set
      if (agent.maxCommissionCap && agent.maxCommissionCap > 0 && commissionAmount > agent.maxCommissionCap) {
        commissionAmount = agent.maxCommissionCap;
        details += ` (Capped)`;
      }

      return { 
        amount: Math.round(commissionAmount * 100) / 100,
        details 
      };
    } catch (e) {
      console.error('Error calculating commission:', e);
      return { amount: 0, details: 'Error' };
    }
  }

  // ---------- Save (Inventory Logic Implemented) ----------
  async savePurchase() {
    if (!this.selectedVendorId) { this.toast.show('Please select a vendor', 'error'); return; }
    if (this.lines.length === 0) { this.toast.show('Please add at least one product', 'error'); return; }
    const atLeastOneQty = this.lines.some(l => this.sumQty(l) > 0);
    if (!atLeastOneQty) { this.toast.show('Please enter quantities for at least one line', 'error'); return; }

    this.loading = true;
    try {
      const vendorSnap = await getDoc(doc(this.firestore, `stores/${this.storeId}/vendors/${this.selectedVendorId}`));
      const vendor = vendorSnap.exists() ? (vendorSnap.data() as Vendor) : { name: 'Unknown' as any };

      // Get vendor GSTIN for GST reporting (GSTR-2A)
      const vendorGstin = (vendor as any)?.gstin || '';
      const vendorState = (vendor as any)?.state || '';
      const vendorStateCode = (vendor as any)?.stateCode || '';

      // Get agent name if selected
      let agentName = '';
      let commissionAmount = 0;
      let commissionDetails = '';
      let agentCommissionType = 'percentage';
      
      if (this.selectedAgentId) {
        const agentSnap = await getDoc(doc(this.firestore, `stores/${this.storeId}/agents/${this.selectedAgentId}`));
        if (agentSnap.exists()) {
          const agent = agentSnap.data() as any;
          agentName = agent.name || '';
          agentCommissionType = agent.commissionType || 'percentage';
          
          // Calculate commission
          const commission = await this.calculateCommission(this.selectedAgentId, this.grandTotal);
          commissionAmount = commission.amount;
          commissionDetails = commission.details;
        }
      }

      const payload: any = {
        vendorId: this.selectedVendorId,
        vendorName: (vendor as any)?.name || '',
        vendorEmail: (vendor as any)?.email || '', // Store vendor email for email functionality
        agentId: this.selectedAgentId || '',
        agentName: agentName,
        commissionAmount: commissionAmount,
        commissionDetails: commissionDetails,
        invoiceNo: this.invoiceNo,
        invoiceDate: this.invoiceDate ? new Date(this.invoiceDate) : new Date(),
        expectedDeliveryDate: this.expectedDeliveryDate ? new Date(this.expectedDeliveryDate) : null,
        notes: this.notes || '',
        costingMethod: this.costingMethod,
        items: this.lines.map(l => ({
          productId: l.productId,
          variantId: l.variantId || '',
          colorName: l.colorName || '',
          productName: l.productName,
          // Use skuBase which is now strictly set to the product's SKU
          sku: this.pickNonEmpty(l.skuBase), 
          photo: l.photo || '',
          unitCost: Number(l.unitCost || 0),
          sizeQuantities: l.sizeQuantities.map(sq => ({ label: sq.label, qty: Number(sq.qty || 0) })),
          lineTotal: Number(l.lineTotal || 0),
          article: this.pickNonEmpty(l.article)
        })),
        charges: {
          shipping: Number(this.shippingCharge || 0),
          other: Number(this.otherCharge || 0),
          discount: Number(this.discount || 0)
        },
        subtotal: Number(this.subtotal || 0),
        tax: {
          cgst: this.round2(this.taxCgst),
          sgst: this.round2(this.taxSgst),
          igst: this.round2(this.taxIgst),
          total: this.round2(this.totalTax)
        },
        total: Number(this.grandTotal || 0),
      };

      // New purchases start in 'pending' status. GRN will later mark as received/completed.
      if (!this.purchaseId) {
        payload.status = 'pending';
      }

      // Add vendor GSTIN if available (required for GSTR-2A reporting)
      if (vendorGstin) {
        payload.vendorGstin = vendorGstin;
        // FIX: Set itcEligible = true for registered suppliers (with GSTIN)
        // By default, purchases from registered suppliers are ITC eligible
        payload.itcEligible = true;
      } else {
        // Unregistered suppliers - no ITC
        payload.itcEligible = false;
      }
      
      // Add vendor state info for GST tracking
      if (vendorState) {
        payload.vendorState = vendorState;
      }
      if (vendorStateCode) {
        payload.vendorStateCode = vendorStateCode;
      }

      if (this.purchaseId) {
        const pRef = doc(this.firestore, `stores/${this.storeId}/purchases/${this.purchaseId}`);
        await updateDoc(pRef, { ...payload, updatedAt: new Date() });
        this.toast.show('Purchase updated (pending GRN)', 'success');
      } else {
        const purchaseCol = collection(this.firestore, `stores/${this.storeId}/purchases`);
        const purchaseRef = await addDoc(purchaseCol, { ...payload, createdAt: new Date() });

        // Create commission record and update agent stats if agent is selected
        if (this.selectedAgentId && commissionAmount > 0) {
          // Create commission record
          const commissionCol = collection(this.firestore, `stores/${this.storeId}/commissions`);
          await addDoc(commissionCol, {
            agentId: this.selectedAgentId,
            agentName: agentName,
            transactionId: purchaseRef.id,
            transactionType: 'purchase',
            transactionValue: this.grandTotal,
            commissionAmount: commissionAmount,
            commissionType: agentCommissionType,
            commissionDetails: commissionDetails,
            status: 'pending',
            transactionDate: payload.invoiceDate,
            commissionDate: new Date(),
            createdAt: new Date()
          });

          // Update agent's total sales and commission earned
          const agentRef = doc(this.firestore, `stores/${this.storeId}/agents/${this.selectedAgentId}`);
          const agentSnap = await getDoc(agentRef);
          if (agentSnap.exists()) {
            const agentData = agentSnap.data() as any;
            const currentSales = Number(agentData['totalSales'] || 0);
            const currentCommission = Number(agentData['totalCommissionEarned'] || 0);
            
            await updateDoc(agentRef, {
              totalSales: currentSales + this.grandTotal,
              totalCommissionEarned: currentCommission + commissionAmount,
              updatedAt: new Date()
            });
          }

          this.toast.show(`Purchase saved (pending GRN). Agent commission: ₹${commissionAmount.toLocaleString('en-IN')} (${commissionDetails})`, 'success');
        } else {
          this.toast.show('Purchase saved (pending GRN)', 'success');
        }
      }

      this.router.navigate([`/stores/${this.storeId}/purchase`]);
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to save purchase', 'error');
    } finally {
      this.loading = false;
    }
  }

  private async handleLabelsAfterSave(payload: any) {
    const labelItems = this.buildLabelItemsFromPayload(payload);
    if (!labelItems.length) return;

    if (this.labelOutput === 'pdf') {
      await this.downloadLabelPDF(labelItems, {
        vendor: payload.vendorName,
        invoiceNo: payload.invoiceNo,
        date: payload.invoiceDate
      });
    } else {
      this.openLabelPrintWindow(labelItems, {
        vendor: payload.vendorName,
        invoiceNo: payload.invoiceNo,
        date: payload.invoiceDate
      });
    }
  }

  // ---------- Labels: build items (CORRECTED SKU PRIORITIZATION) ----------
  private buildLabelItemsFromPayload(payload: any): LabelItem[] {
    const items: LabelItem[] = [];
    
    for (const it of payload.items || []) {
      // Base SKU comes from the payload item's 'sku' field, which is guaranteed to be the product SKU
      const baseSku = it.sku;
      const unitPrice = Number(it.unitCost) || 0;
      
      for (const sq of it.sizeQuantities || []) {
        const count = Math.max(Number(sq.qty || 0), 0);
        
        // Final SKU/Barcode text is base SKU + Size Label
        const sizeComponent = (sq.label === 'FS' || sq.label === 'Free Size' || sq.label === '') ? '' : sq.label;
        const skuFull = [baseSku, sizeComponent].filter(Boolean).join('-');
        
        const one: LabelItem = {
          sku: skuFull,
          textTop: undefined,
          textMid: undefined,
          textBottom: skuFull, // Use final SKU for display
          price: unitPrice > 0 ? unitPrice : undefined
        };

        if (this.labelsPerUnit) {
          for (let i = 0; i < count; i++) items.push({ ...one });
        } else {
          items.push({ ...one }); 
        }
      }
    }
    return items;
  }

  // ---------- Labels: PRINT (existing window approach) ----------
  private openLabelPrintWindow(labelItems: LabelItem[], meta: { vendor: string; invoiceNo?: string; date?: Date }) {
    const w = window.open('', '_blank', 'noopener,noreferrer,width=1080,height=800');
    if (!w) return;

    const sizeCSS = this.labelFormat === 'large'
      ? { w: 62, h: 38, fontTop: 10.5, fontMid: 9.5, fontBot: 9 }
      : this.labelFormat === 'medium'
      ? { w: 50, h: 30, fontTop: 10, fontMid: 9, fontBot: 8.5 }
      : { w: 38, h: 21, fontTop: 9, fontMid: 8.5, fontBot: 8 };

    const mm = (n: number) => Math.round(n * 3.78);

    const styles = `
      <style>
        @page { margin: 6mm; }
        body { font-family: ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, 'Helvetica Neue', Arial, 'Noto Sans', 'Apple Color Emoji','Segoe UI Emoji', 'Segoe UI Symbol'; }
        .meta { font-size: 11px; color: #374151; margin-bottom: 10px; }
        .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(${mm(sizeCSS.w)}px, 1fr)); gap: 8px; }
        .label { width: ${mm(sizeCSS.w)}px; height: ${mm(sizeCSS.h)}px; border: 1px solid #e5e7eb; border-radius: 6px; padding: 6px 6px 4px; display: flex; flex-direction: column; justify-content: space-between; box-sizing: border-box; }
        .t1 { font-size: ${sizeCSS.fontTop}px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; height: 0; visibility: hidden; } 
        .row2 { display:none; }
        .barcode-wrap { display: flex; justify-content: center; align-items: center; flex-grow: 1; padding: 2px 0; }
        .barcode { width: 100%; height: 100%; }
        .bot { font-size: ${sizeCSS.fontBot}px; color:#6b7280; display:flex; justify-content:center; align-items:flex-end; }
        .sku { font-weight: 600; color:#111827; }
        @media print { .meta { display:none; } .label { border: 0; } body { margin: 0; } }
      </style>
    `;

    const head = `
      <head>
        <meta charset="utf-8">
        <title>Inventory Labels</title>
        ${styles}
        <script src="https://cdn.jsdelivr.net/npm/jsbarcode@3.11.6/dist/JsBarcode.all.min.js"></script>
      </head>
    `;

    const labelHtml = labelItems.map((it, i) => {
      const elId = `bc_${i}`;
      return `
        <div class="label">
          <div class="t1" title="${this.escape(it.textTop)}">${this.escape(it.textTop)}</div>
          <div class="row2"></div>
          <div class="barcode-wrap"><svg id="${elId}" class="barcode"></svg></div>
          <div class="bot"><span class="sku">${this.escape(it.sku)}</span></div>
        </div>
      `;
    }).join('');

    const body = `
      <body>
        <div class="grid">${labelHtml}</div>
        <script>
          (function init() {
            function draw() {
              var items = ${JSON.stringify(labelItems.map(l => l.sku))};
              for (var i = 0; i < items.length; i++) {
                var id = 'bc_' + i;
                var el = document.getElementById(id);
                if (!el) continue;
                try { 
                  JsBarcode(el, items[i], { format:"CODE128", width:1.3, height: 60, displayValue:false, margin:0, textMargin:0 }); 
                } catch(e) { console.error("Barcode fail:", e); }
              }
              setTimeout(function(){ window.print(); }, 250);
            }
            if (window.JsBarcode) { draw(); } else { window.addEventListener('load', draw); }
          })();
        </script>
      </body>
    `;

    w.document.open();
    w.document.write(`<html>${head}${body}</html>`);
    w.document.close();
  }

  // ---------- Labels: PDF DOWNLOAD ----------
  private async downloadLabelPDF(
    labelItems: LabelItem[],
    meta: { vendor: string; invoiceNo?: string; date?: Date }
  ) {
    await this.ensureLib('JsBarcode', 'https://cdn.jsdelivr.net/npm/jsbarcode@3.11.6/dist/JsBarcode.all.min.js');
    await this.ensureLib('jspdf', 'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js');

    // @ts-ignore
    const { jsPDF } = (window as any).jspdf;
    const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });

    const label = this.labelFormat === 'large'
      ? { w: 62, h: 38, fBot: 7.8, barH: 26 }
      : this.labelFormat === 'medium'
      ? { w: 50, h: 30, fBot: 7.6, barH: 20 }
      : { w: 38, h: 21, fBot: 7, barH: 12 };

    const page = { w: 210, h: 297, margin: 6, gap: 3 };
    const innerW = page.w - page.margin * 2;
    const cols = Math.max(1, Math.floor((innerW + page.gap) / (label.w + page.gap)));
    const xStart = page.margin;
    let x = xStart, y = page.margin; 

    const canvas = document.createElement('canvas');

    const skuRowY = label.h - 5.5;
    const priceRowY = label.h - 2;
    const barcodeAreaHeight = skuRowY - 1; 
    const barcodeDrawHeight = Math.min(label.barH, barcodeAreaHeight * 0.9);

    let col = 0;
    for (let i = 0; i < labelItems.length; i++) {
      if (y + label.h + page.margin > page.h) {
        doc.addPage();
        y = page.margin; 
        x = xStart; col = 0;
      }

      const it = labelItems[i];
      doc.setDrawColor(225); doc.setLineWidth(0.2);
      doc.roundedRect(x, y, label.w, label.h, 2, 2);

      // --- Barcode ---
      try {
        const barcodeText = it.sku || 'N/A';
        const imgWidth = label.w - 4; 
        
        (window as any).JsBarcode(canvas, barcodeText, { 
          format: 'CODE128', 
          displayValue: false,
          width: 1.3,
          height: barcodeDrawHeight,
          margin: 0,
          textMargin: 0 
        }); 
        
        const data = canvas.toDataURL('image/png');
        
        const barcodeYCenter = y + (barcodeAreaHeight / 2);
        
        doc.addImage(data, 'PNG', x + 2, barcodeYCenter - barcodeDrawHeight / 2, imgWidth, barcodeDrawHeight, undefined, 'FAST');
      } catch (error) {
         console.warn(`Barcode failed for SKU ${it.sku}:`, error);
      }

      // --- SKU Text (Bottom Row) ---
      doc.setFontSize(label.fBot); doc.setFont('helvetica', 'bold'); doc.setTextColor(20);
      const skuTxt = it.sku || '';
      const skuTxtWidth = doc.getTextWidth(skuTxt);
      const skuXCenter = x + (label.w / 2) - (skuTxtWidth / 2);
      doc.text(skuTxt, skuXCenter, y + skuRowY);

      // --- Price Text (just below SKU) ---
      const priceNum = typeof it.price === 'number' ? it.price : undefined;
      if (priceNum !== undefined && !Number.isNaN(priceNum) && priceNum > 0) {
        const priceTxt = `₹${priceNum.toFixed(2)}`;
        doc.setFontSize(label.fBot - 1);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(55);
        const priceTxtWidth = doc.getTextWidth(priceTxt);
        const priceXCenter = x + (label.w / 2) - (priceTxtWidth / 2);
        doc.text(priceTxt, priceXCenter, y + priceRowY);
      }

      // Advance grid
      col++;
      if (col >= cols) {
        col = 0; x = xStart; y += label.h + page.gap;
      } else {
        x += label.w + page.gap;
      }
    }

    const fname = `labels_${new Date().toISOString().slice(0,10)}_sku_only.pdf`;
    doc.save(fname);
  }

  // Fit long text to width: truncate with ellipsis if needed
  private fitText(doc: any, text: string, maxWidth: number, fontSize: number): string {
    if (!text) return '';
    let t = text;
    while (doc.getTextWidth(t) > maxWidth) {
      if (t.length <= 1) break;
      t = t.slice(0, -2) + '…';
    }
    return t;
  }

  // Dynamically load external libs once
  private ensureLib(globalName: string, src: string): Promise<void> {
    return new Promise((resolve, reject) => {
      // @ts-ignore
      if ((window as any)[globalName]) return resolve();
      const s = document.createElement('script');
      s.src = src;
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error(`Failed to load ${src}`));
      document.head.appendChild(s);
    });
  }

  private escape(s: any) {
    return String(s ?? '')
      .replace(/&/g,'&amp;')
      .replace(/</g,'&lt;')
      .replace(/>/g,'&gt;')
      .replace(/"/g,'&quot;');
  }


  private prevProductCount = 0;

rememberProductCount() {
  this.prevProductCount = this.products?.length || 0;
}

private refreshProductsIfChanged() {
  const currentCount = this.products?.length || 0;
  if (currentCount <= this.prevProductCount) {
    this.loadProducts(); // re-fetch
  }
}


  closeSearchDropdownLater() { setTimeout(() => { this.dropdownOpen = false; }, 150); }

  // ===== TEMP tool (unchanged; your existing method body can stay) =====
  async runRebuildInventoryReplace() { /* ... keep your existing implementation ... */ }

  // ================= Automatic Email Send After Purchase =================
  private async sendPurchaseInvoiceEmail(payload: any, purchaseId: string, vendor: Vendor) {
    const vendorEmail = (vendor as any)?.email || '';
    if (!vendorEmail) {
      // No email configured, skip silently
      return;
    }

    try {
      // Load store profile
      const storeProfileRef = doc(this.firestore, `stores/${this.storeId}/settings/profile`);
      const storeProfileSnap = await getDoc(storeProfileRef);
      const storeProfile = storeProfileSnap.exists() ? storeProfileSnap.data() : {};

      // Prepare invoice items
      const invoiceItems = (payload.items || []).flatMap((item: any) => {
        if (item.sizeQuantities && item.sizeQuantities.length > 0) {
          return item.sizeQuantities.map((sq: any) => ({
            name: item.productName,
            sku: item.sku || '',
            size: sq.label,
            quantity: Number(sq.qty) || 0,
            unitPrice: Number(item.unitCost) || 0,
            total: (Number(sq.qty) || 0) * (Number(item.unitCost) || 0)
          }));
        } else {
          return [{
            name: item.productName,
            sku: item.sku || '',
            size: '',
            quantity: 1,
            unitPrice: Number(item.unitCost) || 0,
            total: Number(item.lineTotal) || 0
          }];
        }
      });

      // Prepare invoice data
      const invoiceDate = payload.invoiceDate instanceof Date ? payload.invoiceDate : new Date(payload.invoiceDate || Date.now());
      const deliveryDate =
        payload.expectedDeliveryDate instanceof Date
          ? payload.expectedDeliveryDate
          : (payload.expectedDeliveryDate ? new Date(payload.expectedDeliveryDate) : null);
      const invoiceData: PurchaseInvoiceData = {
        purchaseId: purchaseId,
        invoiceNo: payload.invoiceNo || purchaseId,
        invoiceDate: invoiceDate,
        deliveryDate: deliveryDate || undefined,
        vendor: {
          name: (vendor as any)?.name || payload.vendorName,
          phone: (vendor as any)?.phone || '',
          email: vendorEmail,
          address: (vendor as any)?.address || '',
          gstin: (vendor as any)?.gstin || ''
        },
        agent: payload.agentName ? { name: payload.agentName } : undefined,
        items: invoiceItems,
        subtotal: Number(payload.subtotal || 0),
        shipping: Number(payload.charges?.shipping || 0),
        other: Number(payload.charges?.other || 0),
        discount: Number(payload.charges?.discount || 0),
        total: Number(payload.total || 0),
        storeName: (storeProfile as any)?.brandName || (storeProfile as any)?.companyName || 'Store',
        storeAddress: (storeProfile as any)?.address || '',
        storePhone: (storeProfile as any)?.contactNo || '',
        storeEmail: (storeProfile as any)?.email || '',
        storeGstin: (storeProfile as any)?.gstNo || '',
        storeState: (storeProfile as any)?.state || '',
        storeStateCode: (storeProfile as any)?.stateCode || ''
      };

      // Generate invoice PDF as blob
      const pdfBlob = await this.purchaseInvoiceService.generatePurchaseInvoiceBlob(invoiceData, this.storeId);

      // Convert PDF blob to base64
      const pdfBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => {
          const base64String = (reader.result as string).split(',')[1];
          resolve(base64String);
        };
        reader.onerror = reject;
        reader.readAsDataURL(pdfBlob);
      });

      // Prepare email subject and body
      const vendorName = (vendor as any)?.name || payload.vendorName;
      const invoiceNo = payload.invoiceNo || purchaseId;
      const storeName = (storeProfile as any)?.brandName || (storeProfile as any)?.companyName || 'Store';
      
      const emailSubject = `Purchase Invoice - ${invoiceNo} - ${storeName}`;
      const emailBody = `Hello ${vendorName},\n\nPlease find attached the Purchase Invoice for Invoice #${invoiceNo}.\n\nPurchase Details:\n- Invoice Number: ${invoiceNo}\n- Invoice Date: ${invoiceDate.toLocaleDateString()}\n${deliveryDate ? `- Delivery Date: ${deliveryDate.toLocaleDateString()}\n` : ''}- Total Amount: ₹${invoiceData.total.toFixed(2)}\n${payload.agentName ? `- Agent: ${payload.agentName}\n` : ''}\nThank you for your business!\n\nBest regards,\n${storeName}`;

      // Call Firebase Function to send email
      const sendEmailFunction = httpsCallable(this.functions, 'sendInvoiceEmail');
      const result = await sendEmailFunction({
        storeId: this.storeId,
        customerEmail: vendorEmail,
        subject: emailSubject,
        body: emailBody,
        pdfBase64: pdfBase64,
        fileName: `Purchase-Invoice-${invoiceNo}.pdf`
      });

      if (result.data && (result.data as any).success) {
        this.toast.show(`✅ Purchase Invoice sent to ${vendorEmail}!`, 'success');
      }
    } catch (error: any) {
      // Don't show error to user - email sending failure shouldn't block purchase save
      console.error('Error sending purchase invoice email:', error);
      // Silently fail - purchase is already saved
    }
  }
}