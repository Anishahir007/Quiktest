import {
  Component,
  OnInit,
  OnChanges,
  SimpleChanges,
  Input,
  Output,
  EventEmitter,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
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

export interface ProcurementRow {
  srNo: number;
  aggregateQuantity: number | '';
  reqSheetDate: string;
  approvedDate: string;
  poRaisedDate: string;
  poDeliveryDate: string;
}

export interface ProductionCycleRow {
  srNo: number;
  active: boolean;
  stepName: string;
  batchStartDate: string;
  targetCompletionDate: string;
}

/** Fixed process stages for STANDARD PRODUCTION CYCLE (ORDER-WISE) */
const PRODUCTION_STAGES = [
  'DYEING STAGE',
  'PRINTING STAGE',
  'CUTTING STAGE',
  'EMBROIDERY STAGE',
  'STITCHING STAGE',
  'FINISHING STAGE',
  'QC/PACKING STAGE',
];

export interface LinkedStyleDisplay {
  styleNo: string;
  sampleName: string;
  totalQty: number;
}

@Component({
  selector: 'app-ta-master-form',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './ta-master-form.component.html',
  styleUrls: ['./ta-master-form.component.css'],
})
export class TaMasterFormComponent implements OnInit, OnChanges {
  @Input() storeIdInput = '';
  @Input() isModal = false;
  @Input() mode: 'create' | 'view' | 'edit' = 'create';
  @Input() sheetIdInput: string | null = null;
  @Output() closeModal = new EventEmitter<void>();
  @Output() saved = new EventEmitter<void>();

  storeId = '';
  sheetId: string | null = null;
  saving = false;
  viewLoaded = false;

  taNumber = '';
  salesOrderId = '';
  salesOrderNumber = '';
  creationDate = '';
  buyerEntity = '';
  overallOrderDeadline = '';
  masterDispatchDate = '';
  linkedStyles: LinkedStyleDisplay[] = [];

  salesOrders: { id: string; soNumber: string; buyerEntity: string }[] = [];
  procurementRows: ProcurementRow[] = [];
  productionCycleRows: ProductionCycleRow[] = [];

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private firestore: Firestore,
    private toast: ToastService
  ) {}

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['sheetIdInput']) {
      this.sheetId = this.sheetIdInput ?? this.sheetId ?? this.route?.snapshot?.paramMap?.get('id') ?? null;
    }
    if (changes['storeIdInput']) {
      this.storeId = this.storeIdInput || this.getStoreIdFromRoute();
    }
  }

  ngOnInit(): void {
    this.storeId = this.storeIdInput || this.getStoreIdFromRoute();
    this.sheetId = this.sheetIdInput ?? this.route?.snapshot?.paramMap?.get('id') ?? null;
    if (!this.storeId) {
      this.toast.show('Invalid store', 'error');
      return;
    }
    this.loadSalesOrders();
    if (this.mode === 'view' || this.mode === 'edit') {
      if (this.sheetId) this.loadSheetForView();
    } else {
      this.taNumber = this.generateTaNumber();
      this.creationDate = new Date().toISOString().split('T')[0];
      this.addProcurementRow();
      this.initProductionCycleRows();
    }
  }

  private getStoreIdFromRoute(): string {
    return (
      this.route?.parent?.parent?.snapshot?.paramMap?.get('slug') ??
      this.route?.parent?.snapshot?.paramMap?.get('slug') ??
      this.route?.snapshot?.paramMap?.get('slug') ??
      ''
    );
  }

  private generateTaNumber(): string {
    const y = new Date().getFullYear();
    const r = String(Math.floor(Math.random() * 9000) + 1000);
    return `TA-${y}-${r}`;
  }

  async loadSalesOrders(): Promise<void> {
    const ref = collection(this.firestore, `stores/${this.storeId}/salesOrders`);
    try {
      const snap = await getDocs(ref);
      this.salesOrders = snap.docs.map(d => ({ id: d.id, ...d.data() as any })).map((d) => ({
        id: d['id'],
        soNumber: String(d['soNumber'] ?? ''),
        buyerEntity: String(d['buyerEntity'] ?? d['buyerName'] ?? ''),
      }));
    } catch(e) { console.error(e); }
  }

  onSalesOrderSelect(): void {
    const so = this.salesOrders.find((o) => o.id === this.salesOrderId);
    if (!so) return;
    this.salesOrderNumber = so.soNumber;
    this.buyerEntity = so.buyerEntity;
    if (!this.storeId || !this.salesOrderId) return;
    getDoc(doc(this.firestore, `stores/${this.storeId}/salesOrders/${this.salesOrderId}`)).then(
      (snap) => {
        if (!snap.exists()) return;
        const d = snap.data() as any;
        this.buyerEntity = String(d['buyerEntity'] ?? d['buyerName'] ?? this.buyerEntity);
        const styles = d['styles'] || [];
        this.linkedStyles = styles.map((s: any) => ({
          styleNo: String(s['styleNo'] ?? ''),
          sampleName: String(s['sampleName'] ?? ''),
          totalQty: Number(s['totalQty']) || 0,
        }));
        // Auto-fill aggregate quantity (agreed quantity) from sales order total
        const agreedQty = this.linkedStyles.reduce((sum, s) => sum + s.totalQty, 0);
        if (this.procurementRows.length > 0) {
          this.procurementRows[0].aggregateQuantity = agreedQty || '';
        } else {
          this.addProcurementRow();
          this.procurementRows[0].aggregateQuantity = agreedQty || '';
        }
      }
    );
  }

  loadSheetForView(): void {
    if (!this.storeId || !this.sheetId) return;
    getDoc(doc(this.firestore, `stores/${this.storeId}/taSheets/${this.sheetId}`))
      .then((snap) => {
        if (!snap.exists()) {
          this.toast.show('T&A sheet not found', 'error');
          return;
        }
        const d = snap.data() as any;
        this.taNumber = String(d['taNumber'] ?? '');
        this.salesOrderId = String(d['salesOrderId'] ?? '');
        this.salesOrderNumber = String(d['salesOrderNumber'] ?? '');
        this.creationDate = String(d['creationDate'] ?? '');
        this.buyerEntity = String(d['buyerEntity'] ?? '');
        this.overallOrderDeadline = String(d['overallOrderDeadline'] ?? '');
        this.masterDispatchDate = String(d['masterDispatchDate'] ?? '');
        this.linkedStyles = (d['linkedStyles'] || []).map((s: any) => ({
          styleNo: String(s['styleNo'] ?? s.styleNo ?? ''),
          sampleName: String(s['sampleName'] ?? s.sampleName ?? ''),
          totalQty: Number(s['totalQty'] ?? s.totalQty) || 0,
        }));
        this.procurementRows = (d['procurementWorkflow'] || []).map((r: any, i: number) => ({
          srNo: i + 1,
          aggregateQuantity: (r['aggregateQuantity'] ?? r.aggregateQuantity) !== undefined ? Number(r['aggregateQuantity'] ?? r.aggregateQuantity) : '',
          reqSheetDate: String(r['reqSheetDate'] ?? r.reqSheetDate ?? ''),
          approvedDate: String(r['approvedDate'] ?? r.approvedDate ?? ''),
          poRaisedDate: String(r['poRaisedDate'] ?? r.poRaisedDate ?? ''),
          poDeliveryDate: String(r['poDeliveryDate'] ?? r.poDeliveryDate ?? ''),
        }));
        if (this.procurementRows.length === 0) this.addProcurementRow();
        const savedCycle = d['productionCycle'] || [];
        const savedByStep = savedCycle.reduce((acc: any, r: any) => {
          const name = String(r['stepName'] ?? r.stepName ?? '');
          if (name) acc[name] = r;
          return acc;
        }, {});
        this.productionCycleRows = PRODUCTION_STAGES.map((stepName, i) => {
          const saved = savedByStep[stepName];
          return {
            srNo: i + 1,
            active: saved ? !!saved['active'] : false,
            stepName,
            batchStartDate: saved ? String(saved['batchStartDate'] ?? saved.batchStartDate ?? '') : '',
            targetCompletionDate: saved ? String(saved['targetCompletionDate'] ?? saved.targetCompletionDate ?? '') : '',
          };
        });
        this.viewLoaded = true;
      })
      .catch((e) => {
        console.error(e);
        this.toast.show('Failed to load T&A sheet', 'error');
      });
  }

  addProcurementRow(): void {
    this.procurementRows.push({
      srNo: this.procurementRows.length + 1,
      aggregateQuantity: '',
      reqSheetDate: '',
      approvedDate: '',
      poRaisedDate: '',
      poDeliveryDate: '',
    });
  }

  removeProcurementRow(index: number): void {
    if (this.mode === 'view') return;
    this.procurementRows.splice(index, 1);
    this.procurementRows.forEach((r, i) => (r.srNo = i + 1));
  }

  initProductionCycleRows(): void {
    this.productionCycleRows = PRODUCTION_STAGES.map((stepName, i) => ({
      srNo: i + 1,
      active: false,
      stepName,
      batchStartDate: '',
      targetCompletionDate: '',
    }));
  }

  commitSheet(): void {
    if (!this.salesOrderId || !this.salesOrderNumber?.trim()) {
      this.toast.show('Please select a Sales Order', 'error');
      return;
    }
    const procurementWorkflow = this.procurementRows.map((r) => ({
      srNo: r.srNo,
      aggregateQuantity: r.aggregateQuantity === '' ? 0 : Number(r.aggregateQuantity),
      reqSheetDate: r.reqSheetDate,
      approvedDate: r.approvedDate,
      poRaisedDate: r.poRaisedDate,
      poDeliveryDate: r.poDeliveryDate,
    }));
    const productionCycle = this.productionCycleRows.map((r) => ({
      srNo: r.srNo,
      active: r.active,
      stepName: r.stepName,
      batchStartDate: r.batchStartDate,
      targetCompletionDate: r.targetCompletionDate,
    }));
    const payload: any = {
      taNumber: this.taNumber,
      salesOrderId: this.salesOrderId,
      salesOrderNumber: this.salesOrderNumber.trim(),
      creationDate: this.creationDate,
      buyerEntity: this.buyerEntity.trim(),
      overallOrderDeadline: this.overallOrderDeadline,
      masterDispatchDate: this.masterDispatchDate,
      linkedStyles: this.linkedStyles.map((s) => ({
        styleNo: s.styleNo,
        sampleName: s.sampleName,
        totalQty: s.totalQty,
      })),
      procurementWorkflow,
      productionCycle,
    };
    const idToUpdate = this.sheetId || this.sheetIdInput;
    if (this.mode === 'edit' && idToUpdate && this.storeId) {
      this.saving = true;
      updateDoc(doc(this.firestore, `stores/${this.storeId}/taSheets/${idToUpdate}`), payload)
        .then(() => {
          this.toast.show('T&A sheet updated', 'success');
          if (this.isModal) this.saved.emit();
          else this.router.navigate(['../'], { relativeTo: this.route });
        })
        .catch((e) => {
          console.error(e);
          this.toast.show('Failed to update T&A sheet', 'error');
        })
        .finally(() => (this.saving = false));
    } else {
      payload.createdAt = Timestamp.now();
      this.saving = true;
      addDoc(collection(this.firestore, `stores/${this.storeId}/taSheets`), payload)
        .then(() => {
          this.toast.show('T&A sheet created', 'success');
          if (this.isModal) this.saved.emit();
          else this.router.navigate(['../'], { relativeTo: this.route });
        })
        .catch((e) => {
          console.error(e);
          this.toast.show('Failed to create T&A sheet', 'error');
        })
        .finally(() => (this.saving = false));
    }
  }

  close(): void {
    if (this.isModal) this.closeModal.emit();
    else this.router?.navigate(['../'], { relativeTo: this.route });
  }
}
