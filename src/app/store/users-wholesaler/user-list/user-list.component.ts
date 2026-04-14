import { Component, OnInit, ViewEncapsulation, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Firestore, collection, getDocs } from '@angular/fire/firestore';
import { ToastService } from '../../../services/toast.service';
import { PlanService } from '../../../services/plan.service';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { DynamicTableComponent } from '../../dynamic-table/dynamic-table.component';

type Role = 'store-admin' | 'sales-person' | 'inventory-manager' | 'store-owner';

type UserDoc = {
  id?: string;
  name: string;
  email: string;
  phone?: string;
  role: Role;
  roleProfileId?: string;
  roleProfileName?: string;
  active: boolean;
  createdAt?: any; // Timestamp | Date | string
};

@Component({
  selector: 'app-user-list',
  standalone: true,
  imports: [CommonModule, RouterModule, DynamicTableComponent],
  templateUrl: './user-list.component.html',
  styleUrls: ['./user-list.component.css'],
  encapsulation: ViewEncapsulation.None
})
export class UserListComponent implements OnInit {
  storeId = '';
  users: any[] = [];
  summary = {
    total: { count: 0, delta: 0 },
    roles: { count: 0, delta: 0 },
    deactivated: { count: 0, delta: 0 },
    recent: { count: 0, delta: 0 }
  };
  
  planLimit = signal<{ maxUsers: number; currentUsers: number; canAddMore: boolean } | null>(null);

  // Columns supported by your DynamicTable (label + field keys)
  tableColumns = [
    { label: 'Name',     field: 'name' },
    { label: 'Email',    field: 'email' },
    { label: 'Phone',    field: 'phone' },
    { label: 'Role',     field: 'roleLabel' },
    { label: 'Status',   field: 'status' },
    { label: 'Created',  field: 'createdAtStr' },
  ];

  constructor(
    private route: ActivatedRoute,
    private firestore: Firestore,
    private toast: ToastService,
    private planService: PlanService
  ) {}

  ngOnInit(): void {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug')
      ?? this.route.parent?.snapshot.paramMap.get('slug');
    if (!slug) { this.toast.show('Invalid store', 'error'); return; }
    this.storeId = slug;
    this.loadUsers();
  }

  private async loadUsers() {
    try {
      const ref = collection(this.firestore, `stores/${this.storeId}/users`);
      const snap = await getDocs(ref);
      const rows: any[] = snap.docs.map(d => ({ id: d.id, ...d.data() as any }));
      this.users = rows.map((raw: UserDoc) => this.mapRow(raw));
      this.computeSummary();
      await this.checkPlanLimit(rows.length);
    } catch {
      this.toast.show('Failed to load users', 'error');
    }
  }

  private async checkPlanLimit(currentUserCount: number) {
    try {
      const plan = await this.planService.getStorePlan(this.storeId);
      if (plan?.restrictions) {
        const maxUsers = plan.restrictions.maxUsers;
        const isUnlimited = maxUsers === -1;
        const canAddMore = isUnlimited || currentUserCount < maxUsers;
        this.planLimit.set({
          maxUsers: isUnlimited ? 999999 : maxUsers, // Use large number instead of Infinity
          currentUsers: currentUserCount,
          canAddMore
        });
      } else {
        // Default to starter plan limits if no plan assigned
        this.planLimit.set({
          maxUsers: 1,
          currentUsers: currentUserCount,
          canAddMore: currentUserCount < 1
        });
      }
    } catch (error) {
      console.error('Error checking plan limit:', error);
    }
  }

  isUnlimited(maxUsers: number): boolean {
    return maxUsers >= 999999;
  }

  private mapRow(u: UserDoc) {
    const created = this.toDate(u.createdAt);
    const createdAtStr = created
      ? created.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
      : '—';

    const roleLabel = u.roleProfileName || this.roleLabel(u.role);
    const status = u.active ? 'Active' : 'Inactive';

    return {
      ...u,
      phone: u.phone || '—',
      roleLabel,
      status,
      createdAtStr,
      createdAtDate: created
    };
  }

  private computeSummary() {
    const totalUsers = this.users.length;
    const totalDelta = this.users.filter(u => this.isWithinDays(u.createdAtDate, 7)).length;

    const allRoles = new Set(this.users.map(u => u.role).filter(Boolean));
    const oldRoles = new Set(
      this.users
        .filter(u => !this.isWithinDays(u.createdAtDate, 7))
        .map(u => u.role)
        .filter(Boolean)
    );
    const newRoles = new Set(
      this.users
        .filter(u => this.isWithinDays(u.createdAtDate, 7))
        .map(u => u.role)
        .filter(role => role && !oldRoles.has(role))
    );

    const deactivated = this.users.filter(u => !u.active).length;
    const deactivatedDelta = this.users.filter(u => !u.active && this.isWithinDays(u.createdAtDate, 7)).length;

    const recentCount = this.users.filter(u => this.isWithinDays(u.createdAtDate, 30)).length;
    const recentDelta = this.users.filter(u => this.isWithinDays(u.createdAtDate, 7)).length;

    this.summary = {
      total: { count: totalUsers, delta: totalDelta },
      roles: { count: allRoles.size, delta: newRoles.size },
      deactivated: { count: deactivated, delta: deactivatedDelta },
      recent: { count: recentCount, delta: recentDelta }
    };
  }

  private toDate(v: any): Date | null {
    // Firestore Timestamp support
    // @ts-ignore
    if (v?.toDate) { try { return v.toDate(); } catch { return null; } }
    if (typeof v === 'string') { const d = new Date(v); return isNaN(+d) ? null : d; }
    if (v instanceof Date) return v;
    return null;
  }

  private isWithinDays(date: Date | null | undefined, days: number): boolean {
    if (!date) return false;
    const threshold = new Date();
    threshold.setDate(threshold.getDate() - days);
    return date >= threshold;
  }

  private roleLabel(r: Role): string {
    switch (r) {
      case 'store-admin':        return 'Store Admin';
      case 'sales-person':       return 'Sales Person';
      case 'inventory-manager':  return 'Inventory Manager';
      case 'store-owner':        return 'Store Owner';
      default:                   return r;
    }
  }
}
