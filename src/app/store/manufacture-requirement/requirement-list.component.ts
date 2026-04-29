import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import {
  Firestore,
  collection,
  getDocs,
  doc,
  updateDoc,
  deleteDoc,
} from '@angular/fire/firestore';
import { ToastService } from '../../services/toast.service';
import { RequirementFormComponent } from './requirement-form.component';
import {
  ProcurementWorkspaceComponent,
  type VendorGroup,
  type PoLineItem,
} from './procurement-workspace.component';

export type RequirementStatus = 'DRAFT' | 'APPROVED';

type InventoryCategory = 'FABRIC' | 'TRIMS' | 'PACKAGING' | 'ACCESSORIES';

interface RequirementComponentDisplay {
  id: number;
  category: InventoryCategory;
  material: string;
  color: string;
  jobRequirement: string;
  required: number;
  unit: string;
  agreedW: number;
  agreedL: number;
  drop: boolean;
  vendor: string;
  etd: string;
}

interface InventoryMini {
  id: string;
  category: InventoryCategory;
  itemName: string;
  available: number;
  unit: string;
}

export type PoStatusType = 'PENDING' | 'PO_GENERATED';

export interface RequirementSheetRecord {
  id: string;
  salesOrderId: string;
  salesOrderNumber: string;
  styleId: string;
  styleNo: string;
  styleName: string;
  targetQty: number;
  buyerEntity: string;
  status: RequirementStatus;
  poStatus: PoStatusType;
  source?: string;
  sourceLabel?: string;
  sourceByName?: string;
  sourceByRole?: string;
  createdAt?: Date;
  updatedAt?: Date;
  materialCategories: string[];
  components: RequirementComponentDisplay[];
}

@Component({
  selector: 'app-requirement-list',
  standalone: true,
  imports: [CommonModule, FormsModule, RequirementFormComponent, ProcurementWorkspaceComponent],
  templateUrl: './requirement-list.component.html',
  styleUrls: ['./requirement-list.component.css'],
})
export class RequirementListComponent implements OnInit {
  storeId = '';
  loading = true;
  sheets: RequirementSheetRecord[] = [];
  inventoryItems: InventoryMini[] = [];

  searchQuery = '';
  salesOrderFilter = 'all';
  styleFilter = 'all';
  categoryFilter = 'all';
  statusFilter: '' | RequirementStatus = '';
  isSamplingJobCardView = false;

  showCreateModal = false;
  showViewModal = false;
  viewSheetId: string | null = null;
  showEditModal = false;
  editSheetId: string | null = null;

  showGeneratePoModal = false;
  poModalData: {
    styleNo: string;
    styleName: string;
    sheetId: string;
    salesOrderNumber: string;
    vendorGroups: VendorGroup[];
  } | null = null;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private firestore: Firestore,
    private toast: ToastService
  ) {}

  ngOnInit(): void {
    const slug =
      this.route.parent?.parent?.snapshot.paramMap.get('slug') ??
      this.route.parent?.snapshot.paramMap.get('slug') ??
      this.route.snapshot.paramMap.get('slug');
    if (!slug) {
      this.toast.show('Invalid store', 'error');
      return;
    }
    this.isSamplingJobCardView = this.router.url.includes('/manufacture-job-requirement');
    this.storeId = slug;
    this.loadSheets();
    this.loadInventory();
  }

  async loadSheets(): Promise<void> {
    this.loading = true;
    const ref = collection(this.firestore, `stores/${this.storeId}/requirementSheets`);
    try {
      const snap = await getDocs(ref);
      const rows = snap.docs.map(d => ({ id: d.id, ...d.data() as any }));
      this.sheets = rows.map((d) => {
        const createdAtRaw = d['createdAt']?.toDate?.() ?? d['createdAt'] ?? null;
        const updatedAtRaw = d['updatedAt']?.toDate?.() ?? d['updatedAt'] ?? null;
        const rawComponents = d['components'] || [];
        const categories = Array.isArray(rawComponents)
          ? Array.from(
              new Set(
                rawComponents
                  .map((c: any) => String(c['category'] ?? '').toUpperCase())
                  .filter(Boolean)
              )
            )
          : [];
        const components: RequirementComponentDisplay[] = Array.isArray(rawComponents)
          ? rawComponents.map((c: any, idx: number) => ({
              id: idx + 1,
              category: (String(c['category'] ?? 'FABRIC').toUpperCase() as InventoryCategory) || 'FABRIC',
              material: String(c['description'] ?? ''),
              color: String(c['color'] ?? ''),
              jobRequirement: String(c['jobRequirement'] ?? ''),
              required: Number(c['netRequirement'] ?? 0) || 0,
              unit: String(c['unit'] ?? 'METERS'),
              agreedW: Number(c['agreedW'] ?? 0) || 0,
              agreedL: Number(c['agreedL'] ?? 0) || 0,
              drop: !!c['drop'],
              vendor: String(c['targetVendor'] ?? ''),
              etd: String(c['etd'] ?? ''),
            }))
          : [];
        return {
          id: d['id'],
          salesOrderId: String(d['salesOrderId'] ?? ''),
          salesOrderNumber: String(d['salesOrderNumber'] ?? ''),
          styleId: String(d['styleId'] ?? ''),
          styleNo: String(d['styleNo'] ?? ''),
          styleName: String(d['styleName'] ?? ''),
          targetQty: Number(d['targetQty']) || 0,
          buyerEntity: String(d['buyerEntity'] ?? ''),
          status: (d['status'] as RequirementStatus) || 'DRAFT',
          poStatus: d['poStatus'] === 'PO_GENERATED' ? 'PO_GENERATED' : 'PENDING',
          source: String(d['source'] ?? ''),
          sourceLabel: String(d['sourceLabel'] ?? ''),
          sourceByName: String(d['sourceByName'] ?? ''),
          sourceByRole: String(d['sourceByRole'] ?? ''),
          createdAt: createdAtRaw ? new Date(createdAtRaw) : undefined,
          updatedAt: updatedAtRaw ? new Date(updatedAtRaw) : undefined,
          materialCategories: categories,
          components,
        };
      });
      this.sheets.sort((a, b) => {
        const aTime = a.updatedAt?.getTime() || a.createdAt?.getTime() || 0;
        const bTime = b.updatedAt?.getTime() || b.createdAt?.getTime() || 0;
        return bTime - aTime;
      });
      this.loading = false;
    } catch(e) {
      console.error(e);
      this.toast.show('Failed to load requirement sheets', 'error');
      this.loading = false;
    }
  }

  private async loadInventory(): Promise<void> {
    const ref = collection(this.firestore, `stores/${this.storeId}/manufactureInventoryItems`);
    try {
      const snap = await getDocs(ref);
      const rows = snap.docs.map(d => ({ id: d.id, ...d.data() as any }));
      this.inventoryItems = rows.map((d) => ({
        id: d['id'],
        category: (String(d['category'] ?? 'FABRIC').toUpperCase() as InventoryCategory) || 'FABRIC',
        itemName: String(d['itemName'] ?? ''),
        available: Number(d['available'] ?? 0) || 0,
        unit: String(d['unit'] ?? 'METERS'),
      }));
    } catch(e) {
      console.error(e);
      this.toast.show('Failed to load inventory for requirements', 'error');
    }
  }

  get filteredSheets(): RequirementSheetRecord[] {
    let list = [...this.sheets];

    if (this.isSamplingJobCardView) {
      list = list.filter(
        (s) => (s.source || '').trim().toLowerCase() === 'sampling_fabric_requirement' || (s.id || '').startsWith('sampling_')
      );
    }

    if (this.searchQuery?.trim()) {
      const q = this.searchQuery.trim().toLowerCase();
      list = list.filter(
        (s) =>
          s.salesOrderNumber.toLowerCase().includes(q) ||
          s.styleNo.toLowerCase().includes(q) ||
          s.styleName.toLowerCase().includes(q) ||
          s.buyerEntity.toLowerCase().includes(q)
      );
    }

    if (this.salesOrderFilter !== 'all') {
      list = list.filter((s) => s.salesOrderNumber === this.salesOrderFilter);
    }

    if (this.styleFilter !== 'all') {
      list = list.filter((s) => s.styleNo === this.styleFilter);
    }

    if (this.categoryFilter !== 'all') {
      list = list.filter((s) => s.materialCategories.includes(this.categoryFilter));
    }

    if (this.statusFilter) {
      list = list.filter((s) => s.status === this.statusFilter);
    }

    return list;
  }

  get pageTitle(): string {
    return this.isSamplingJobCardView ? 'Sampling Job Card' : 'Requirement Sheets & BOM Planning';
  }

  get pageSubtitle(): string {
    return this.isSamplingJobCardView
      ? 'Sampling se aayi job requirements aur procurement status track karein'
      : 'Manage material allocations and identify procurement needs';
  }

  isSamplingSource(sheet: RequirementSheetRecord): boolean {
    const src = String(sheet.source || '').trim().toLowerCase();
    return src === 'sampling_fabric_requirement' || (sheet.id || '').startsWith('sampling_');
  }

  openManualSamplingJobCardRaise(): void {
    if (!this.storeId) return;
    this.router.navigate(['/stores', this.storeId, 'manufacture-job-cards', 'raise']);
  }

  getInStockFor(comp: RequirementComponentDisplay): number {
    const match = this.inventoryItems.find(
      (it) =>
        it.category === comp.category &&
        it.unit.toLowerCase() === comp.unit.toLowerCase() &&
        it.itemName.trim().toLowerCase() === comp.material.trim().toLowerCase()
    );
    return match?.available ?? 0;
  }

  getShortageFor(comp: RequirementComponentDisplay): number {
    const inStock = this.getInStockFor(comp);
    const shortage = comp.required - inStock;
    return shortage > 0 ? shortage : 0;
  }

  get salesOrderOptions(): string[] {
    return Array.from(new Set(this.sheets.map((s) => s.salesOrderNumber).filter(Boolean)));
  }

  get styleOptions(): string[] {
    let list = this.sheets;
    if (this.salesOrderFilter !== 'all') {
      list = list.filter((s) => s.salesOrderNumber === this.salesOrderFilter);
    }
    return Array.from(new Set(list.map((s) => s.styleNo).filter(Boolean)));
  }

  openCreateModal(): void {
    this.showViewModal = false;
    this.showEditModal = false;
    this.viewSheetId = null;
    this.editSheetId = null;
    this.showCreateModal = true;
  }

  closeCreateModal(): void {
    this.showCreateModal = false;
  }

  openViewModal(sheet: RequirementSheetRecord): void {
    this.showCreateModal = false;
    this.showEditModal = false;
    this.editSheetId = null;
    this.viewSheetId = sheet.id;
    this.showViewModal = true;
  }

  closeViewModal(): void {
    this.showViewModal = false;
    this.viewSheetId = null;
  }

  openEditModal(sheet: RequirementSheetRecord): void {
    this.showCreateModal = false;
    this.showViewModal = false;
    this.viewSheetId = null;
    this.editSheetId = sheet.id;
    this.showEditModal = true;
  }

  closeEditModal(): void {
    this.showEditModal = false;
    this.editSheetId = null;
  }

  onSheetSaved(): void {
    this.closeCreateModal();
    this.closeEditModal();
    this.loadSheets();
  }

  private hasMissingBuyerOrVendor(sheet: RequirementSheetRecord): { missingBuyer: boolean; missingVendor: boolean } {
    const missingBuyer = !(sheet.buyerEntity || '').trim();
    const missingVendor = (sheet.components || []).some((comp) => {
      if (comp.drop) return false;
      if (Number(comp.required || 0) <= 0) return false;
      return !(comp.vendor || '').trim();
    });
    return { missingBuyer, missingVendor };
  }

  async approveSheet(sheet: RequirementSheetRecord): Promise<void> {
    if (!this.storeId) return;
    if (sheet.status === 'APPROVED') return;
    const { missingBuyer, missingVendor } = this.hasMissingBuyerOrVendor(sheet);
    if (missingBuyer || missingVendor) {
      if (missingBuyer && missingVendor) {
        this.toast.show('Fill Buyer Entity and Vendor / Supplier details before approving', 'error');
      } else if (missingBuyer) {
        this.toast.show('Fill Buyer Entity before approving', 'error');
      } else {
        this.toast.show('Fill Vendor / Supplier details before approving', 'error');
      }
      return;
    }
    try {
      await updateDoc(doc(this.firestore, `stores/${this.storeId}/requirementSheets/${sheet.id}`), {
        status: 'APPROVED',
      });
      this.toast.show('Requirement sheet approved', 'success');
      this.loadSheets();
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to approve sheet', 'error');
    }
  }

  generatePo(sheet: RequirementSheetRecord): void {
    const { missingBuyer, missingVendor } = this.hasMissingBuyerOrVendor(sheet);
    if (missingBuyer || missingVendor) {
      if (missingBuyer && missingVendor) {
        this.toast.show('Fill Buyer Entity and Vendor / Supplier details before PO generation', 'error');
      } else if (missingBuyer) {
        this.toast.show('Fill Buyer Entity before PO generation', 'error');
      } else {
        this.toast.show('Fill Vendor / Supplier details before PO generation', 'error');
      }
      return;
    }
    if (sheet.status !== 'APPROVED') {
      this.toast.show('Approve the sheet before generating PO', 'info');
      return;
    }
    if (sheet.poStatus === 'PO_GENERATED') {
      this.toast.show('PO already generated for this sheet', 'info');
      return;
    }
    const vendorMap = new Map<string, PoLineItem[]>();
    for (const comp of sheet.components || []) {
      if (comp.drop) continue;
      const shortage = this.getShortageFor(comp);
      if (shortage <= 0) continue;
      const vendorName = (comp.vendor || '').trim() || 'Unassigned';
      const line: PoLineItem = {
        material: comp.material,
        color: comp.color || '',
        category: comp.category,
        agreedW: comp.agreedW || 0,
        agreedL: comp.agreedL || 0,
        unit: comp.unit || 'METERS',
        shortage,
        unitPrice: 0,
        finalOrderQty: shortage,
      };
      const list = vendorMap.get(vendorName) ?? [];
      list.push(line);
      vendorMap.set(vendorName, list);
    }
    const vendorGroups: VendorGroup[] = Array.from(vendorMap.entries()).map(([vendorName, lines]) => ({
      vendorName,
      lines,
    }));
    if (vendorGroups.length === 0) {
      this.toast.show('No shortage items to generate PO. Add components with shortage and target vendor.', 'info');
      return;
    }
    this.poModalData = {
      styleNo: sheet.styleNo,
      styleName: sheet.styleName,
      sheetId: sheet.id,
      salesOrderNumber: sheet.salesOrderNumber || '',
      vendorGroups,
    };
    this.showGeneratePoModal = true;
  }

  closeGeneratePoModal(): void {
    this.showGeneratePoModal = false;
    this.poModalData = null;
  }

  onPoTransmitted(): void {
    this.loadSheets();
    this.closeGeneratePoModal();
  }

  async deleteSheet(sheet: RequirementSheetRecord): Promise<void> {
    if (!this.storeId) return;
    if (!confirm(`Delete requirement sheet for ${sheet.styleNo}?`)) return;
    try {
      await deleteDoc(doc(this.firestore, `stores/${this.storeId}/requirementSheets/${sheet.id}`));
      this.toast.show('Requirement sheet deleted', 'success');
      this.loadSheets();
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to delete sheet', 'error');
    }
  }
}

