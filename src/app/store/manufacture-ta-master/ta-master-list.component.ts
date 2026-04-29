import { Component, OnInit, ViewEncapsulation } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import {
  Firestore,
  collection,
  getDocs,
  doc,
  getDoc,
  deleteDoc,
} from '@angular/fire/firestore';
import { ToastService } from '../../services/toast.service';
import { TaMasterFormComponent } from './ta-master-form.component';
import { TaSheetDownloadService, TaSheetDownloadData } from './ta-sheet-download.service';

export interface TaSheetRecord {
  id: string;
  taNumber: string;
  salesOrderId: string;
  salesOrderNumber: string;
  linkedStyles: string;
  buyerEntity: string;
  deadline: string;
  creationDate: string;
  masterDispatchDate?: string;
  createdAt?: Date;
}

@Component({
  selector: 'app-ta-master-list',
  standalone: true,
  imports: [CommonModule, FormsModule, TaMasterFormComponent],
  templateUrl: './ta-master-list.component.html',
  styleUrls: ['./ta-master-list.component.css'],
  encapsulation: ViewEncapsulation.None
})
export class TaMasterListComponent implements OnInit {
  storeId = '';
  loading = true;
  sheets: TaSheetRecord[] = [];
  searchQuery = '';
  showCreateModal = false;
  showViewModal = false;
  viewSheetId: string | null = null;
  showEditModal = false;
  editSheetId: string | null = null;

  constructor(
    private route: ActivatedRoute,
    private firestore: Firestore,
    private toast: ToastService,
    private taDownload: TaSheetDownloadService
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

  async loadSheets(): Promise<void> {
    this.loading = true;
    const ref = collection(this.firestore, `stores/${this.storeId}/taSheets`);
    try {
      const snap = await getDocs(ref);
      const rows = snap.docs.map(d => ({ id: d.id, ...d.data() as any }));
      this.sheets = rows.map((d) => {
        const created = d['createdAt']?.toDate?.() ?? d['createdAt'] ?? null;
        const linked = d['linkedStyles'] || [];
        const styleNames = Array.isArray(linked)
          ? linked.map((s: any) => s.styleNo || s.sampleName || '').filter(Boolean)
          : [];
        return {
          id: d['id'],
          taNumber: String(d['taNumber'] ?? ''),
          salesOrderId: String(d['salesOrderId'] ?? ''),
          salesOrderNumber: String(d['salesOrderNumber'] ?? ''),
          linkedStyles: styleNames.join(', ') || '—',
          buyerEntity: String(d['buyerEntity'] ?? ''),
          deadline: String(d['overallOrderDeadline'] ?? d['deadline'] ?? ''),
          creationDate: String(d['creationDate'] ?? ''),
          masterDispatchDate: d['masterDispatchDate'] ? String(d['masterDispatchDate']) : undefined,
          createdAt: created ? new Date(created) : undefined,
        };
      });
      this.loading = false;
    } catch(e) {
      console.error(e);
      this.toast.show('Failed to load T&A sheets', 'error');
      this.loading = false;
    }
  }

  get filteredSheets(): TaSheetRecord[] {
    if (!this.searchQuery?.trim()) return this.sheets;
    const q = this.searchQuery.trim().toLowerCase();
    return this.sheets.filter(
      (s) =>
        s.taNumber.toLowerCase().includes(q) ||
        s.salesOrderNumber.toLowerCase().includes(q) ||
        s.buyerEntity.toLowerCase().includes(q) ||
        s.linkedStyles.toLowerCase().includes(q)
    );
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

  openViewModal(sheet: TaSheetRecord): void {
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

  openEditModal(sheet: TaSheetRecord): void {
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

  async downloadSheet(sheet: TaSheetRecord): Promise<void> {
    if (!this.storeId) return;
    try {
      const snap = await getDoc(doc(this.firestore, `stores/${this.storeId}/taSheets/${sheet.id}`));
      if (!snap.exists()) {
        this.toast.show('T&A sheet not found', 'error');
        return;
      }
      const d = snap.data() as any;
      const linkedStyles = (d['linkedStyles'] || []).map((s: any) => ({
        styleNo: String(s['styleNo'] ?? s.styleNo ?? ''),
        sampleName: String(s['sampleName'] ?? s.sampleName ?? ''),
        totalQty: Number(s['totalQty'] ?? s.totalQty) || 0,
      }));
      const procurementWorkflow = (d['procurementWorkflow'] || []).map((r: any, i: number) => ({
        srNo: i + 1,
        aggregateQuantity: Number(r['aggregateQuantity'] ?? r.aggregateQuantity) || 0,
        reqSheetDate: String(r['reqSheetDate'] ?? r.reqSheetDate ?? ''),
        approvedDate: String(r['approvedDate'] ?? r.approvedDate ?? ''),
        poRaisedDate: String(r['poRaisedDate'] ?? r.poRaisedDate ?? ''),
        poDeliveryDate: String(r['poDeliveryDate'] ?? r.poDeliveryDate ?? ''),
      }));
      const productionCycle = (d['productionCycle'] || []).map((r: any) => ({
        stepName: String(r['stepName'] ?? r.stepName ?? ''),
        active: !!r['active'],
        batchStartDate: String(r['batchStartDate'] ?? r.batchStartDate ?? ''),
        targetCompletionDate: String(r['targetCompletionDate'] ?? r.targetCompletionDate ?? ''),
      }));
      const data: TaSheetDownloadData = {
        taNumber: String(d['taNumber'] ?? sheet.taNumber),
        salesOrderNumber: String(d['salesOrderNumber'] ?? sheet.salesOrderNumber),
        creationDate: String(d['creationDate'] ?? ''),
        buyerEntity: String(d['buyerEntity'] ?? ''),
        overallOrderDeadline: String(d['overallOrderDeadline'] ?? d['deadline'] ?? ''),
        masterDispatchDate: String(d['masterDispatchDate'] ?? ''),
        linkedStyles,
        procurementWorkflow,
        productionCycle,
      };
      await this.taDownload.downloadTaSheet(data);
      this.toast.show('T&A sheet downloaded', 'success');
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to download T&A sheet', 'error');
    }
  }

  async deleteSheet(sheet: TaSheetRecord, event?: MouseEvent): Promise<void> {
    if (event) event.stopPropagation();
    if (!this.storeId || !confirm(`Delete T&A sheet "${sheet.taNumber}"?`)) return;
    try {
      await deleteDoc(doc(this.firestore, `stores/${this.storeId}/taSheets/${sheet.id}`));
      this.toast.show('T&A sheet deleted', 'success');
      this.loadSheets();
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to delete T&A sheet', 'error');
    }
  }
}
