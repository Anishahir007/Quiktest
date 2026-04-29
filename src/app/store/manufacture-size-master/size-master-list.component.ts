import { Component, OnInit, ViewEncapsulation } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { Firestore, collection, getDocs, addDoc, Timestamp } from '@angular/fire/firestore';
import { ToastService } from '../../services/toast.service';

interface SizeMasterRow {
  label: string;
  measurement: string;
}

interface SizeMasterChart {
  id: string;
  brandName: string;
  category: string;
  rows: SizeMasterRow[];
  createdAt?: Date;
}

@Component({
  selector: 'app-size-master-list',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './size-master-list.component.html',
  styleUrls: ['./size-master-list.component.css'],
  encapsulation: ViewEncapsulation.None
})
export class SizeMasterListComponent implements OnInit {
  storeId = '';
  loading = false;
  charts: SizeMasterChart[] = [];

  // Modal state
  showModal = false;
  saving = false;
  brandName = '';
  category = '';
  rows: SizeMasterRow[] = [{ label: '', measurement: '' }];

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
    this.loadCharts();
  }

  async loadCharts(): Promise<void> {
    this.loading = true;
    const ref = collection(this.firestore, `stores/${this.storeId}/manufactureSizeCharts`);
    try {
      const snap = await getDocs(ref);
      const data = snap.docs.map(d => ({ id: d.id, ...d.data() as any }));
      this.charts = data.map((d) => {
        const created = d['createdAt']?.toDate?.() ?? d['createdAt'] ?? null;
        const rows: SizeMasterRow[] = Array.isArray(d['rows'])
          ? d['rows'].map((r: any) => ({
              label: String(r.label || '').trim(),
              measurement: String(r.measurement || '').trim(),
            }))
          : [];
        return {
          id: d['id'],
          brandName: String(d['brandName'] || '').trim(),
          category: String(d['category'] || '').trim(),
          rows,
          createdAt: created ? new Date(created) : undefined,
        };
      });
      this.loading = false;
    } catch(e) {
      console.error('Size master load error', e);
      this.toast.show('Failed to load size master', 'error');
      this.loading = false;
    }
  }

  openCreate(): void {
    this.brandName = '';
    this.category = '';
    this.rows = [{ label: '', measurement: '' }];
    this.showModal = true;
  }

  closeModal(): void {
    if (this.saving) return;
    this.showModal = false;
  }

  addRow(): void {
    this.rows.push({ label: '', measurement: '' });
  }

  removeRow(index: number): void {
    if (this.rows.length <= 1) return;
    this.rows.splice(index, 1);
  }

  async saveChart(): Promise<void> {
    if (!this.storeId) return;
    const name = this.brandName.trim();
    if (!name) {
      this.toast.show('Enter brand name', 'error');
      return;
    }
    const cleanRows = this.rows
      .map((r) => ({
        label: (r.label || '').trim(),
        measurement: (r.measurement || '').trim(),
      }))
      .filter((r) => r.label && r.measurement);
    if (cleanRows.length === 0) {
      this.toast.show('Add at least one size & measurement', 'error');
      return;
    }

    this.saving = true;
    try {
      const ref = collection(this.firestore, `stores/${this.storeId}/manufactureSizeCharts`);
      await addDoc(ref, {
        brandName: name,
        category: this.category.trim(),
        rows: cleanRows,
        createdAt: Timestamp.now(),
      });
      this.toast.show('Size chart saved', 'success');
      this.showModal = false;
    } catch (e) {
      console.error('Save size master error', e);
      this.toast.show('Failed to save size chart', 'error');
    } finally {
      this.saving = false;
    }
  }
}

