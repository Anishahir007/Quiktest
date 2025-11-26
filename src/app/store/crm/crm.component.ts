import { Component, OnInit } from '@angular/core';
import {
  collection,
  getDocs,
  getFirestore,
  query,
  where
} from '@angular/fire/firestore';
import { Router } from '@angular/router';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DynamicTableComponent } from '../dynamic-table/dynamic-table.component';
import { AuthService } from '../../services/auth.service';

@Component({
  selector: 'app-crm',
  standalone: true,
  imports: [FormsModule, CommonModule, DynamicTableComponent],
  templateUrl: './crm.component.html',
  styleUrl: './crm.component.css'
})
export class CrmComponent implements OnInit {
  storeId!: string;
  customers: any[] = [];
  loading = true;

  userRole: string | null = null; // 👈 Track user role
  currentUserId: string | null = null; // 👈 Track user ID
  leadSummary = {
    total: { count: 0, delta: 0 },
    converted: { count: 0, delta: 0 },
    lost: { count: 0, delta: 0 },
    inactive: { count: 0, delta: 0 }
  };

  customerFilters: {
    field: string;
    label: string;
    type: 'select' | 'text' | 'dateRange';
    options?: string[];
  }[] = [];

  tableColumns = [
    { field: 'fullName', label: 'Name' },
    { field: 'phone', label: 'Phone' },
    { field: 'email', label: 'Email' },
    { field: 'city', label: 'City' },
    { field: 'state', label: 'State' },
    { field: 'source', label: 'Source' }, 
    { field: 'createdAt', label: 'Joined', type: 'date' }
  ];

  constructor(
    private router: Router, 
    private authSvc: AuthService // 👈 Inject AuthService
  ) {}

  async ngOnInit(): Promise<void> {
    const pathParts = location.pathname.split('/');
    this.storeId = pathParts.includes('stores') ? pathParts[pathParts.indexOf('stores') + 1] : '';
    
    if (!this.storeId) {
      alert('Invalid store ID');
      return;
    }

    // 1. Load user role and ID before loading customers
    await this.loadUserContext();
    
    this.loadCustomers();
  }

  async loadUserContext(): Promise<void> {
    this.userRole = await this.authSvc.getCurrentUserRole();
    this.currentUserId = await this.authSvc.getCurrentUserId();

  }

  async loadCustomers() {
    this.loading = true;
    try {
      const db = getFirestore();
      const customerCollectionRef = collection(db, 'stores', this.storeId, 'customers');
      
      let customersQuery: any;

      if (this.userRole === 'sales-person' && this.currentUserId) {
        // Sales person filter: ONLY show leads assigned to them
        customersQuery = query(
          customerCollectionRef, 
          where('assignedToUserId', '==', this.currentUserId)
        );
      } else {
        // Admin, Inventory Manager, etc.: show ALL leads
        customersQuery = customerCollectionRef;
      }
      
      const snap = await getDocs(customersQuery); // 👈 Use the constructed query
      
      this.customers = snap.docs.map(doc => {
        const data: any = doc.data();
        return {
          id: doc.id,
          ...data,
          fullName: `${data.firstName || ''} ${data.lastName || ''}`.trim(),
          createdAt: data.createdAt?.toDate?.() || null
        };
      });

      this.generateFilterOptions();
      this.computeLeadSummary();
    } catch (err) {
      console.error('Failed to load customers:', err);
      // NOTE: For security, if the sales-person query fails (e.g., due to Firestore index issues), 
      // you might want to show an error instead of falling back, or ensure robust indexing.
    } finally {
      this.loading = false;
    }
  }

  generateFilterOptions() {
    const getUnique = (field: string) =>
      [...new Set(this.customers.map(c => c[field]).filter(Boolean))];

    this.customerFilters = [
      {
        field: 'source',
        label: 'Source',
        type: 'select',
        options: getUnique('source')
      },
      {
        field: 'state',
        label: 'State',
        type: 'select',
        options: getUnique('state')
      },
      
      {
        field: 'city',
        label: 'City',
        type: 'select',
        options: getUnique('city')
      },
      {
        field: 'phone',
        label: 'Phone',
        type: 'text'
      },
      {
        field: 'email',
        label: 'Email',
        type: 'text'
      },
      {
        field: 'createdAt',
        label: 'Joined',
        type: 'dateRange'
      }
    ];
  }

  private computeLeadSummary() {
    const total = this.customers.length;
    let converted = 0;
    let lost = 0;
    let inactive = 0;

    let totalDelta = 0;
    let convertedDelta = 0;
    let lostDelta = 0;
    let inactiveDelta = 0;

    this.customers.forEach(customer => {
      const bucket = this.classifyLead(customer);

      const created = this.ensureDate(customer.createdAt);
      const isRecent = this.isDateWithin(created, 7);

      if (isRecent) totalDelta++;

      if (bucket === 'converted') {
        converted++;
        if (isRecent) convertedDelta++;
      } else if (bucket === 'lost') {
        lost++;
        if (isRecent) lostDelta++;
      } else if (bucket === 'inactive') {
        inactive++;
        if (isRecent) inactiveDelta++;
      }
    });

    this.leadSummary = {
      total: { count: total, delta: totalDelta },
      converted: { count: converted, delta: convertedDelta },
      lost: { count: lost, delta: lostDelta },
      inactive: { count: inactive, delta: inactiveDelta }
    };
  }

  private classifyLead(customer: any): 'converted' | 'lost' | 'inactive' | 'active' {
    const rawStatus = (customer?.status ||
      customer?.stage ||
      customer?.leadStatus ||
      '').toString().toLowerCase();

    const convertedFlags = ['converted', 'won', 'customer', 'closed - won'];
    if (convertedFlags.some(flag => rawStatus.includes(flag))) {
      return 'converted';
    }

    const lostFlags = ['lost', 'closed - lost', 'disqualified', 'dead'];
    if (lostFlags.some(flag => rawStatus.includes(flag))) {
      return 'lost';
    }

    const inactiveFlags = ['inactive', 'cold', 'dormant', 'sleep', 'stale'];
    if (inactiveFlags.some(flag => rawStatus.includes(flag))) {
      return 'inactive';
    }

    const ordersCount = Number(customer?.ordersCount || customer?.orderCount || 0);
    if (ordersCount > 0) {
      return 'converted';
    }

    const lastInteraction = this.getLastInteractionDate(customer);
    if (lastInteraction) {
      const days =
        (Date.now() - lastInteraction.getTime()) / (1000 * 60 * 60 * 24);
      if (days >= 60) return 'inactive';
    }

    return 'active';
  }

  private getLastInteractionDate(customer: any): Date | null {
    const possibleFields = [
      'lastInteractionAt',
      'lastContactAt',
      'updatedAt',
      'createdAt'
    ];

    for (const field of possibleFields) {
      const value = customer?.[field];
      if (!value) continue;
      if (value instanceof Date) return value;
      if (typeof value?.toDate === 'function') return value.toDate();
      const date = new Date(value);
      if (!isNaN(date.getTime())) return date;
    }

    return null;
  }

  private ensureDate(value: any): Date | null {
    if (!value) return null;
    if (value instanceof Date) return value;
    if (typeof value?.toDate === 'function') {
      try { return value.toDate(); } catch { return null; }
    }
    const parsed = new Date(value);
    return isNaN(parsed.getTime()) ? null : parsed;
  }

  private isDateWithin(date: Date | null, days: number): boolean {
    if (!date) return false;
    const threshold = new Date();
    threshold.setDate(threshold.getDate() - days);
    return date >= threshold;
  }
}