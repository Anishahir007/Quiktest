import { Component, OnInit } from '@angular/core';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import {
  Firestore,
  collection,
  doc,
  getDocs,
  query,
  orderBy,
  setDoc,
  deleteDoc,
  Timestamp
} from '@angular/fire/firestore';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { v4 as uuidv4 } from 'uuid';
import { ToastService } from '../../../services/toast.service';
import { DynamicTableComponent } from '../../dynamic-table/dynamic-table.component';

export type TransportMode =
  | 'Road'
  | 'Rail'
  | 'Air'
  | 'Courier'
  | 'FTL'
  | 'PTL'
  | 'Sea'
  | 'Multimodal'
  | 'Other';

@Component({
  selector: 'app-transport-master',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, DynamicTableComponent],
  templateUrl: './transport-master.component.html',
  styleUrl: './transport-master.component.css'
})
export class TransportMasterComponent implements OnInit {
  storeId = '';
  loading = true;
  saving = false;
  searchTerm = '';
  modeFilter: '' | TransportMode = '';

  rows: TransportMasterRow[] = [];
  filtered: Array<TransportMasterRow & { activeLabel: string }> = [];
  tableColumns = [
    { label: 'Name', field: 'name' },
    { label: 'Phone', field: 'phone' },
    { label: 'GST No.', field: 'gstNumber' },
    { label: 'Mode', field: 'mode' },
    { label: 'City', field: 'city' },
    { label: 'State', field: 'state' },
    { label: 'Active', field: 'activeLabel' }
  ];
  tableActions = [
    { label: 'Edit', click: (row: TransportMasterRow) => this.openEdit(row), class: 'text-primary' },
    { label: 'Delete', click: (row: TransportMasterRow) => this.remove(row), class: 'text-danger' }
  ];

  showModal = false;
  editingId: string | null = null;
  form = this.emptyForm();

  readonly modeOptions: TransportMode[] = [
    'Road',
    'Rail',
    'Air',
    'Courier',
    'FTL',
    'PTL',
    'Sea',
    'Multimodal',
    'Other'
  ];

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private firestore: Firestore,
    private toast: ToastService
  ) {}

  private emptyForm() {
    return {
      name: '',
      phone: '',
      gstNumber: '',
      mode: 'Road' as TransportMode,
      city: '',
      state: '',
      address: '',
      notes: '',
      active: true
    };
  }

  async ngOnInit(): Promise<void> {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    if (!slug) {
      this.toast.show('Invalid store', 'error');
      return;
    }
    this.storeId = slug;
    await this.load();
  }

  private collectionPath(): string {
    return `stores/${this.storeId}/transportMasters`;
  }

  async load(): Promise<void> {
    this.loading = true;
    try {
      const ref = collection(this.firestore, this.collectionPath());
      const q = query(ref, orderBy('name'));
      const snap = await getDocs(q);
      this.rows = snap.docs.map((d) => this.mapDoc(d.id, d.data()));
      this.applyFilter();
    } catch (e) {
      console.error(e);
      this.toast.show('Could not load transporters. Add a Firestore index on transportMasters if prompted.', 'error');
      this.rows = [];
      this.filtered = [];
    } finally {
      this.loading = false;
    }
  }

  private mapDoc(id: string, data: Record<string, unknown>): TransportMasterRow {
    return {
      id,
      name: String(data['name'] || ''),
      phone: String(data['phone'] || ''),
      gstNumber: String(data['gstNumber'] || ''),
      mode: (String(data['mode'] || 'Road') as TransportMode) || 'Road',
      city: String(data['city'] || ''),
      state: String(data['state'] || ''),
      address: String(data['address'] || ''),
      notes: String(data['notes'] || ''),
      active: data['active'] !== false,
      updatedAt: data['updatedAt'] as Timestamp | undefined
    };
  }

  applyFilter(): void {
    const q = this.searchTerm.trim().toLowerCase();
    const list = this.rows.filter((r) => {
      if (this.modeFilter && r.mode !== this.modeFilter) {
        return false;
      }
      if (!q) return true;
      const blob = [r.name, r.phone, r.gstNumber, r.city, r.state, r.mode, r.address]
        .join(' ')
        .toLowerCase();
      return blob.includes(q);
    });
    this.filtered = list.map((r) => ({
      ...r,
      activeLabel: r.active ? 'Yes' : 'No'
    }));
  }

  openAdd(): void {
    this.editingId = null;
    this.form = this.emptyForm();
    this.showModal = true;
  }

  openEdit(row: TransportMasterRow): void {
    this.editingId = row.id;
    this.form = {
      name: row.name,
      phone: row.phone,
      gstNumber: row.gstNumber,
      mode: row.mode,
      city: row.city,
      state: row.state,
      address: row.address,
      notes: row.notes,
      active: row.active
    };
    this.showModal = true;
  }

  closeModal(): void {
    this.showModal = false;
    this.editingId = null;
  }

  async save(): Promise<void> {
    const name = this.form.name.trim();
    if (!name) {
      this.toast.show('Transport name is required', 'error');
      return;
    }
    this.saving = true;
    try {
      const id = this.editingId || uuidv4();
      const now = Timestamp.now();
      const payload: Record<string, unknown> = {
        name,
        phone: this.form.phone.trim(),
        gstNumber: this.form.gstNumber.trim(),
        mode: this.form.mode || 'Road',
        city: this.form.city.trim(),
        state: this.form.state.trim(),
        address: this.form.address.trim(),
        notes: this.form.notes.trim(),
        active: !!this.form.active,
        updatedAt: now
      };
      if (!this.editingId) {
        payload['createdAt'] = now;
      }
      await setDoc(doc(this.firestore, this.collectionPath(), id), payload, { merge: true });
      this.toast.show(this.editingId ? 'Transporter updated' : 'Transporter saved', 'success');
      this.closeModal();
      await this.load();
    } catch (e) {
      console.error(e);
      this.toast.show('Save failed', 'error');
    } finally {
      this.saving = false;
    }
  }

  async remove(row: TransportMasterRow): Promise<void> {
    if (!confirm(`Delete transporter "${row.name}"?`)) return;
    try {
      await deleteDoc(doc(this.firestore, this.collectionPath(), row.id));
      this.toast.show('Deleted', 'success');
      await this.load();
    } catch (e) {
      console.error(e);
      this.toast.show('Delete failed', 'error');
    }
  }

  backToCrm(): void {
    this.router.navigate(['/stores', this.storeId, 'crm']);
  }
}

interface TransportMasterRow {
  id: string;
  name: string;
  phone: string;
  gstNumber: string;
  mode: TransportMode;
  city: string;
  state: string;
  address: string;
  notes: string;
  active: boolean;
  updatedAt?: Timestamp;
}
