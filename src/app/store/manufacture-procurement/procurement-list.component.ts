import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import {
  Firestore,
  collection,
  collectionData,
  doc,
  addDoc,
  updateDoc,
  Timestamp,
  query,
  where,
  getDocs,
} from '@angular/fire/firestore';
import { ToastService } from '../../services/toast.service';

export interface PoLineItemRecord {
  material: string;
  color: string;
  category: string;
  unit: string;
  finalOrderQty: number;
  receivedQty: number;
  unitPrice: number;
  extTotal: number;
  agreedW: number;
  agreedL: number;
}

export interface PurchaseOrderRecord {
  id: string;
  poNumber: string;
  requirementSheetId: string;
  salesOrderNumber: string;
  styleNo: string;
  styleName: string;
  vendorName: string;
  lineItems: PoLineItemRecord[];
  totalAmount: number;
  status: string;
  createdAt: any;
}

export interface GrnLotRollDetail {
  index: number;
  color: string;
  agreedLen: number | '';
  recvLen: number | '';
  agreedWid: number | '';
  recvWid: number | '';
}

export interface GrnRecordLot {
  lotNumber: string;
  rolls: number;
  rollDetails?: GrnLotRollDetail[];
}

export interface GrnRecord {
  id: string;
  poId: string;
  poNumber: string;
  styleNo: string;
  challanNumber: string;
  invoiceNumber: string;
  gatePass: string;
  vehicleReg: string;
  receiptDate: string;
  storageLocation: string;
  items: { material: string; description: string; remaining: number; acceptQty: number; rejectQty: number; lots: GrnRecordLot[] }[];
  createdAt: any;
}

type GrnLotInput = {
  lotNumber: string;
  rolls: number;
  rollDetails: GrnLotRollDetail[];
};

@Component({
  selector: 'app-procurement-list',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './procurement-list.component.html',
  styleUrls: ['./procurement-list.component.css'],
})
export class ProcurementListComponent implements OnInit {
  storeId = '';
  loading = true;
  pos: PurchaseOrderRecord[] = [];
  grnsByPoId: Record<string, GrnRecord[]> = {};
  selectedPoIds = new Set<string>();

  vendorFilter = 'all';
  get vendorOptions(): string[] {
    return Array.from(new Set(this.pos.map((p) => p.vendorName).filter(Boolean)));
  }

  get filteredPos(): PurchaseOrderRecord[] {
    if (this.vendorFilter === 'all') return this.pos;
    return this.pos.filter((p) => p.vendorName === this.vendorFilter);
  }

  showViewPoModal = false;
  viewPo: PurchaseOrderRecord | null = null;

  showGrnHistoryModal = false;
  grnHistoryPo: PurchaseOrderRecord | null = null;

  showInitiateGrnModal = false;
  initiateGrnSelectedPoId = '';

  showCreateGrnModal = false;
  createGrnPo: PurchaseOrderRecord | null = null;
  createGrnChallan = '';
  createGrnInvoice = '';
  createGrnGatePass = '';
  createGrnVehicleReg = '';
  createGrnReceiptDate = new Date().toISOString().split('T')[0];
  createGrnStorageLocation = 'Main Warehouse';
  createGrnLineAccept: Record<number, number> = {};
  createGrnLineReject: Record<number, number> = {};
  createGrnLineLots: Record<number, GrnLotInput[]> = {};
  createGrnSubmitting = false;

  constructor(
    private route: ActivatedRoute,
    private firestore: Firestore,
    private toast: ToastService
  ) {}

  ngOnInit(): void {
    const slug =
      this.route?.parent?.parent?.snapshot?.paramMap?.get('slug') ??
      this.route?.parent?.snapshot?.paramMap?.get('slug') ??
      this.route?.snapshot?.paramMap?.get('slug');
    if (!slug) {
      this.toast.show('Invalid store', 'error');
      return;
    }
    this.storeId = slug;
    this.loadPos();
    this.loadGrns();
  }

  loadPos(): void {
    this.loading = true;
    const ref = collection(this.firestore, `stores/${this.storeId}/purchaseOrders`);
    collectionData(ref, { idField: 'id' }).subscribe({
      next: (rows: any[]) => {
        const mapped = rows.map((d) => ({
          id: d['id'],
          poNumber: String(d['poNumber'] ?? d['id']),
          requirementSheetId: String(d['requirementSheetId'] ?? ''),
          salesOrderNumber: String(d['salesOrderNumber'] ?? ''),
          styleNo: String(d['styleNo'] ?? ''),
          styleName: String(d['styleName'] ?? ''),
          vendorName: String(d['vendorName'] ?? ''),
          lineItems: (d['lineItems'] || []).map((l: any) => ({
            material: String(l['material'] ?? ''),
            color: String(l['color'] ?? ''),
            category: String(l['category'] ?? ''),
            unit: String(l['unit'] ?? ''),
            finalOrderQty: Number(l['finalOrderQty'] ?? 0) || 0,
            receivedQty: Number(l['receivedQty'] ?? 0) || 0,
            unitPrice: Number(l['unitPrice'] ?? 0) || 0,
            extTotal: Number(l['extTotal'] ?? 0) || 0,
            agreedW: Number(l['agreedW'] ?? 0) || 0,
            agreedL: Number(l['agreedL'] ?? 0) || 0,
          })),
          totalAmount: Number(d['totalAmount'] ?? 0) || 0,
          status: String(d['status'] ?? 'TRANSMITTED'),
          createdAt: d['createdAt'],
        }));
        this.pos = mapped.sort((a, b) => {
          const ta = a.createdAt?.toDate?.()?.getTime?.() ?? 0;
          const tb = b.createdAt?.toDate?.()?.getTime?.() ?? 0;
          return tb - ta;
        });
        this.loading = false;
      },
      error: (e) => {
        console.error(e);
        this.toast.show('Failed to load purchase orders', 'error');
        this.loading = false;
      },
    });
  }

  loadGrns(): void {
    const ref = collection(this.firestore, `stores/${this.storeId}/goodsReceiptNotes`);
    collectionData(ref, { idField: 'id' }).subscribe({
      next: (rows: any[]) => {
        const map: Record<string, GrnRecord[]> = {};
        for (const d of rows) {
          const poId = String(d['poId'] ?? '');
          if (!map[poId]) map[poId] = [];
          map[poId].push({
            id: d['id'],
            poId,
            poNumber: String(d['poNumber'] ?? ''),
            styleNo: String(d['styleNo'] ?? ''),
            challanNumber: String(d['challanNumber'] ?? ''),
            invoiceNumber: String(d['invoiceNumber'] ?? ''),
            gatePass: String(d['gatePass'] ?? ''),
            vehicleReg: String(d['vehicleReg'] ?? ''),
            receiptDate: String(d['receiptDate'] ?? ''),
            storageLocation: String(d['storageLocation'] ?? ''),
            items: (d['items'] || []).map((i: any) => ({
              material: String(i['material'] ?? ''),
              description: String(i['description'] ?? ''),
              remaining: Number(i['remaining'] ?? 0) || 0,
              acceptQty: Number(i['acceptQty'] ?? 0) || 0,
              rejectQty: Number(i['rejectQty'] ?? 0) || 0,
              lots: (i['lots'] || []).map((lot: any) => ({
                lotNumber: String(lot['lotNumber'] ?? ''),
                rolls: Number(lot['rolls'] ?? 0) || 0,
                rollDetails: (lot['rollDetails'] || []).map((rd: any, idx: number) => ({
                  index: Number(rd['index'] ?? idx + 1),
                  color: String(rd['color'] ?? ''),
                  agreedLen: (rd['agreedLen'] ?? rd.agreedLen) !== undefined ? Number(rd['agreedLen'] ?? rd.agreedLen) : '',
                  recvLen: (rd['recvLen'] ?? rd.recvLen) !== undefined ? Number(rd['recvLen'] ?? rd.recvLen) : '',
                  agreedWid: (rd['agreedWid'] ?? rd.agreedWid) !== undefined ? Number(rd['agreedWid'] ?? rd.agreedWid) : '',
                  recvWid: (rd['recvWid'] ?? rd.recvWid) !== undefined ? Number(rd['recvWid'] ?? rd.recvWid) : '',
                })),
              })),
            })),
            createdAt: d['createdAt'],
          });
        }
        this.grnsByPoId = map;
      },
    });
  }

  getGrnsForPo(poId: string): GrnRecord[] {
    return this.grnsByPoId[poId] || [];
  }

  getGrnTotalAccept(grn: GrnRecord): number {
    if (!grn.items?.length) return 0;
    return grn.items.reduce((s, i) => s + (Number(i.acceptQty) || 0), 0);
  }

  getSelectedPoForPreview(): PurchaseOrderRecord | null {
    if (!this.initiateGrnSelectedPoId) return null;
    return this.filteredPos.find((p) => p.id === this.initiateGrnSelectedPoId) ?? null;
  }

  getPoStatus(po: PurchaseOrderRecord): 'RECEIVED' | 'PARTIALLY RECEIVED' | 'IN TRANSIT' | 'PENDING' {
    let totalOrdered = 0;
    let totalReceived = 0;
    for (const line of po.lineItems) {
      totalOrdered += line.finalOrderQty;
      totalReceived += line.receivedQty;
    }
    if (totalReceived >= totalOrdered && totalOrdered > 0) return 'RECEIVED';
    if (totalReceived > 0) return 'PARTIALLY RECEIVED';
    return 'PENDING';
  }

  getPoTotalOrdered(po: PurchaseOrderRecord): number {
    return po.lineItems.reduce((s, l) => s + l.finalOrderQty, 0);
  }

  getPoTotalReceived(po: PurchaseOrderRecord): number {
    return po.lineItems.reduce((s, l) => s + l.receivedQty, 0);
  }

  getPoLengthAgRc(po: PurchaseOrderRecord): string {
    const hasLength = po.lineItems.some((l) => l.unit === 'METERS' || l.unit === 'M');
    if (!hasLength) return '—';
    const line = po.lineItems.find((l) => l.unit === 'METERS' || l.unit === 'M');
    if (!line) return '—';
    return `${line.receivedQty}/${line.finalOrderQty}`;
  }

  toggleSelectPo(poId: string): void {
    if (this.selectedPoIds.has(poId)) this.selectedPoIds.delete(poId);
    else this.selectedPoIds.add(poId);
    this.selectedPoIds = new Set(this.selectedPoIds);
  }

  openViewPo(po: PurchaseOrderRecord): void {
    this.viewPo = po;
    this.showViewPoModal = true;
  }

  closeViewPo(): void {
    this.showViewPoModal = false;
    this.viewPo = null;
  }

  openGrnHistory(po: PurchaseOrderRecord): void {
    this.grnHistoryPo = po;
    this.showGrnHistoryModal = true;
  }

  closeGrnHistory(): void {
    this.showGrnHistoryModal = false;
    this.grnHistoryPo = null;
  }

  openInitiateGrn(): void {
    this.initiateGrnSelectedPoId = '';
    this.showInitiateGrnModal = true;
  }

  closeInitiateGrn(): void {
    this.showInitiateGrnModal = false;
    this.initiateGrnSelectedPoId = '';
  }

  nextToCreateGrn(): void {
    if (!this.initiateGrnSelectedPoId) {
      this.toast.show('Select a purchase order to receive', 'error');
      return;
    }
    const po = this.pos.find((p) => p.id === this.initiateGrnSelectedPoId);
    if (!po) return;
    this.createGrnPo = po;
    this.createGrnChallan = `CH-${Date.now().toString().slice(-4)}`;
    this.createGrnInvoice = '';
    this.createGrnGatePass = `GP-${Date.now().toString().slice(-4)}`;
    this.createGrnVehicleReg = '';
    this.createGrnReceiptDate = new Date().toISOString().split('T')[0];
    this.createGrnStorageLocation = 'Main Warehouse';
    this.createGrnLineAccept = {};
    this.createGrnLineReject = {};
    this.createGrnLineLots = {};
    po.lineItems.forEach((_, i) => {
      this.createGrnLineAccept[i] = 0;
      this.createGrnLineReject[i] = 0;
      this.createGrnLineLots[i] = [{ lotNumber: 'L001', rolls: 0, rollDetails: [] }];
    });
    this.showInitiateGrnModal = false;
    this.showCreateGrnModal = true;
  }

  getRemainingForLine(po: PurchaseOrderRecord, lineIndex: number): number {
    const line = po.lineItems[lineIndex];
    if (!line) return 0;
    return Math.max(0, line.finalOrderQty - line.receivedQty);
  }

  addLotForLine(lineIndex: number): void {
    if (!this.createGrnLineLots[lineIndex]) {
      this.createGrnLineLots[lineIndex] = [];
    }
    const nextIndex = this.createGrnLineLots[lineIndex].length + 1;
    const code = `L${nextIndex.toString().padStart(3, '0')}`;
    this.createGrnLineLots[lineIndex].push({ lotNumber: code, rolls: 0, rollDetails: [] });
  }

  onLotRollsChange(lineIndex: number, lotIndex: number): void {
    const lots = this.createGrnLineLots[lineIndex];
    if (!lots) return;
    const lot = lots[lotIndex];
    if (!lot) return;
    const count = Math.max(0, Number(lot.rolls) || 0);
    lot.rolls = count;
    if (!lot.rollDetails) {
      lot.rollDetails = [];
    }
    if (lot.rollDetails.length < count) {
      for (let i = lot.rollDetails.length; i < count; i++) {
        lot.rollDetails.push({
          index: i + 1,
          color: '',
          agreedLen: '',
          recvLen: '',
          agreedWid: '',
          recvWid: '',
        });
      }
    } else if (lot.rollDetails.length > count) {
      lot.rollDetails.splice(count);
    }
  }

  closeCreateGrn(): void {
    this.showCreateGrnModal = false;
    this.createGrnPo = null;
  }

  private mapCategoryForInventory(rawCategory: string): string {
    const c = (rawCategory || '').toUpperCase();
    if (c.includes('TRIM')) return 'TRIMS';
    if (c.includes('PACK')) return 'PACKAGING';
    if (c.includes('ACCESS')) return 'ACCESSORIES';
    return 'FABRIC';
  }

  private async upsertInventoryFromGrnLine(
    po: PurchaseOrderRecord,
    line: PoLineItemRecord,
    acceptQty: number
  ): Promise<void> {
    if (!acceptQty || acceptQty <= 0) return;
    const category = this.mapCategoryForInventory(line.category);
    const itemName = line.material || '';
    const unit = line.unit || 'METERS';
    const color = line.color || '';
    const supplier = po.vendorName || '';
    const location = this.createGrnStorageLocation || '';
    const itemType = `${itemName} - ${category}`;

    const itemsRef = collection(this.firestore, `stores/${this.storeId}/manufactureInventoryItems`);
    const q = query(
      itemsRef,
      where('category', '==', category),
      where('itemName', '==', itemName),
      where('unit', '==', unit)
    );
    const snap = await getDocs(q);

    if (!snap.empty) {
      const docSnap = snap.docs[0];
      const data: any = docSnap.data() || {};
      const currentAvailable = Number(data['available'] ?? 0) || 0;
      const newAvailable = currentAvailable + acceptQty;
      await updateDoc(
        doc(this.firestore, `stores/${this.storeId}/manufactureInventoryItems/${docSnap.id}`),
        {
          available: newAvailable,
          supplier,
          location,
          color,
          updatedAt: Timestamp.now(),
        }
      );
    } else {
      await addDoc(itemsRef, {
        category,
        itemType,
        itemName,
        color,
        available: acceptQty,
        unit,
        reserved: 0,
        location,
        supplier,
        createdAt: Timestamp.now(),
      });
    }

    await addDoc(collection(this.firestore, `stores/${this.storeId}/manufactureInventoryReceipts`), {
      category,
      itemType,
      itemName,
      color,
      qty: acceptQty,
      unit,
      supplier,
      receiptDate: this.createGrnReceiptDate,
      reference: this.createGrnChallan || po.poNumber,
      location,
      remarks: `Auto from GRN for PO ${po.poNumber}`,
      createdAt: Timestamp.now(),
    });
  }

  async confirmAndPostGrn(): Promise<void> {
    if (!this.storeId || !this.createGrnPo) return;
    const po = this.createGrnPo;
    const items: { material: string; description: string; remaining: number; acceptQty: number; rejectQty: number; lots: GrnRecordLot[] }[] = [];
    const newReceivedQty: number[] = [];
    for (let i = 0; i < po.lineItems.length; i++) {
      const line = po.lineItems[i];
      const accept = Number(this.createGrnLineAccept[i]) || 0;
      const reject = Number(this.createGrnLineReject[i]) || 0;
      const remaining = Math.max(0, line.finalOrderQty - line.receivedQty);
      const lots = this.createGrnLineLots[i] && this.createGrnLineLots[i].length > 0
        ? this.createGrnLineLots[i]
        : [{ lotNumber: 'L001', rolls: 0, rollDetails: [] }];
      items.push({
        material: line.material,
        description: `${line.category}${line.color ? ', ' + line.color : ''}`,
        remaining,
        acceptQty: accept,
        rejectQty: reject,
        lots,
      });
      newReceivedQty.push(line.receivedQty + accept);
    }
    this.createGrnSubmitting = true;
    try {
      // Update stock & inventory based on accepted quantities
      for (let i = 0; i < po.lineItems.length; i++) {
        const accept = Number(this.createGrnLineAccept[i]) || 0;
        if (accept > 0) {
          await this.upsertInventoryFromGrnLine(po, po.lineItems[i], accept);
        }
      }

      await addDoc(collection(this.firestore, `stores/${this.storeId}/goodsReceiptNotes`), {
        poId: po.id,
        poNumber: po.poNumber,
        styleNo: po.styleNo,
        challanNumber: this.createGrnChallan.trim(),
        invoiceNumber: this.createGrnInvoice.trim(),
        gatePass: this.createGrnGatePass.trim(),
        vehicleReg: this.createGrnVehicleReg.trim(),
        receiptDate: this.createGrnReceiptDate,
        storageLocation: this.createGrnStorageLocation.trim(),
        items,
        createdAt: Timestamp.now(),
      });
      const updatedLineItems = po.lineItems.map((l, i) => ({
        ...l,
        receivedQty: newReceivedQty[i] ?? l.receivedQty,
      }));
      await updateDoc(doc(this.firestore, `stores/${this.storeId}/purchaseOrders/${po.id}`), {
        lineItems: updatedLineItems,
      });
      this.toast.show('GRN posted successfully', 'success');
      this.closeCreateGrn();
      this.loadPos();
      this.loadGrns();
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to post GRN', 'error');
    } finally {
      this.createGrnSubmitting = false;
    }
  }

  openCreateGrnForPo(po: PurchaseOrderRecord): void {
    this.createGrnPo = po;
    this.createGrnChallan = `CH-${Date.now().toString().slice(-4)}`;
    this.createGrnInvoice = '';
    this.createGrnGatePass = `GP-${Date.now().toString().slice(-4)}`;
    this.createGrnVehicleReg = '';
    this.createGrnReceiptDate = new Date().toISOString().split('T')[0];
    this.createGrnStorageLocation = 'Main Warehouse';
    this.createGrnLineAccept = {};
    this.createGrnLineReject = {};
    po.lineItems.forEach((_, i) => {
      this.createGrnLineAccept[i] = 0;
      this.createGrnLineReject[i] = 0;
    });
    this.showCreateGrnModal = true;
  }

  approveSelection(): void {
    this.toast.show('Approve selection feature can be wired to your workflow', 'info');
  }
}
