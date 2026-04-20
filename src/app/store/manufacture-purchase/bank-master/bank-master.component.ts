import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { Firestore, collection, getDocs } from '@angular/fire/firestore';
import { FormsModule } from '@angular/forms';
import { DynamicTableComponent } from '../../dynamic-table/dynamic-table.component';
import { ToastService } from '../../../services/toast.service';

@Component({
  selector: 'app-manufacture-bank-master',
  standalone: true,
  imports: [CommonModule, FormsModule, DynamicTableComponent],
  templateUrl: './bank-master.component.html',
  styleUrls: ['./bank-master.component.css']
})
export class ManufactureBankMasterComponent implements OnInit {
  storeId = '';
  loading = true;
  bankAccounts: any[] = [];

  tableColumns = [
    { label: 'Account Name', field: 'accountName' },
    { label: 'Bank Name', field: 'bankName' },
    { label: 'Branch', field: 'branchName' },
    { label: 'Account Number', field: 'accountNumberMasked' },
    { label: 'IFSC', field: 'ifscCode' },
    { label: 'UPI ID', field: 'upiId' },
    { label: 'Opening Balance', field: 'openingBalanceDisplay' },
    { label: 'Status', field: 'status' }
  ];
  tableFilters = [
    { field: 'bankName', label: 'Bank name', type: 'text' as const },
    { field: 'status', label: 'Status', type: 'select' as const, options: ['active', 'inactive'] }
  ];

  constructor(
    private route: ActivatedRoute,
    private firestore: Firestore,
    private toast: ToastService
  ) {}

  ngOnInit(): void {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    if (!slug) {
      this.loading = false;
      this.toast.show('Invalid store ID', 'error');
      return;
    }
    this.storeId = slug;
    this.loadBankAccounts();
  }

  private async loadBankAccounts(): Promise<void> {
    this.loading = true;
    try {
      const ref = collection(this.firestore, `stores/${this.storeId}/bankMasters`);
      const snap = await getDocs(ref);
      const rows = snap.docs.map(d => ({ id: d.id, ...d.data() as any }));
      this.bankAccounts = (rows || []).map((r) => ({
        ...r,
        accountNumberMasked: this.maskAccountNumber(String(r?.accountNumber || '')),
        openingBalanceDisplay: this.formatMoney(Number(r?.openingBalance || 0)),
        status: String(r?.status || 'active')
      }));
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to load bank accounts', 'error');
    } finally {
      this.loading = false;
    }
  }

  private maskAccountNumber(value: string): string {
    const v = value.trim();
    if (!v) return '—';
    if (v.length <= 4) return v;
    return `${'*'.repeat(Math.max(0, v.length - 4))}${v.slice(-4)}`;
  }

  private formatMoney(n: number): string {
    return `₹${(Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
}
