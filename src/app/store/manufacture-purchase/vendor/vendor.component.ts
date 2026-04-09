import { Component, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Firestore, collection, collectionData } from '@angular/fire/firestore';
import { ToastService } from '../../../services/toast.service';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { DynamicTableComponent } from '../../dynamic-table/dynamic-table.component';

@Component({
  selector: 'app-manufacture-vendor',
  standalone: true,
  imports: [CommonModule, FormsModule, DynamicTableComponent],
  templateUrl: './vendor.component.html',
  styleUrl: './vendor.component.css'
})
export class ManufactureVendorComponent implements OnInit {
  storeId: string = '';
  vendors: any[] = [];
  loading: boolean = true;
  summary = {
    total: { count: 0, delta: 0 },
    active: { count: 0, delta: 0 },
    inactive: { count: 0, delta: 0 },
    topVendor: { name: '—', amount: 0 }
  };

  // Keep columns simple to match your DynamicTable API (uses built-in 'image' type like Category list)
  tableColumns = [
    {
      label: 'Logo',
      field: 'photos',
      type: 'image',
      width: '80px'
    },
    {
      label: 'Vendor',
      field: 'name'
    },
    {
      label: 'Vendor ID',
      field: 'vendorUniqueId'
    },
    {
      label: 'Contact',
      // show primary phone/email in one col if your table supports only a single field:
      // we'll prefer phone, fallback email (pre-flattened before passing to table)
      field: 'contact' // we will compute this in load
    },
    {
      label: 'City',
      field: 'city'
    },
    {
      label: 'State',
      field: 'state'
    },
    {
      label: 'GSTIN',
      field: 'gstin'
    },
    {
      label: 'Status',
      field: 'status'
    }
  ];
  customTableActions: Array<{ label: string; icon?: string; route?: (row: any) => string; class?: string }> = [];

  constructor(
    private route: ActivatedRoute,
    private firestore: Firestore,
    private toast: ToastService
  ) {}

  ngOnInit(): void {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    if (!slug) {
      alert('Invalid store ID');
      return;
    }
    this.storeId = slug;
    this.customTableActions = [
      {
        label: 'View',
        icon: 'bi bi-eye',
        route: (row: any) => `/stores/${this.storeId}/manufacture-purchase/vendor/${row?.id}/view`,
        class: 'text-primary'
      }
    ];
    this.loadVendors();
  }

  loadVendors(): void {
    this.loading = true;
    const vendorRef = collection(this.firestore, `stores/${this.storeId}/vendors`);
    collectionData(vendorRef, { idField: 'id' }).subscribe({
      next: (data: any[]) => {
        // Pre-shape a 'contact' field for the table (phone first, else email)
        this.vendors = (data || []).map(v => ({
          ...v,
          vendorUniqueId: v.vendorUniqueId || `VND-${String(v.id || '').slice(0, 8).toUpperCase()}`,
          contact: v.phone ? v.phone : (v.email || ''),
          createdAtDate: this.toDate(v.createdAt),
          totalPurchaseValue: Number(v.totalPurchaseValue || v.lifetimeSpend || 0),
          active: v.active ?? !v.disabled
        }));
        this.computeSummary();
        this.loading = false;
      },
      error: () => {
        this.toast.show('Failed to load vendors', 'error');
        this.loading = false;
      }
    });
  }

  private computeSummary() {
    const total = this.vendors.length;
    const totalDelta = this.vendors.filter(v => this.isWithinDays(v.createdAtDate, 7)).length;

    const active = this.vendors.filter(v => v.active !== false).length;
    const activeDelta = this.vendors.filter(v => (v.active !== false) && this.isWithinDays(v.createdAtDate, 7)).length;

    const inactive = this.vendors.filter(v => v.active === false || v.disabled).length;
    const inactiveDelta = this.vendors.filter(v => (v.active === false || v.disabled) && this.isWithinDays(v.createdAtDate, 7)).length;

    const top = this.vendors.reduce(
      (best, current) => current.totalPurchaseValue > best.amount
        ? { name: current.name || current.businessName || 'Unnamed vendor', amount: current.totalPurchaseValue }
        : best,
      { name: '—', amount: 0 }
    );

    this.summary = {
      total: { count: total, delta: totalDelta },
      active: { count: active, delta: activeDelta },
      inactive: { count: inactive, delta: inactiveDelta },
      topVendor: top
    };
  }

  private toDate(v: any): Date | null {
    if (! v) return null;
    if (v instanceof Date) return v;
    if (typeof v?.toDate === 'function') {
      try { return v.toDate(); } catch { return null; }
    }
    const parsed = new Date(v);
    return isNaN(parsed.getTime()) ? null : parsed;
  }

  private isWithinDays(date: Date | null, days: number): boolean {
    if (!date) return false;
    const threshold = new Date();
    threshold.setDate(threshold.getDate() - days);
    return date >= threshold;
  }
}
