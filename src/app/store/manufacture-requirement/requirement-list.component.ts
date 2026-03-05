import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import {
  Firestore,
  collection,
  collectionData,
  doc,
  updateDoc,
  deleteDoc,
} from '@angular/fire/firestore';
import { ToastService } from '../../services/toast.service';
import { RequirementFormComponent } from './requirement-form.component';

export type RequirementStatus = 'DRAFT' | 'APPROVED';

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
  materialCategories: string[];
}

@Component({
  selector: 'app-requirement-list',
  standalone: true,
  imports: [CommonModule, FormsModule, RequirementFormComponent],
  templateUrl: './requirement-list.component.html',
  styleUrls: ['./requirement-list.component.css'],
})
export class RequirementListComponent implements OnInit {
  storeId = '';
  loading = true;
  sheets: RequirementSheetRecord[] = [];

  searchQuery = '';
  salesOrderFilter = 'all';
  styleFilter = 'all';
  categoryFilter = 'all';
  statusFilter: '' | RequirementStatus = '';

  showCreateModal = false;
  showViewModal = false;
  viewSheetId: string | null = null;
  showEditModal = false;
  editSheetId: string | null = null;

  constructor(
    private route: ActivatedRoute,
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
    this.storeId = slug;
    this.loadSheets();
  }

  loadSheets(): void {
    this.loading = true;
    const ref = collection(this.firestore, `stores/${this.storeId}/requirementSheets`);
    collectionData(ref, { idField: 'id' }).subscribe({
      next: (rows: any[]) => {
        this.sheets = rows.map((d) => {
          const components = d['components'] || [];
          const categories = Array.isArray(components)
            ? Array.from(
                new Set(
                  components
                    .map((c: any) => String(c['category'] ?? '').toUpperCase())
                    .filter(Boolean)
                )
              )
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
            materialCategories: categories,
          };
        });
        this.loading = false;
      },
      error: (e) => {
        console.error(e);
        this.toast.show('Failed to load requirement sheets', 'error');
        this.loading = false;
      },
    });
  }

  get filteredSheets(): RequirementSheetRecord[] {
    let list = [...this.sheets];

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

  async approveSheet(sheet: RequirementSheetRecord): Promise<void> {
    if (!this.storeId) return;
    if (sheet.status === 'APPROVED') return;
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
    if (sheet.status !== 'APPROVED') {
      this.toast.show('Approve the sheet before generating PO', 'info');
      return;
    }
    this.toast.show('PO generation from requirement sheet will be added soon.', 'info');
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

