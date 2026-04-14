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

type RequirementMode = 'create' | 'view' | 'edit';

interface RequirementComponentRow {
  id: number;
  category: 'FABRIC' | 'TRIMS' | 'ACCESSORIES' | 'PACKAGING';
  description: string;
  color: string;
  unit: string;
  /** Consumption per garment (from sample BOM `details`) */
  avgConsumption: number | '';
  netRequirement: number;
  agreedW: number | '';
  agreedL: number | '';
  targetVendor: string;
  drop: boolean;
}

function roundQty(n: number): number {
  return Math.round(n * 1000) / 1000;
}

/** Map sample UOM to requirement sheet unit dropdown values */
function normalizeRequirementUnit(uom: string | undefined): string {
  const x = String(uom || '').toLowerCase();
  if (x.includes('meter')) return 'METERS';
  if (x.includes('cone')) return 'CONES';
  if (x.includes('kg')) return 'KGS';
  if (x.includes('roll')) return 'ROLLS';
  if (x.includes('pcs') || x.includes('pc') || x === 'piece' || x === 'pieces') return 'PCS';
  return 'PCS';
}

interface InventoryItemMini {
  id: string;
  category: 'FABRIC' | 'TRIMS' | 'ACCESSORIES' | 'PACKAGING';
  itemName: string;
  color: string;
  available: number;
  unit: string;
}

interface SalesOrderStyleOption {
  id: string;
  styleNo: string;
  name: string;
  totalQty: number;
}

@Component({
  selector: 'app-requirement-form',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './requirement-form.component.html',
  styleUrls: ['./requirement-form.component.css'],
})
export class RequirementFormComponent implements OnInit, OnChanges {
  @Input() storeIdInput = '';
  @Input() isModal = false;
  @Input() mode: RequirementMode = 'create';
  @Input() sheetIdInput: string | null = null;
  @Output() closeModal = new EventEmitter<void>();
  @Output() saved = new EventEmitter<void>();

  storeId = '';
  sheetId: string | null = null;
  saving = false;

  // Header fields
  salesOrderId = '';
  salesOrderNumber = '';
  styleId = '';
  styleNo = '';
  styleName = '';
  targetQty = 0;
  buyerEntity = '';

  status: 'DRAFT' | 'APPROVED' = 'DRAFT';

  // Options
  salesOrders: { id: string; soNumber: string; buyerEntity: string }[] = [];
  styleOptions: SalesOrderStyleOption[] = [];

  components: RequirementComponentRow[] = [];
  inventoryItems: InventoryItemMini[] = [];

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
    this.loadInventory();
    if (this.mode === 'view' || this.mode === 'edit') {
      if (this.sheetId) this.loadSheet();
    } else {
      this.addComponentRow();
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

  private async loadInventory(): Promise<void> {
    const ref = collection(this.firestore, `stores/${this.storeId}/manufactureInventoryItems`);
    try {
      const snap = await getDocs(ref);
      const rows = snap.docs.map(d => ({ id: d.id, ...d.data() as any }));
      this.inventoryItems = rows.map((d) => ({
        id: d['id'],
        category: (String(d['category'] ?? 'FABRIC').toUpperCase() as any) || 'FABRIC',
        itemName: String(d['itemName'] ?? ''),
        color: String(d['color'] ?? ''),
        available: Number(d['available'] ?? 0) || 0,
        unit: String(d['unit'] ?? 'METERS'),
      }));
      if (this.components.length) this.syncRowsWithInventoryHints();
    } catch(e) {
      console.error(e);
      this.toast.show('Failed to load inventory for requirement sheet', 'error');
    }
  }

  async onSalesOrderChange(): Promise<void> {
    const so = this.salesOrders.find((o) => o.id === this.salesOrderId);
    if (!so) return;
    this.salesOrderNumber = so.soNumber;
    this.buyerEntity = so.buyerEntity;

    if (!this.storeId || !this.salesOrderId) return;
    const snap = await getDoc(doc(this.firestore, `stores/${this.storeId}/salesOrders/${this.salesOrderId}`));
    if (!snap.exists()) return;
    const d = snap.data() as any;
    const styles = d['styles'] || [];
    this.styleOptions = styles.map((s: any, idx: number) => ({
      id: String(s['sampleId'] ?? s['id'] ?? idx),
      styleNo: String(s['styleNo'] ?? ''),
      name: String(s['sampleName'] ?? ''),
      totalQty: Number(s['totalQty']) || 0,
    }));
    // Reset style selection when order changes
    this.styleId = '';
    this.styleNo = '';
    this.styleName = '';
    this.targetQty = 0;
  }

  async onStyleChange(): Promise<void> {
    const st = this.styleOptions.find((s) => s.id === this.styleId);
    if (!st) return;
    this.styleNo = st.styleNo;
    this.styleName = st.name;
    this.targetQty = st.totalQty || 0;
    if (this.mode === 'view') return;
    if (!this.styleId || !this.storeId) return;
    await this.populateComponentsFromSample(this.styleId);
  }

  /** Recalculate net requirement from avg consumption × target qty (all rows) */
  recalcNetRequirementsFromTargetQty(): void {
    const tq = Number(this.targetQty) || 0;
    for (const row of this.components) {
      const perPc = row.avgConsumption === '' ? 0 : Number(row.avgConsumption);
      if (!Number.isFinite(perPc)) continue;
      row.netRequirement = roundQty(perPc * tq);
    }
  }

  /**
   * Pull fabric / trim / accessory lines from approved sample (manufactureSamples),
   * same BOM as Sampling cost sheet: `details` = qty per garment, `name`, `uom`.
   */
  async populateComponentsFromSample(sampleId: string): Promise<void> {
    if (!this.storeId || !sampleId) return;
    try {
      const snap = await getDoc(doc(this.firestore, `stores/${this.storeId}/manufactureSamples/${sampleId}`));
      if (!snap.exists()) {
        this.toast.show('Sample not found for this style — add materials manually', 'info');
        if (this.components.length === 0) this.addComponentRow();
        return;
      }
      const d = snap.data() as any;
      const fabrics: any[] = Array.isArray(d['fabrics']) ? d['fabrics'] : [];
      const trims: any[] = Array.isArray(d['trims']) ? d['trims'] : [];
      const accessories: any[] = Array.isArray(d['accessories']) ? d['accessories'] : [];

      const rows: RequirementComponentRow[] = [];
      let nid = 0;
      const pushRows = (category: 'FABRIC' | 'TRIMS' | 'ACCESSORIES', list: any[]) => {
        for (const m of list) {
          const name = String(m?.name ?? '').trim();
          const perPc = parseFloat(String(m?.details ?? '0').replace(/,/g, '')) || 0;
          if (!name && perPc <= 0) continue;
          nid += 1;
          const tq = Number(this.targetQty) || 0;
          rows.push({
            id: nid,
            category,
            description: name || '(Unnamed material)',
            color: '',
            unit: normalizeRequirementUnit(m?.uom),
            avgConsumption: perPc,
            netRequirement: roundQty(perPc * tq),
            agreedW: '',
            agreedL: '',
            targetVendor: '',
            drop: false,
          });
        }
      };
      pushRows('FABRIC', fabrics);
      pushRows('TRIMS', trims);
      pushRows('ACCESSORIES', accessories);

      if (rows.length === 0) {
        this.toast.show('No BOM on this sample — add materials manually', 'info');
        this.components = [];
        this.addComponentRow();
        return;
      }

      this.components = rows;
      this.components.forEach((r, i) => (r.id = i + 1));
      this.syncRowsWithInventoryHints();
      this.toast.show(`Loaded ${rows.length} line(s) from sample cost sheet`, 'success');
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to load sample BOM', 'error');
      if (this.components.length === 0) this.addComponentRow();
    }
  }

  /** If description matches an inventory item, fill color & unit */
  syncRowsWithInventoryHints(): void {
    for (const row of this.components) {
      this.applyInventoryMatchToRow(row);
    }
  }

  applyInventoryMatchToRow(row: RequirementComponentRow): void {
    const match = this.inventoryItems.find(
      (it) => it.category === row.category && it.itemName === row.description
    );
    if (match) {
      row.unit = match.unit || row.unit;
      row.color = match.color || row.color;
    }
  }

  private loadSheet(): void {
    if (!this.storeId || !this.sheetId) return;
    getDoc(doc(this.firestore, `stores/${this.storeId}/requirementSheets/${this.sheetId}`))
      .then((snap) => {
        if (!snap.exists()) {
          this.toast.show('Requirement sheet not found', 'error');
          return;
        }
        const d = snap.data() as any;
        this.salesOrderId = String(d['salesOrderId'] ?? '');
        this.salesOrderNumber = String(d['salesOrderNumber'] ?? '');
        this.styleId = String(d['styleId'] ?? '');
        this.styleNo = String(d['styleNo'] ?? '');
        this.styleName = String(d['styleName'] ?? '');
        this.targetQty = Number(d['targetQty']) || 0;
        this.buyerEntity = String(d['buyerEntity'] ?? '');
        this.status = (d['status'] as any) || 'DRAFT';

        const comps = d['components'] || [];
        this.components =
          comps.length > 0
            ? comps.map((c: any, idx: number) => ({
                id: idx + 1,
                category: (String(c['category'] ?? '').toUpperCase() as any) || 'FABRIC',
                description: String(c['description'] ?? ''),
                color: String(c['color'] ?? ''),
                unit: String(c['unit'] ?? 'M'),
                avgConsumption:
                  (c['avgConsumption'] ?? c.avgConsumption) !== undefined
                    ? Number(c['avgConsumption'] ?? c.avgConsumption)
                    : '',
                netRequirement: Number(c['netRequirement'] ?? c.netRequirement) || 0,
                agreedW:
                  (c['agreedW'] ?? c.agreedW) !== undefined ? Number(c['agreedW'] ?? c.agreedW) : '',
                agreedL:
                  (c['agreedL'] ?? c.agreedL) !== undefined ? Number(c['agreedL'] ?? c.agreedL) : '',
                targetVendor: String(c['targetVendor'] ?? ''),
                drop: !!c['drop'],
              }))
            : [];
        if (this.components.length === 0) this.addComponentRow();
      })
      .catch((e) => {
        console.error(e);
        this.toast.show('Failed to load requirement sheet', 'error');
      });
  }

  addComponentRow(): void {
    const nextId = this.components.length + 1;
    this.components.push({
      id: nextId,
      category: 'FABRIC',
      description: '',
      color: '',
      unit: 'M',
      avgConsumption: '',
      netRequirement: 0,
      agreedW: '',
      agreedL: '',
      targetVendor: '',
      drop: false,
    });
  }

  getInventoryOptionsFor(row: RequirementComponentRow): InventoryItemMini[] {
    if (!row.category) return [];
    return this.inventoryItems.filter((it) => it.category === row.category);
  }

  onCategoryChange(row: RequirementComponentRow): void {
    row.description = '';
    row.color = '';
    row.unit = 'METERS';
  }

  onDescriptionBlur(row: RequirementComponentRow): void {
    this.applyInventoryMatchToRow(row);
  }

  removeComponentRow(index: number): void {
    if (this.mode === 'view') return;
    this.components.splice(index, 1);
    this.components.forEach((r, i) => (r.id = i + 1));
  }

  private buildPayload(): any {
    const components = this.components.map((r) => ({
      category: r.category,
      description: r.description,
      color: r.color,
      unit: r.unit,
      avgConsumption: r.avgConsumption === '' ? 0 : Number(r.avgConsumption),
      netRequirement: r.netRequirement,
      agreedW: r.agreedW === '' ? 0 : Number(r.agreedW),
      agreedL: r.agreedL === '' ? 0 : Number(r.agreedL),
      targetVendor: r.targetVendor,
      drop: r.drop,
    }));
    return {
      salesOrderId: this.salesOrderId,
      salesOrderNumber: this.salesOrderNumber,
      styleId: this.styleId,
      styleNo: this.styleNo,
      styleName: this.styleName,
      targetQty: this.targetQty,
      buyerEntity: this.buyerEntity.trim(),
      status: this.status || 'DRAFT',
      components,
    };
  }

  commit(): void {
    if (!this.salesOrderId || !this.salesOrderNumber) {
      this.toast.show('Select a Sales Order', 'error');
      return;
    }
    if (!this.styleId || !this.styleNo) {
      this.toast.show('Select a Style from the order', 'error');
      return;
    }
    if (this.targetQty <= 0) {
      this.toast.show('Enter target production quantity', 'error');
      return;
    }
    const payload = this.buildPayload();
    const idToUpdate = this.sheetId || this.sheetIdInput;
    if (this.mode === 'edit' && idToUpdate && this.storeId) {
      this.saving = true;
      updateDoc(doc(this.firestore, `stores/${this.storeId}/requirementSheets/${idToUpdate}`), payload)
        .then(() => {
          this.toast.show('Requirement sheet updated', 'success');
          if (this.isModal) this.saved.emit();
          else this.router.navigate(['../'], { relativeTo: this.route });
        })
        .catch((e) => {
          console.error(e);
          this.toast.show('Failed to update requirement sheet', 'error');
        })
        .finally(() => (this.saving = false));
    } else {
      (payload as any).status = 'DRAFT';
      (payload as any).createdAt = Timestamp.now();
      this.saving = true;
      addDoc(collection(this.firestore, `stores/${this.storeId}/requirementSheets`), payload)
        .then(() => {
          this.toast.show('Requirement sheet created', 'success');
          if (this.isModal) this.saved.emit();
          else this.router.navigate(['../'], { relativeTo: this.route });
        })
        .catch((e) => {
          console.error(e);
          this.toast.show('Failed to create requirement sheet', 'error');
        })
        .finally(() => (this.saving = false));
    }
  }

  close(): void {
    if (this.isModal) this.closeModal.emit();
    else this.router?.navigate(['../'], { relativeTo: this.route });
  }
}


