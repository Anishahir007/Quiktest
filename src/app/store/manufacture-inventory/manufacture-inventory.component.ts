import { Component, OnInit, ViewEncapsulation } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import {
  Firestore,
  collection,
  getDocs,
  addDoc,
  doc,
  updateDoc,
} from '@angular/fire/firestore';
import { ToastService } from '../../services/toast.service';

type InventoryCategory = 'FABRIC' | 'TRIMS' | 'PACKAGING' | 'ACCESSORIES';

export interface ManufactureInventoryItem {
  id: string;
  category: InventoryCategory;
  itemType: string;
  itemName: string;
  color: string;
  available: number;
  unit: string;
  reserved: number;
  location: string;
  status: 'IN_STOCK' | 'REFILL_NEEDED';
  supplier: string;
}

@Component({
  selector: 'app-manufacture-inventory',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './manufacture-inventory.component.html',
  styleUrls: ['./manufacture-inventory.component.css'],
  encapsulation: ViewEncapsulation.None
})
export class ManufactureInventoryComponent implements OnInit {
  storeId = '';
  loading = true;

  items: ManufactureInventoryItem[] = [];

  activeTab: 'ALL' | InventoryCategory = 'ALL';

  showInwardModal = false;
  inwardCategory: InventoryCategory = 'FABRIC';
  inwardType = '';
  inwardName = '';
  inwardColor = '';
  inwardQty = 0;
  inwardUnit = 'METERS';
  inwardGsm = '';
  inwardLotNumber = '';
  inwardRollQty = '';
  inwardMeter = '';
  inwardSupplier = '';
  inwardReceiptDate = new Date().toISOString().split('T')[0];
  inwardReference = '';
  inwardLocation = '';
  inwardRemarks = '';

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
    this.loadInventory();
  }

  async loadInventory(): Promise<void> {
    this.loading = true;
    const ref = collection(this.firestore, `stores/${this.storeId}/manufactureInventoryItems`);
    try {
      const snap = await getDocs(ref);
      this.items = snap.docs.map(d => {
        const data = d.data() as any;
        const available = Number(data['available']) || 0;
        const status: 'IN_STOCK' | 'REFILL_NEEDED' = available > 0 ? 'IN_STOCK' : 'REFILL_NEEDED';
        return {
          id: d.id,
          category: (String(data['category'] ?? 'FABRIC').toUpperCase() as InventoryCategory) || 'FABRIC',
          itemType: String(data['itemType'] ?? ''),
          itemName: String(data['itemName'] ?? ''),
          color: String(data['color'] ?? ''),
          available,
          unit: String(data['unit'] ?? 'METERS'),
          reserved: Number(data['reserved']) || 0,
          location: String(data['location'] ?? ''),
          status,
          supplier: String(data['supplier'] ?? ''),
        };
      });
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to load inventory', 'error');
    } finally {
      this.loading = false;
    }
  }

  get filteredItems(): ManufactureInventoryItem[] {
    if (this.activeTab === 'ALL') return this.items;
    return this.items.filter((i) => i.category === this.activeTab);
  }

  setTab(tab: 'ALL' | InventoryCategory): void {
    this.activeTab = tab;
  }

  openInwardModal(): void {
    this.resetInwardForm();
    this.showInwardModal = true;
  }

  closeInwardModal(): void {
    this.showInwardModal = false;
  }

  private resetInwardForm(): void {
    this.inwardCategory = 'FABRIC';
    this.inwardType = '';
    this.inwardName = '';
    this.inwardColor = '';
    this.inwardQty = 0;
    this.inwardUnit = 'METERS';
    this.inwardGsm = '';
    this.inwardLotNumber = '';
    this.inwardRollQty = '';
    this.inwardMeter = '';
    this.inwardSupplier = '';
    this.inwardReceiptDate = new Date().toISOString().split('T')[0];
    this.inwardReference = '';
    this.inwardLocation = '';
    this.inwardRemarks = '';
  }

  async confirmReceipt(): Promise<void> {
    if (!this.storeId) return;
    if (!this.inwardName.trim()) {
      this.toast.show('Enter item name', 'error');
      return;
    }
    if (this.inwardQty <= 0) {
      this.toast.show('Enter a valid inward quantity', 'error');
      return;
    }

    const keyMatch = (it: ManufactureInventoryItem) =>
      it.category === this.inwardCategory &&
      it.itemType.toLowerCase() === this.inwardType.trim().toLowerCase() &&
      it.itemName.toLowerCase() === this.inwardName.trim().toLowerCase() &&
      it.unit.toLowerCase() === this.inwardUnit.toLowerCase();

    const existing = this.items.find(keyMatch);

    try {
      if (existing) {
        const newAvailable = existing.available + this.inwardQty;
        await updateDoc(
          doc(this.firestore, `stores/${this.storeId}/manufactureInventoryItems/${existing.id}`),
          {
            available: newAvailable,
            supplier: this.inwardSupplier,
            location: this.inwardLocation,
            color: this.inwardColor.trim(),
            updatedAt: new Date(),
          }
        );
      } else {
        await addDoc(collection(this.firestore, `stores/${this.storeId}/manufactureInventoryItems`), {
          category: this.inwardCategory,
          itemType: this.inwardType.trim(),
          itemName: this.inwardName.trim(),
          color: this.inwardColor.trim(),
          available: this.inwardQty,
          unit: this.inwardUnit,
          reserved: 0,
          location: this.inwardLocation,
          supplier: this.inwardSupplier,
          gsm: this.inwardGsm,
          lotNumber: this.inwardLotNumber,
          rollQty: this.inwardRollQty,
          meter: this.inwardMeter,
          receiptDate: this.inwardReceiptDate,
          reference: this.inwardReference,
          remarks: this.inwardRemarks,
          createdAt: new Date(),
        });
      }

      await addDoc(collection(this.firestore, `stores/${this.storeId}/manufactureInventoryReceipts`), {
        category: this.inwardCategory,
        itemType: this.inwardType.trim(),
        itemName: this.inwardName.trim(),
        color: this.inwardColor.trim(),
        qty: this.inwardQty,
        unit: this.inwardUnit,
        gsm: this.inwardGsm,
        lotNumber: this.inwardLotNumber,
        rollQty: this.inwardRollQty,
        meter: this.inwardMeter,
        supplier: this.inwardSupplier,
        receiptDate: this.inwardReceiptDate,
        reference: this.inwardReference,
        location: this.inwardLocation,
        remarks: this.inwardRemarks,
        createdAt: new Date(),
      });

      this.toast.show('Stock receipt saved', 'success');
      this.closeInwardModal();
      this.loadInventory();
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to save stock receipt', 'error');
    }
  }
}

