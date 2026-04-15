import { Component, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Firestore, collection, getDocs, doc, deleteDoc, query, limit } from '@angular/fire/firestore';
import { ToastService } from '../../services/toast.service';

interface User {
  id: string;
  name: string;
  email: string;
  phone?: string;
  userRole: 'admin' | 'sales-manager' | 'sales-associate';
  active: boolean;
  createdAt?: any;
}

@Component({
  selector: 'app-user-list',
  standalone: true,
  imports: [CommonModule, RouterModule],
  templateUrl: './user-list.component.html',
  styleUrl: './user-list.component.css'
})
export class UserListComponent implements OnInit {
  users = signal<User[]>([]);
  loading = signal(true);
  filteredUsers = signal<User[]>([]);
  searchText = signal('');
  selectedRole = signal<string>('');

  constructor(
    private firestore: Firestore,
    private toastService: ToastService
  ) {}

  ngOnInit(): void {
    this.loadUsers();
  }

  async loadUsers(): Promise<void> {
    this.loading.set(true);
    try {
      const usersRef = collection(this.firestore, 'Users');
      const snap = await getDocs(query(usersRef, limit(500)));
      const users = snap.docs.map(d => ({ id: d.id, ...d.data() as any }));
      // Filter only CRM-related roles
      const crmUsers = users.filter(u =>
        u.userRole === 'sales-manager' || u.userRole === 'sales-associate'
      );
      this.users.set(crmUsers);
      this.applyFilters();
      this.loading.set(false);
    } catch (error) {
      console.error('Error loading users:', error);
      this.toastService.show('Failed to load users', 'error');
      this.loading.set(false);
    }
  }

  applyFilters(): void {
    let filtered = [...this.users()];

    // Search filter
    const search = this.searchText().toLowerCase();
    if (search) {
      filtered = filtered.filter(u =>
        u.name?.toLowerCase().includes(search) ||
        u.email?.toLowerCase().includes(search) ||
        u.phone?.toLowerCase().includes(search)
      );
    }

    // Role filter
    if (this.selectedRole()) {
      filtered = filtered.filter(u => u.userRole === this.selectedRole());
    }

    this.filteredUsers.set(filtered);
  }

  onSearchChange(): void {
    this.applyFilters();
  }

  onRoleChange(): void {
    this.applyFilters();
  }

  getRoleLabel(role: string): string {
    const labels: Record<string, string> = {
      'sales-manager': 'Sales Manager',
      'sales-associate': 'Sales Associate',
      'admin': 'Admin'
    };
    return labels[role] || role;
  }

  getRoleBadgeColor(role: string): string {
    const colors: Record<string, string> = {
      'sales-manager': '#3b82f6',
      'sales-associate': '#10b981',
      'admin': '#ef4444'
    };
    return colors[role] || '#6b7280';
  }

  async deleteUser(user: User): Promise<void> {
    if (!confirm(`Are you sure you want to delete ${user.name}?`)) {
      return;
    }

    try {
      await deleteDoc(doc(this.firestore, 'Users', user.id));
      this.toastService.show('User deleted successfully', 'success');
      // Remove from local state — no Firestore re-fetch needed
      this.users.set(this.users().filter(u => u.id !== user.id));
      this.applyFilters();
    } catch (error) {
      console.error('Error deleting user:', error);
      this.toastService.show('Failed to delete user', 'error');
    }
  }
}
