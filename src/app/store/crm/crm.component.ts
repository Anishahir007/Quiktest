import { Component, OnInit, ViewChild, ElementRef } from '@angular/core';
import {
  collection,
  getDocs,
  getFirestore,
  query,
  where,
  writeBatch,
  doc,
  setDoc,
  Timestamp
} from '@angular/fire/firestore';
import { Router } from '@angular/router';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DynamicTableComponent } from '../dynamic-table/dynamic-table.component';
import { AuthService } from '../../services/auth.service';
import { ToastService } from '../../services/toast.service';
import { v4 as uuidv4 } from 'uuid';

@Component({
  selector: 'app-crm',
  standalone: true,
  imports: [FormsModule, CommonModule, DynamicTableComponent],
  templateUrl: './crm.component.html',
  styleUrl: './crm.component.css'
})
export class CrmComponent implements OnInit {
  @ViewChild('fileInput') fileInput!: ElementRef<HTMLInputElement>;

  storeId!: string;
  customers: any[] = [];
  loading = true;

  userRole: string | null = null; // 👈 Track user role
  currentUserId: string | null = null; // 👈 Track user ID

  // CSV modal state
  csvPreview: Record<string, string>[] = [];
  csvHeaders: string[] = [];
  showCsvModal = false;
  importing = false;
  progress = 0;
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
    private authSvc: AuthService,
    private toast: ToastService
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

  // ===== CSV Bulk Upload =====
  triggerBulkUpload() {
    this.fileInput?.nativeElement?.click();
  }

  async handleBulkFile(evt: Event) {
    const input = evt.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      let rows = this.parseCSV(text);
      if (!rows.length) {
        this.toast.show('Empty CSV file', 'error');
        input.value = '';
        return;
      }

      this.csvPreview = rows;
      this.csvHeaders = Object.keys(rows[0] || {});
      this.showCsvModal = true;
    } catch (e) {
      console.error('CSV parse failed', e);
      this.toast.show('CSV parse failed', 'error');
    } finally {
      input.value = '';
    }
  }

  addRowToPreview() {
    if (!this.csvHeaders.length) {
      this.csvHeaders = [
        'firstName', 'lastName', 'phone', 'email', 
        'address', 'apartment', 'city', 'state', 'pin', 'source'
      ];
    }
    
    const newRow: Record<string, string> = {};
    this.csvHeaders.forEach(h => {
      newRow[h] = '';
    });
    
    this.csvPreview.push(newRow);
  }

  deleteRowFromPreview(index: number) {
    if (index >= 0 && index < this.csvPreview.length) {
      this.csvPreview.splice(index, 1);
    }
  }

  hasValidationErrors(): boolean {
    return this.csvPreview.some((row) => {
      // Required fields: firstName, phone, source
      if (!row['firstName'] || !row['phone'] || !row['source']) return true;
      
      // Phone validation (should be numeric and at least 10 digits)
      const phone = (row['phone'] || '').trim();
      if (phone.length < 10 || !/^\d+$/.test(phone.replace(/[\s\-\(\)]/g, ''))) return true;
      
      // Email validation (if provided)
      if (row['email'] && row['email'].trim()) {
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(row['email'].trim())) return true;
      }
      
      return false;
    });
  }

  isCellInvalid(row: Record<string, string>, header: string): boolean {
    const value = row[header] || '';
    
    if (header === 'firstName') {
      return !value.trim();
    }
    
    if (header === 'phone') {
      const phone = value.trim();
      return !phone || phone.length < 10 || !/^\d+$/.test(phone.replace(/[\s\-\(\)]/g, ''));
    }
    
    if (header === 'source') {
      return !value.trim();
    }
    
    if (header === 'email' && value.trim()) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      return !emailRegex.test(value.trim());
    }
    
    return false;
  }

  async confirmBulkUpload() {
    if (!this.csvPreview.length) return;
    if (this.hasValidationErrors()) {
      this.toast.show('Please fix validation errors before importing', 'error');
      return;
    }

    try {
      this.importing = true;
      this.progress = 0;
      
      const normalized = this.csvPreview.map((r) => this.normalizeCSVRow(r));
      const total = normalized.length;
      let done = 0;
      
      const db = getFirestore();
      const colRef = collection(db, 'stores', this.storeId, 'customers');
      let batch = writeBatch(db);
      let ops = 0;

      for (const row of normalized) {
        const id = uuidv4();
        const docRef = doc(colRef, id);
        
        const payload: any = {
          ...row,
          createdAt: new Date()
        };
        
        batch.set(docRef, payload);
        ops++;
        done++;
        this.progress = Math.round((done / total) * 100);
        
        if (ops >= 400) {
          await batch.commit();
          batch = writeBatch(db);
          ops = 0;
        }
      }
      
      if (ops > 0) await batch.commit();
      
      this.toast.show(`✅ Bulk upload complete! ${total} customers imported`, 'success');
      this.showCsvModal = false;
      this.csvPreview = [];
      this.csvHeaders = [];
      await this.loadCustomers();
    } catch (e) {
      console.error('Bulk upload failed', e);
      this.toast.show('Bulk upload failed', 'error');
    } finally {
      this.importing = false;
      this.progress = 0;
    }
  }

  cancelBulkUpload() {
    this.csvPreview = [];
    this.csvHeaders = [];
    this.showCsvModal = false;
  }

  private normalizeCSVRow(row: Record<string, string>): any {
    const pick = (k: string) =>
      row[k] ?? row[k.toLowerCase()] ?? row[k.toUpperCase()];
    
    return {
      firstName: (pick('firstName') || '').trim(),
      lastName: (pick('lastName') || '').trim() || undefined,
      phone: (pick('phone') || '').trim(),
      email: (pick('email') || '').trim() || undefined,
      address: (pick('address') || '').trim() || undefined,
      apartment: (pick('apartment') || '').trim() || undefined,
      city: (pick('city') || '').trim() || undefined,
      state: (pick('state') || '').trim() || undefined,
      pin: (pick('pin') || '').trim() || undefined,
      source: (pick('source') || '').trim()
    };
  }

  private parseCSV(text: string): Record<string, string>[] {
    const lines = text
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .split('\n')
      .filter((l) => l.trim().length);
    if (!lines.length) return [];
    const headers = this.splitCSVLine(lines[0]).map((h) =>
      h.replace(/^\uFEFF/, '').trim()
    );
    const rows: Record<string, string>[] = [];
    for (let i = 1; i < lines.length; i++) {
      const cells = this.splitCSVLine(lines[i]);
      const row: Record<string, string> = {};
      headers.forEach((h, idx) => {
        row[h] = (cells[idx] ?? '').trim();
      });
      rows.push(row);
    }
    return rows;
  }

  private splitCSVLine(line: string): string[] {
    const out: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        out.push(cur);
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur);
    return out;
  }

  downloadTemplate() {
    const headers = [
      'firstName',
      'lastName',
      'phone',
      'email',
      'address',
      'apartment',
      'city',
      'state',
      'pin',
      'source'
    ];

    const sample = [
      'John',
      'Doe',
      '9876543210',
      'john.doe@example.com',
      '123 Main Street',
      'Apt 4B',
      'Mumbai',
      'Maharashtra',
      '400001',
      'Online Store'
    ];

    const csv =
      [headers.join(','), sample.map((v) => this.escapeCSV(String(v))).join(',')].join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'crm_customers_template.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  private escapeCSV(val: string) {
    const needs = /[",\n]/.test(val);
    return needs ? `"${val.replace(/"/g, '""')}"` : val;
  }
}