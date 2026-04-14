import { Component, OnInit, OnChanges, SimpleChanges, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import {
  Firestore,
  collection,
  getDocs,
  addDoc,
  doc,
  getDoc,
  updateDoc,
  Timestamp,
} from '@angular/fire/firestore';
import { ToastService } from '../../services/toast.service';
import { computeMaterialCostPerPieceFromSampleRows } from './sample-costing.util';

function roundMoney(n: number): number {
  return Math.round(n * 100) / 100;
}

interface SizeQtyRow {
  sizeLabel: string;
  quantity: number;
}

interface OrderStyle {
  sampleId: string;
  styleNo: string;
  sampleName: string;
  image: string;
  buyer: string;
  colours: string;
  uom: string;
  sizeBreakdown: SizeQtyRow[];
  totalQty: number;
  /** Snapshot from Sample Cost Sheet (fabric/trim/accessories BOM) */
  fabricCostPerPiece: number;
  trimCostPerPiece: number;
  accessoriesCostPerPiece: number;
  materialCostPerPiece: number;
}

interface ApprovedSample {
  id: string;
  styleNo: string;
  sampleName: string;
  image: string;
  buyer: string;
  colours: string;
  sizeBreakdown: SizeQtyRow[];
  fabricCostPerPiece: number;
  trimCostPerPiece: number;
  accessoriesCostPerPiece: number;
  materialCostPerPiece: number;
}

@Component({
  selector: 'app-sales-order-create',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './sales-order-create.component.html',
  styleUrls: ['./sales-order-create.component.css'],
})
export class SalesOrderCreateComponent implements OnInit, OnChanges {
  @Input() storeIdInput = '';
  @Input() isModal = false;
  @Input() mode: 'create' | 'view' | 'edit' = 'create';
  @Input() orderIdInput: string | null = null;
  @Output() closeModal = new EventEmitter<void>();
  @Output() saved = new EventEmitter<void>();

  storeId = '';
  orderId: string | null = null;
  currentStep = 0;
  saving = false;
  viewLoaded = false;

  soNumber = '';
  orderDate = '';
  shipmentMode = 'Road';
  incoterms = 'FOB';
  buyerEntity = '';
  responsibleMerchant = 'Admin User';
  targetShipment = '';
  buyerRefPo = '';
  orderCategory = 'Bulk Production';
  completionEstDate = '';
  paymentTerms = '';
  currency = 'INR';
  priorityStrategy = 'Normal';
  internalNotes = '';

  approvedSamples: ApprovedSample[] = [];
  orderStyles: OrderStyle[] = [];
  showStylePicker = false;

  negotiatedPricePerPiece = 0;
  cmRatePc = 1.2;
  labourPc = 0.85;
  utilitiesPc = 0.25;
  status: 'OPEN' | 'IN PRODUCTION' | 'DISPATCHED' | 'DELIVERED' | 'CANCELLED' | 'CLOSED' = 'OPEN';

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private firestore: Firestore,
    private toast: ToastService
  ) {}

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['orderIdInput']) {
      this.orderId = this.orderIdInput ?? this.orderId ?? this.route?.snapshot?.paramMap?.get('id') ?? null;
    }
    if (changes['storeIdInput']) {
      this.storeId = this.storeIdInput || this.getStoreIdFromRoute();
    }
  }

  ngOnInit(): void {
    this.storeId = this.storeIdInput || this.getStoreIdFromRoute();
    this.orderId = this.orderIdInput ?? this.route?.snapshot?.paramMap?.get('id') ?? null;
    if (!this.storeId) {
      this.toast.show('Invalid store', 'error');
      return;
    }
    if (this.mode === 'view' || this.mode === 'edit') {
      if (this.orderId) this.loadOrderForView();
    } else {
      this.soNumber = `SO-${new Date().getFullYear()}-${String(Math.floor(Math.random() * 9000) + 1000).padStart(4, '0')}`;
      this.orderDate = new Date().toISOString().split('T')[0];
    }
    this.loadApprovedSamples();
  }

  private getStoreIdFromRoute(): string {
    return (
      this.route?.parent?.parent?.snapshot?.paramMap?.get('slug') ??
      this.route?.parent?.snapshot?.paramMap?.get('slug') ??
      this.route?.snapshot?.paramMap?.get('slug') ??
      ''
    );
  }

  loadOrderForView(): void {
    if (!this.storeId || !this.orderId) return;
    getDoc(doc(this.firestore, `stores/${this.storeId}/salesOrders/${this.orderId}`))
      .then((snap) => {
        if (!snap.exists()) {
          this.toast.show('Order not found', 'error');
          return;
        }
        const d = snap.data() as any;
        this.soNumber = String(d['soNumber'] ?? '');
        this.orderDate = String(d['orderDate'] ?? '');
        this.shipmentMode = String(d['shipmentMode'] ?? 'Road');
        this.incoterms = String(d['incoterms'] ?? 'FOB');
        this.buyerEntity = String(d['buyerEntity'] ?? d['buyerName'] ?? '');
        this.responsibleMerchant = String(d['responsibleMerchant'] ?? d['merchant'] ?? '');
        this.targetShipment = String(d['targetShipment'] ?? '');
        this.buyerRefPo = String(d['buyerRefPo'] ?? '');
        this.orderCategory = String(d['orderCategory'] ?? 'Bulk Production');
        this.completionEstDate = String(d['completionEstDate'] ?? '');
        this.paymentTerms = String(d['paymentTerms'] ?? '');
        this.currency = String(d['currency'] ?? 'INR');
        this.priorityStrategy = String(d['priorityStrategy'] ?? 'Normal');
        this.internalNotes = String(d['internalNotes'] ?? '');
        this.status = (d['status'] as any) || 'OPEN';
        this.negotiatedPricePerPiece = Number(d['negotiatedPricePerPiece']) || 0;
        this.cmRatePc = Number(d['cmRatePc']) || 1.2;
        this.labourPc = Number(d['labourPc']) || 0.85;
        this.utilitiesPc = Number(d['utilitiesPc']) || 0.25;
        const styles = d['styles'] || [];
        this.orderStyles = styles.map((s: any) => {
          const fb = Number(s['fabricCostPerPiece']) || 0;
          const tr = Number(s['trimCostPerPiece']) || 0;
          const ac = Number(s['accessoriesCostPerPiece']) || 0;
          const mat = Number(s['materialCostPerPiece']);
          const materialCostPerPiece =
            Number.isFinite(mat) && mat > 0 ? mat : roundMoney(fb + tr + ac);
          return {
            sampleId: s['sampleId'] ?? '',
            styleNo: s['styleNo'] ?? '',
            sampleName: s['sampleName'] ?? '',
            image: s['image'] ?? '',
            buyer: s['buyer'] ?? '',
            colours: s['colours'] ?? '',
            uom: s['uom'] ?? 'PCS',
            sizeBreakdown: (s['sizeBreakdown'] || []).map((r: any) => ({
              sizeLabel: String(r.sizeLabel ?? ''),
              quantity: Number(r.quantity) || 0,
            })),
            totalQty: Number(s['totalQty']) || 0,
            fabricCostPerPiece: fb,
            trimCostPerPiece: tr,
            accessoriesCostPerPiece: ac,
            materialCostPerPiece,
          };
        });
        this.viewLoaded = true;
        void this.backfillMaterialCostsFromSamplesIfMissing();
      })
      .catch((e) => {
        console.error(e);
        this.toast.show('Failed to load order', 'error');
      });
  }

  /** Legacy SO rows without cost snapshot: pull BOM from linked sample */
  private async backfillMaterialCostsFromSamplesIfMissing(): Promise<void> {
    if (!this.storeId || !this.orderStyles.length) return;
    let changed = false;
    for (const s of this.orderStyles) {
      if (!s.sampleId) continue;
      if ((s.materialCostPerPiece || 0) > 0) continue;
      try {
        const snap = await getDoc(
          doc(this.firestore, `stores/${this.storeId}/manufactureSamples/${s.sampleId}`)
        );
        if (!snap.exists()) continue;
        const d = snap.data() as any;
        const m = computeMaterialCostPerPieceFromSampleRows(d['fabrics'], d['trims'], d['accessories']);
        s.fabricCostPerPiece = m.fabricCostPerPiece;
        s.trimCostPerPiece = m.trimCostPerPiece;
        s.accessoriesCostPerPiece = m.accessoriesCostPerPiece;
        s.materialCostPerPiece = m.materialCostPerPiece;
        changed = true;
      } catch {
        /* ignore */
      }
    }
    if (changed) {
      this.orderStyles = [...this.orderStyles];
    }
  }

  async loadApprovedSamples(): Promise<void> {
    const ref = collection(this.firestore, `stores/${this.storeId}/manufactureSamples`);
    try {
      const snap = await getDocs(ref);
      const rows: any[] = snap.docs.map(d => ({ id: d.id, ...d.data() as any }));
      this.approvedSamples = rows
        .filter((d) => (d['designApproval'] || '') === 'Approved')
        .map((d) => {
          const mapSize = (list: any[]): SizeQtyRow[] =>
            (list || []).map((r: any) => ({
              sizeLabel: String(r.sizeLabel ?? ''),
              quantity: Number(r.quantity) || 0,
            }));
          const sizeBreakdown = mapSize(d['sizeBreakdown'] || []);
          const mats = computeMaterialCostPerPieceFromSampleRows(
            d['fabrics'],
            d['trims'],
            d['accessories']
          );
          return {
            id: d['id'],
            styleNo: String(d['styleNo'] ?? ''),
            sampleName: String(d['sampleName'] ?? ''),
            image: String(d['image'] ?? ''),
            buyer: String(d['buyer'] ?? ''),
            colours: String(d['colours'] ?? ''),
            sizeBreakdown,
            fabricCostPerPiece: mats.fabricCostPerPiece,
            trimCostPerPiece: mats.trimCostPerPiece,
            accessoriesCostPerPiece: mats.accessoriesCostPerPiece,
            materialCostPerPiece: mats.materialCostPerPiece,
          };
        });
    } catch(e) { console.error(e); }
  }

  setStep(step: number): void {
    this.currentStep = step;
  }

  nextStep(): void {
    if (this.currentStep === 0 && !this.buyerEntity?.trim()) {
      this.toast.show('Buyer Entity is required', 'error');
      return;
    }
    if (this.currentStep < 2) this.currentStep++;
  }

  prevStep(): void {
    if (this.currentStep > 0) this.currentStep--;
  }

  openStylePicker(): void {
    this.showStylePicker = true;
  }

  closeStylePicker(): void {
    this.showStylePicker = false;
  }

  addStyle(s: ApprovedSample): void {
    if (this.orderStyles.some((os) => os.sampleId === s.id)) {
      this.toast.show('Style already added', 'info');
      return;
    }
    const sizeBreakdown = s.sizeBreakdown?.length
      ? s.sizeBreakdown.map((r) => ({ sizeLabel: r.sizeLabel, quantity: 0 }))
      : [{ sizeLabel: 'Unit', quantity: 0 }];
    this.orderStyles.push({
      sampleId: s.id,
      styleNo: s.styleNo,
      sampleName: s.sampleName,
      image: s.image,
      buyer: s.buyer,
      colours: s.colours,
      uom: 'PCS',
      sizeBreakdown,
      totalQty: 0,
      fabricCostPerPiece: s.fabricCostPerPiece,
      trimCostPerPiece: s.trimCostPerPiece,
      accessoriesCostPerPiece: s.accessoriesCostPerPiece,
      materialCostPerPiece: s.materialCostPerPiece,
    });
    this.showStylePicker = false;
  }

  removeStyle(index: number): void {
    this.orderStyles.splice(index, 1);
  }

  updateStyleQty(styleIndex: number, sizeIndex: number, val: number | string): void {
    const qty = Number(val) || 0;
    const style = this.orderStyles[styleIndex];
    if (!style || !style.sizeBreakdown[sizeIndex]) return;
    style.sizeBreakdown[sizeIndex].quantity = qty;
    style.totalQty = style.sizeBreakdown.reduce((sum, r) => sum + r.quantity, 0);
  }

  get aggregateOrderQty(): number {
    return this.orderStyles.reduce((sum, s) => sum + s.totalQty, 0);
  }

  get netOrderRevenue(): number {
    return roundMoney(this.negotiatedPricePerPiece * this.aggregateOrderQty);
  }

  /** Per-piece CM + labour + utilities (same rate for all pieces) */
  get operationalCostPerPiece(): number {
    return roundMoney(
      (Number(this.cmRatePc) || 0) + (Number(this.labourPc) || 0) + (Number(this.utilitiesPc) || 0)
    );
  }

  /** Σ (fabric cost/pc × style qty) across all linked styles */
  get totalExtFabric(): number {
    return roundMoney(
      this.orderStyles.reduce((sum, s) => sum + (s.fabricCostPerPiece || 0) * (s.totalQty || 0), 0)
    );
  }

  get totalExtTrim(): number {
    return roundMoney(
      this.orderStyles.reduce((sum, s) => sum + (s.trimCostPerPiece || 0) * (s.totalQty || 0), 0)
    );
  }

  get totalExtAccessories(): number {
    return roundMoney(
      this.orderStyles.reduce(
        (sum, s) => sum + (s.accessoriesCostPerPiece || 0) * (s.totalQty || 0),
        0
      )
    );
  }

  /** Total material ₹ for the order (from sample cost sheets × bulk qty per style) */
  get totalMaterialCostOrder(): number {
    return roundMoney(this.totalExtFabric + this.totalExtTrim + this.totalExtAccessories);
  }

  get totalOpExOrder(): number {
    return roundMoney(this.operationalCostPerPiece * this.aggregateOrderQty);
  }

  /** Full landed factory cost = material (from samples) + CM + labour + utilities */
  get totalOrderCost(): number {
    return roundMoney(this.totalMaterialCostOrder + this.totalOpExOrder);
  }

  /** Alias for templates / legacy naming */
  get totalCogs(): number {
    return this.totalOrderCost;
  }

  get netOrderMargin(): number {
    return roundMoney(this.netOrderRevenue - this.totalOrderCost);
  }

  get marginPercentage(): number {
    const rev = this.netOrderRevenue;
    if (rev <= 0) return 0;
    return roundMoney((this.netOrderMargin / rev) * 100);
  }

  get avgUnitProductionCost(): number {
    if (this.aggregateOrderQty <= 0) return 0;
    return roundMoney(this.totalOrderCost / this.aggregateOrderQty);
  }

  /** Weighted average material rates (for “per piece” column when multiple styles) */
  get avgFabricCostPc(): number {
    const q = this.aggregateOrderQty;
    return q <= 0 ? 0 : roundMoney(this.totalExtFabric / q);
  }

  get avgTrimCostPc(): number {
    const q = this.aggregateOrderQty;
    return q <= 0 ? 0 : roundMoney(this.totalExtTrim / q);
  }

  get avgAccessoriesCostPc(): number {
    const q = this.aggregateOrderQty;
    return q <= 0 ? 0 : roundMoney(this.totalExtAccessories / q);
  }

  get avgMaterialCostPc(): number {
    const q = this.aggregateOrderQty;
    return q <= 0 ? 0 : roundMoney(this.totalMaterialCostOrder / q);
  }

  commitOrder(): void {
    if (this.aggregateOrderQty <= 0) {
      this.toast.show('Add at least one style with quantity', 'error');
      return;
    }
    const timeline = this.completionEstDate
      ? `By ${this.completionEstDate}`
      : this.targetShipment
        ? `By ${this.targetShipment}`
        : 'TBD';
    const payload: any = {
      soNumber: this.soNumber,
      orderDate: this.orderDate,
      shipmentMode: this.shipmentMode,
      incoterms: this.incoterms,
      buyerEntity: this.buyerEntity.trim(),
      buyerName: this.buyerEntity.trim(),
      responsibleMerchant: this.responsibleMerchant || 'Admin User',
      merchant: this.responsibleMerchant || 'Admin User',
      targetShipment: this.targetShipment,
      buyerRefPo: this.buyerRefPo,
      orderCategory: this.orderCategory,
      completionEstDate: this.completionEstDate,
      paymentTerms: this.paymentTerms,
      currency: this.currency,
      priorityStrategy: this.priorityStrategy,
      internalNotes: this.internalNotes,
      orderQty: this.aggregateOrderQty,
      timeline,
      status: this.status,
      styles: this.orderStyles.map((s) => ({
        sampleId: s.sampleId,
        styleNo: s.styleNo,
        sampleName: s.sampleName,
        image: s.image,
        buyer: s.buyer,
        colours: s.colours,
        uom: s.uom,
        sizeBreakdown: s.sizeBreakdown,
        totalQty: s.totalQty,
        fabricCostPerPiece: s.fabricCostPerPiece,
        trimCostPerPiece: s.trimCostPerPiece,
        accessoriesCostPerPiece: s.accessoriesCostPerPiece,
        materialCostPerPiece: s.materialCostPerPiece,
      })),
      negotiatedPricePerPiece: this.negotiatedPricePerPiece,
      cmRatePc: this.cmRatePc,
      labourPc: this.labourPc,
      utilitiesPc: this.utilitiesPc,
      totalMaterialCost: this.totalMaterialCostOrder,
      totalOrderCost: this.totalOrderCost,
      totalRevenue: this.netOrderRevenue,
      marginAmount: this.netOrderMargin,
      marginPercentage: this.marginPercentage,
    };
    const idToUpdate = this.orderId || this.orderIdInput;
    if (this.mode === 'edit' && idToUpdate && this.storeId) {
      this.saving = true;
      updateDoc(doc(this.firestore, `stores/${this.storeId}/salesOrders/${idToUpdate}`), payload)
        .then(() => {
          this.toast.show('Sales order updated', 'success');
          if (this.isModal) this.saved.emit();
          else if (this.router) this.router.navigate(['../'], { relativeTo: this.route });
        })
        .catch((e) => {
          console.error(e);
          this.toast.show('Failed to update sales order', 'error');
        })
        .finally(() => (this.saving = false));
    } else {
      (payload as any).createdAt = Timestamp.now();
      this.saving = true;
      addDoc(collection(this.firestore, `stores/${this.storeId}/salesOrders`), payload)
        .then(() => {
          this.toast.show('Sales order created', 'success');
          if (this.isModal) this.saved.emit();
          else if (this.router) this.router.navigate(['../'], { relativeTo: this.route });
        })
        .catch((e) => {
          console.error(e);
          this.toast.show('Failed to create sales order', 'error');
        })
        .finally(() => (this.saving = false));
    }
  }

  discard(): void {
    if (this.isModal) {
      this.closeModal.emit();
      return;
    }
    if (confirm('Discard this draft?')) {
      this.router?.navigate(['../'], { relativeTo: this.route });
    }
  }

  close(): void {
    if (this.isModal) this.closeModal.emit();
    else this.router?.navigate(['../'], { relativeTo: this.route });
  }
}
