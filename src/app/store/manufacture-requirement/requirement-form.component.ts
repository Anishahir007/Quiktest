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
  partComponent: string;
  description: string;
  color: string;
  unit: string;
  /** Consumption per garment (from sample BOM `details`) */
  avgConsumption: number | '';
  netRequirement: number;
  agreedW: number | '';
  agreedL: number | '';
  targetVendor: string;
  etd: string;
  lots: number | '';
  rolls: number | '';
  drop: boolean;
}

function roundQty(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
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
  buyerEntity: string;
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
    this.loadSamplingStyles();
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

  async loadSamplingStyles(): Promise<void> {
    const ref = collection(this.firestore, `stores/${this.storeId}/manufactureSamples`);
    try {
      const snap = await getDocs(ref);
      this.styleOptions = snap.docs
        .map(d => ({ id: d.id, ...d.data() as any }))
        .map((d) => ({
          id: String(d['id']),
          styleNo: String(d['styleNo'] ?? ''),
          name: String(d['sampleName'] ?? d['styleName'] ?? ''),
          totalQty: Number(d['totalQty']) || 0,
          buyerEntity: String(d['buyerEntity'] ?? d['buyer'] ?? d['buyerName'] ?? ''),
        }))
        .filter((x) => !!x.styleNo);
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

  async onStyleChange(): Promise<void> {
    const st = this.styleOptions.find((s) => s.id === this.styleId);
    if (!st) return;
    this.salesOrderId = '';
    this.salesOrderNumber = '';
    this.styleNo = st.styleNo;
    this.styleName = st.name;
    this.targetQty = st.totalQty || 0;
    this.buyerEntity = st.buyerEntity || this.buyerEntity || '';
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
      const sampleFabricRequirements: any[] = Array.isArray(d['sampleFabricRequirements']) ? d['sampleFabricRequirements'] : [];
      const fabrics: any[] = Array.isArray(d['fabrics']) ? d['fabrics'] : [];
      const trims: any[] = Array.isArray(d['trims']) ? d['trims'] : [];
      const accessories: any[] = Array.isArray(d['accessories']) ? d['accessories'] : [];

      const rows: RequirementComponentRow[] = [];
      let nid = 0;
      if (sampleFabricRequirements.length) {
        for (const r of sampleFabricRequirements) {
          const materialName = String(r?.materialName ?? '').trim();
          const qty = Number(r?.quantity ?? 0) || 0;
          if (!materialName && qty <= 0) continue;
          nid += 1;
          rows.push({
            id: nid,
            category: 'FABRIC',
            partComponent: String(r?.partComponent ?? ''),
            description: materialName || '(Unnamed material)',
            color: '',
            unit: normalizeRequirementUnit(String(r?.uom ?? 'METERS')),
            avgConsumption: '',
            netRequirement: qty,
            agreedW: '',
            agreedL: '',
            targetVendor: String(r?.vendorName ?? ''),
            etd: todayIsoDate(),
            lots: r?.lots == null || r?.lots === '' ? '' : Number(r?.lots),
            rolls: r?.rolls == null || r?.rolls === '' ? '' : Number(r?.rolls),
            drop: false,
          });
        }
      }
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
            partComponent: '',
            description: name || '(Unnamed material)',
            color: '',
            unit: normalizeRequirementUnit(m?.uom),
            avgConsumption: perPc,
            netRequirement: roundQty(perPc * tq),
            agreedW: '',
            agreedL: '',
            targetVendor: '',
            etd: todayIsoDate(),
            lots: '',
            rolls: '',
            drop: false,
          });
        }
      };
      if (!rows.length) {
        pushRows('FABRIC', fabrics);
        pushRows('TRIMS', trims);
        pushRows('ACCESSORIES', accessories);
      }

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
                partComponent: String(c['partComponent'] ?? ''),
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
                etd: String(c['etd'] ?? ''),
                lots: (c['lots'] ?? c.lots) !== undefined && (c['lots'] ?? c.lots) !== '' ? Number(c['lots'] ?? c.lots) : '',
                rolls: (c['rolls'] ?? c.rolls) !== undefined && (c['rolls'] ?? c.rolls) !== '' ? Number(c['rolls'] ?? c.rolls) : '',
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
      partComponent: '',
      description: '',
      color: '',
      unit: 'M',
      avgConsumption: '',
      netRequirement: 0,
      agreedW: '',
      agreedL: '',
      targetVendor: '',
      etd: todayIsoDate(),
      lots: '',
      rolls: '',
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
      partComponent: r.partComponent,
      description: r.description,
      color: r.color,
      unit: r.unit,
      avgConsumption: r.avgConsumption === '' ? 0 : Number(r.avgConsumption),
      netRequirement: r.netRequirement,
      agreedW: r.agreedW === '' ? 0 : Number(r.agreedW),
      agreedL: r.agreedL === '' ? 0 : Number(r.agreedL),
      targetVendor: r.targetVendor,
      etd: r.etd || '',
      lots: r.lots === '' ? null : Number(r.lots),
      rolls: r.rolls === '' ? null : Number(r.rolls),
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
    if (!this.styleId || !this.styleNo) {
      this.toast.show('Select a Style Number from Sampling', 'error');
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


