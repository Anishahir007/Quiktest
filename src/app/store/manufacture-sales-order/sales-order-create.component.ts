import { Component, OnInit, OnChanges, SimpleChanges, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import {
  Firestore,
  collection,
  collectionData,
  addDoc,
  doc,
  getDoc,
  updateDoc,
  Timestamp,
} from '@angular/fire/firestore';
import { ToastService } from '../../services/toast.service';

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
}

interface ApprovedSample {
  id: string;
  styleNo: string;
  sampleName: string;
  image: string;
  buyer: string;
  colours: string;
  sizeBreakdown: SizeQtyRow[];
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
        this.orderStyles = styles.map((s: any) => ({
          sampleId: s['sampleId'] ?? '',
          styleNo: s['styleNo'] ?? '',
          sampleName: s['sampleName'] ?? '',
          image: s['image'] ?? '',
          buyer: s['buyer'] ?? '',
          colours: s['colours'] ?? '',
          uom: s['uom'] ?? 'PCS',
          sizeBreakdown: (s['sizeBreakdown'] || []).map((r: any) => ({ sizeLabel: String(r.sizeLabel ?? ''), quantity: Number(r.quantity) || 0 })),
          totalQty: Number(s['totalQty']) || 0,
        }));
        this.viewLoaded = true;
      })
      .catch((e) => {
        console.error(e);
        this.toast.show('Failed to load order', 'error');
      });
  }

  loadApprovedSamples(): void {
    const ref = collection(this.firestore, `stores/${this.storeId}/manufactureSamples`);
    collectionData(ref, { idField: 'id' }).subscribe({
      next: (rows: any[]) => {
        this.approvedSamples = rows
          .filter((d) => (d['designApproval'] || '') === 'Approved')
          .map((d) => {
            const mapSize = (list: any[]): SizeQtyRow[] =>
              (list || []).map((r: any) => ({
                sizeLabel: String(r.sizeLabel ?? ''),
                quantity: Number(r.quantity) || 0,
              }));
            const sizeBreakdown = mapSize(d['sizeBreakdown'] || []);
            return {
              id: d['id'],
              styleNo: String(d['styleNo'] ?? ''),
              sampleName: String(d['sampleName'] ?? ''),
              image: String(d['image'] ?? ''),
              buyer: String(d['buyer'] ?? ''),
              colours: String(d['colours'] ?? ''),
              sizeBreakdown,
            };
          });
      },
    });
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
    return this.negotiatedPricePerPiece * this.aggregateOrderQty;
  }

  get materialCostFromStyles(): number {
    return 0;
  }

  get totalCogs(): number {
    const opExPerPiece = this.cmRatePc + this.labourPc + this.utilitiesPc;
    return opExPerPiece * this.aggregateOrderQty;
  }

  get netOrderMargin(): number {
    return this.netOrderRevenue - this.totalCogs;
  }

  get avgUnitProductionCost(): number {
    if (this.aggregateOrderQty <= 0) return 0;
    return this.totalCogs / this.aggregateOrderQty;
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
      })),
      negotiatedPricePerPiece: this.negotiatedPricePerPiece,
      cmRatePc: this.cmRatePc,
      labourPc: this.labourPc,
      utilitiesPc: this.utilitiesPc,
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
