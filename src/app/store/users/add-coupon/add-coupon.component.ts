import {
  Component, OnInit, ViewEncapsulation, inject, computed
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, NgForm } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';

import {
  Firestore, doc, getDoc, setDoc, serverTimestamp, collection, getDocs, query, where
} from '@angular/fire/firestore';

import { ToastService } from '../../../services/toast.service';

interface CouponDoc {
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
  selector: 'app-add-coupon',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './add-coupon.component.html',
  styleUrls: ['./add-coupon.component.css'],
  encapsulation: ViewEncapsulation.None,
})
export class AddCouponComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private firestore = inject(Firestore);
  private toast = inject(ToastService);

  storeSlug = '';
  couponId: string | null = null;

  loading = true;
  saving = false;
  isEdit = computed(() => !!this.couponId);

  // Available users for assignment
  availableUsers: any[] = [];
  selectedUserIds: string[] = [];

  model = {
    code: '',
    discountType: 'percentage' as 'percentage' | 'fixed',
    discountValue: 0,
    minValue: 0,
    maxValue: 0,
    validFrom: '',
    validTo: '',
    active: true,
    usageLimit: 0,
    assignToAll: true,
  };

  async ngOnInit() {
    this.storeSlug =
      this.route.parent?.parent?.parent?.snapshot.paramMap.get('slug') ??
      this.route.parent?.parent?.snapshot.paramMap.get('slug') ??
      '';

    if (!this.storeSlug) {
      this.toast.show('Missing store context', 'error');
      this.router.navigate(['/not-found']);
      return;
    }

    this.couponId = this.route.snapshot.paramMap.get('id');
    
    await this.loadUsers();
    
    if (this.couponId) {
      await this.loadForEdit(this.couponId);
    } else {
      this.loading = false;
    }
  }

  private async loadUsers() {
    try {
      const usersRef = collection(this.firestore, `stores/${this.storeSlug}/users`);
      const snap = await getDocs(usersRef);
      this.availableUsers = snap.docs.map(d => ({
        id: d.id,
        ...(d.data() as Record<string, any>)
      }));
    } catch (e) {
      console.error('Failed to load users', e);
    }
  }

  private async loadForEdit(id: string) {
    try {
      const ref = doc(this.firestore, `stores/${this.storeSlug}/coupons/${id}`);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        this.toast.show('Coupon not found', 'error');
        this.router.navigate(['../'], { relativeTo: this.route });
        return;
      }
      const data = snap.data() as any as CouponDoc;
      
      this.model.code = data.code || '';
      this.model.discountType = data.discountType || 'percentage';
      this.model.discountValue = data.discountValue || 0;
      this.model.minValue = data.minValue || 0;
      this.model.maxValue = data.maxValue || 0;
      this.model.active = data.active ?? true;
      this.model.usageLimit = data.usageLimit || 0;
      
      // Convert dates
      const validFrom = this.toDate(data.validFrom);
      const validTo = this.toDate(data.validTo);
      this.model.validFrom = validFrom ? this.formatDateForInput(validFrom) : '';
      this.model.validTo = validTo ? this.formatDateForInput(validTo) : '';
      
      // Handle user assignment
      if (data.assignedUsers && data.assignedUsers.length > 0) {
        this.model.assignToAll = false;
        this.selectedUserIds = [...data.assignedUsers];
      } else {
        this.model.assignToAll = true;
        this.selectedUserIds = [];
      }
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to load coupon', 'error');
    } finally {
      this.loading = false;
    }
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

  private formatDateForInput(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  toggleUserSelection(userId: string) {
    if (this.model.assignToAll) return;
    const index = this.selectedUserIds.indexOf(userId);
    if (index > -1) {
      this.selectedUserIds.splice(index, 1);
    } else {
      this.selectedUserIds.push(userId);
    }
  }

  onAssignToAllChange() {
    if (this.model.assignToAll) {
      this.selectedUserIds = [];
    }
  }

  async onSubmit(f: NgForm) {
    if (this.saving) return;
    if (f.invalid) {
      this.toast.show('Please fix the highlighted errors.', 'error');
      return;
    }

    // Validate dates
    const validFrom = new Date(this.model.validFrom);
    const validTo = new Date(this.model.validTo);
    if (validTo < validFrom) {
      this.toast.show('Valid To date must be after Valid From date', 'error');
      return;
    }

    // Validate discount values
    if (this.model.discountType === 'percentage' && (this.model.discountValue < 0 || this.model.discountValue > 100)) {
      this.toast.show('Percentage discount must be between 0 and 100', 'error');
      return;
    }

    if (this.model.discountValue <= 0) {
      this.toast.show('Discount value must be greater than 0', 'error');
      return;
    }

    if (this.model.minValue < 0) {
      this.toast.show('Minimum value cannot be negative', 'error');
      return;
    }

    if (this.model.maxValue && this.model.maxValue < this.model.minValue) {
      this.toast.show('Maximum value must be greater than minimum value', 'error');
      return;
    }

    // Check if code already exists (only for new coupons)
    if (!this.isEdit()) {
      const codeExists = await this.checkCodeExists(this.model.code.trim().toUpperCase());
      if (codeExists) {
        this.toast.show('Coupon code already exists', 'error');
        return;
      }
    }

    this.saving = true;

    try {
      const payload: any = {
        code: this.model.code.trim().toUpperCase(),
        discountType: this.model.discountType,
        discountValue: Number(this.model.discountValue),
        minValue: Number(this.model.minValue),
        maxValue: (this.model.maxValue && this.model.maxValue > 0) ? Number(this.model.maxValue) : null,
        validFrom: new Date(this.model.validFrom),
        validTo: new Date(this.model.validTo),
        active: !!this.model.active,
        usageLimit: this.model.usageLimit ? Number(this.model.usageLimit) : null,
        usedCount: 0,
        updatedAt: serverTimestamp(),
      };

      if (this.model.assignToAll) {
        payload.assignedUsers = null;
      } else {
        payload.assignedUsers = this.selectedUserIds.length > 0 ? this.selectedUserIds : null;
      }

      if (!this.isEdit()) {
        payload.createdAt = serverTimestamp();
        payload.usedCount = 0;
      } else {
        // Preserve usedCount when editing
        const existing = await getDoc(doc(this.firestore, `stores/${this.storeSlug}/coupons/${this.couponId!}`));
        if (existing.exists()) {
          const existingData = existing.data() as Record<string, any>;
          payload.usedCount = existingData['usedCount'] || 0;
        }
      }

      const docRef = doc(this.firestore, `stores/${this.storeSlug}/coupons/${this.isEdit() ? this.couponId! : this.model.code.trim().toUpperCase()}`);
      await setDoc(docRef, payload, { merge: true });

      this.toast.show(this.isEdit() ? 'Coupon updated' : 'Coupon created', 'success');
      this.router.navigate(['../'], { relativeTo: this.route });
    } catch (e: any) {
      console.error(e);
      this.toast.show(e?.message || 'Something went wrong.', 'error');
    } finally {
      this.saving = false;
    }
  }

  private async checkCodeExists(code: string): Promise<boolean> {
    try {
      const couponsRef = collection(this.firestore, `stores/${this.storeSlug}/coupons`);
      const q = query(couponsRef, where('code', '==', code));
      const snap = await getDocs(q);
      return !snap.empty;
    } catch (e) {
      console.error('Error checking code existence', e);
      return false;
    }
  }
}

