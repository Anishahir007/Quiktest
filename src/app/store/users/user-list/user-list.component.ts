import { Component, OnInit, ViewEncapsulation } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Firestore, collection, collectionData } from '@angular/fire/firestore';
import { ToastService } from '../../../services/toast.service';
import { CommonModule } from '@angular/common';
import { DynamicTableComponent } from '../../dynamic-table/dynamic-table.component';

type Role = 'store-admin' | 'sales-person' | 'inventory-manager' | 'store-owner';

type UserDoc = {
  id?: string;
  name: string;
  email: string;
  phone?: string;
  role: Role;
  active: boolean;
  createdAt?: any; // Timestamp | Date | string
};

@Component({
  selector: 'app-user-list',
  standalone: true,
  imports: [CommonModule, DynamicTableComponent],
  templateUrl: './user-list.component.html',
  styleUrls: ['./user-list.component.css'],
  encapsulation: ViewEncapsulation.None
})
export class UserListComponent implements OnInit {
  storeId = '';
  users: any[] = [];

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
    private toast: ToastService
  ) {}

  ngOnInit(): void {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug')
      ?? this.route.parent?.snapshot.paramMap.get('slug');
    if (!slug) { this.toast.show('Invalid store', 'error'); return; }
    this.storeId = slug;
    this.loadUsers();
  }

  private loadUsers() {
    const ref = collection(this.firestore, `stores/${this.storeId}/users`);
    collectionData(ref, { idField: 'id' }).subscribe({
      next: (rows: any[]) => {
        this.users = rows.map((raw: UserDoc) => this.mapRow(raw));
      },
      error: () => this.toast.show('Failed to load users', 'error')
    });
  }

  private mapRow(u: UserDoc) {
    const created = this.toDate(u.createdAt);
    const createdAtStr = created
      ? created.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
      : '—';

    const roleLabel = this.roleLabel(u.role);
    const status = u.active ? 'Active' : 'Inactive';

    return {
      ...u,
      phone: u.phone || '—',
      roleLabel,
      status,
      createdAtStr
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
