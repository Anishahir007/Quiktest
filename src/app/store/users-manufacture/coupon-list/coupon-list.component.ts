import { Component, OnInit, ViewEncapsulation } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Firestore, collection, getDocs, doc, getDoc, updateDoc, deleteDoc } from '@angular/fire/firestore';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { ToastService } from '../../../services/toast.service';
import { DynamicTableComponent } from '../../dynamic-table/dynamic-table.component';

interface CouponDoc {
  id?: string;
  code: string;
  discountType: 'percentage' | 'fixed';
  discountValue: number;
  minValue: number;
  maxValue?: number;
  validFrom: any;
  validTo: any;
  active: boolean;
  usageLimit?: number;
  usedCount: number;
  assignedUsers?: string[];
  createdAt?: any;
  updatedAt?: any;
}

@Component({
  selector: 'app-coupon-list',
  standalone: true,
  imports: [CommonModule, RouterModule, FormsModule, DynamicTableComponent],
  templateUrl: './coupon-list.component.html',
  styleUrls: ['./coupon-list.component.css'],
  encapsulation: ViewEncapsulation.None
})
export class CouponListComponent implements OnInit {
  storeId = '';
  coupons: any[] = [];
  loading = false;

  tableColumns = [
    { label: 'Code', field: 'code' },
    { label: 'Discount', field: 'discountDisplay' },
    { label: 'Min Value', field: 'minValueDisplay' },
    { label: 'Max Value', field: 'maxValueDisplay' },
    { label: 'Valid Period', field: 'validPeriod' },
    { label: 'Usage', field: 'usageDisplay' },
    { label: 'Status', field: 'status' },
    { label: 'Created', field: 'createdAtStr' },
  ];

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private firestore: Firestore,
    private toast: ToastService
  ) {}

  ngOnInit(): void {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug')
      ?? this.route.parent?.snapshot.paramMap.get('slug');
    if (!slug) {
      this.toast.show('Invalid store', 'error');
      return;
    }
    this.storeId = slug;
    this.loadCoupons();
  }

  private async loadCoupons() {
    this.loading = true;
    try {
      const ref = collection(this.firestore, `stores/${this.storeId}/coupons`);
      const snap = await getDocs(ref);
      const rows: any[] = snap.docs.map(d => ({ id: d.id, ...d.data() as any }));
      this.coupons = rows.map((raw: CouponDoc) => this.mapRow(raw));
    } catch (err) {
      console.error('Failed to load coupons', err);
      this.toast.show('Failed to load coupons', 'error');
    } finally {
      this.loading = false;
    }
  }

  private mapRow(c: CouponDoc) {
    const created = this.toDate(c.createdAt);
    const createdAtStr = created
      ? created.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
      : '—';

    const validFrom = this.toDate(c.validFrom);
    const validTo = this.toDate(c.validTo);
    const now = new Date();
    
    let validPeriod = '—';
    if (validFrom && validTo) {
      validPeriod = `${validFrom.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })} - ${validTo.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}`;
    }

    const isExpired = validTo ? validTo < now : false;
    const isActive = c.active && !isExpired;
    const status = isExpired ? 'Expired' : (isActive ? 'Active' : 'Inactive');

    const discountDisplay = c.discountType === 'percentage'
      ? `${c.discountValue}%`
      : `₹${c.discountValue}`;

    const minValueDisplay = c.minValue ? `₹${c.minValue}` : '—';
    const maxValueDisplay = c.maxValue ? `₹${c.maxValue}` : '—';

    const usageDisplay = c.usageLimit
      ? `${c.usedCount || 0} / ${c.usageLimit}`
      : `${c.usedCount || 0} / ∞`;

    return {
      ...c,
      discountDisplay,
      minValueDisplay,
      maxValueDisplay,
      validPeriod,
      usageDisplay,
      status,
      createdAtStr,
      createdAtDate: created,
      isExpired,
      isActive
    };
  }

  private toDate(v: any): Date | null {
    if (v?.toDate) {
      try {
        return v.toDate();
      } catch {
        return null;
      }
    }
    if (typeof v === 'string') {
      const d = new Date(v);
      return isNaN(+d) ? null : d;
    }
    if (v instanceof Date) return v;
    return null;
  }

  async toggleActive(coupon: any) {
    try {
      const ref = doc(this.firestore, `stores/${this.storeId}/coupons/${coupon.id}`);
      await updateDoc(ref, { active: !coupon.isActive, updatedAt: new Date() });
      this.toast.show(`Coupon ${!coupon.isActive ? 'activated' : 'deactivated'}`, 'success');
    } catch (err) {
      console.error('Failed to toggle coupon', err);
      this.toast.show('Failed to update coupon', 'error');
    }
  }

  async deleteCoupon(coupon: any, event: Event) {
    event.stopPropagation();
    if (!confirm(`Are you sure you want to delete coupon "${coupon.code}"?`)) return;
    
    try {
      const ref = doc(this.firestore, `stores/${this.storeId}/coupons/${coupon.id}`);
      await deleteDoc(ref);
      this.toast.show('Coupon deleted', 'success');
    } catch (err) {
      console.error('Failed to delete coupon', err);
      this.toast.show('Failed to delete coupon', 'error');
    }
  }
}

