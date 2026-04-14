import { Component, OnInit, ViewEncapsulation, AfterViewInit, OnDestroy, ElementRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { Firestore, collection, getDocs, query, limit } from '@angular/fire/firestore';
import { FormsModule } from '@angular/forms';
import { DynamicTableComponent } from '../dynamic-table/dynamic-table.component';
import { ToastService } from '../../services/toast.service';
import gsap from 'gsap';

export interface ExpenseDoc {
  id?: string;
  date?: any;
  type: string;
  customType?: string;
  name: string;
  gstCategory: 'GST' | 'NON_GST';
  gstRate?: number;
  amount: number;
  gstAmount?: number;
  totalAmount?: number;
  notes?: string;
  createdAt?: any;
}

@Component({
  selector: 'app-expenses',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, DynamicTableComponent],
  templateUrl: './expenses.component.html',
  styleUrls: ['./expenses.component.css'],
  encapsulation: ViewEncapsulation.None
})
export class ExpensesComponent implements OnInit, AfterViewInit, OnDestroy {
  storeId = '';
  expenses: any[] = [];
  loading = true;
  private gsapContext?: gsap.Context;

  tableColumns = [
    { label: 'Date', field: 'dateStr' },
    { label: 'Type', field: 'displayType' },
    { label: 'Expense name', field: 'name' },
    { label: 'GST type', field: 'gstCategoryLabel' },
    { label: 'GST %', field: 'gstRateLabel' },
    { label: 'Amount', field: 'amountStr' },
    { label: 'Total (incl. GST)', field: 'totalAmountStr' }
  ];

  customActions = [
    {
      label: 'View',
      icon: 'bi-eye',
      click: (row: any) => this.viewExpense(row),
      class: 'btn-sm btn-outline-secondary'
    }
  ];

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private firestore: Firestore,
    private toast: ToastService,
    private host: ElementRef<HTMLElement>
  ) {}

  ngOnInit(): void {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    if (!slug) {
      alert('Invalid store ID');
      return;
    }
    this.storeId = slug;
    this.loadExpenses();
  }

  ngAfterViewInit(): void {
    // page load + header + table animations
    this.gsapContext = gsap.context(() => {
      gsap.from('.expense-page', {
        opacity: 0,
        y: 20,
        duration: 0.4,
        ease: 'power2.out'
      });

      gsap.from('.expense-header', {
        opacity: 0,
        y: 16,
        duration: 0.5,
        delay: 0.1,
        ease: 'power2.out'
      });

      // Table rows stagger – runs after data is bound
      setTimeout(() => {
        gsap.from('.expense-table tbody tr', {
          opacity: 0,
          y: 10,
          duration: 0.3,
          stagger: 0.04,
          ease: 'power1.out'
        });
      }, 250);

      // Button hover animation
      const buttons = this.host.nativeElement.querySelectorAll('.btn-animated');
      buttons.forEach((btn) => {
        btn.addEventListener('mouseenter', () => {
          gsap.to(btn, { scale: 1.03, boxShadow: '0 10px 24px rgba(16,185,129,0.35)', duration: 0.18 });
        });
        btn.addEventListener('mouseleave', () => {
          gsap.to(btn, { scale: 1, boxShadow: 'none', duration: 0.18 });
        });
      });
    }, this.host.nativeElement);
  }

  ngOnDestroy(): void {
    this.gsapContext?.revert();
  }

  private async loadExpenses() {
    this.loading = true;
    const ref = collection(this.firestore, `stores/${this.storeId}/expenses`);
    try {
      const snap = await getDocs(query(ref, limit(500)));
      const rows: any[] = snap.docs.map(d => ({ id: d.id, ...d.data() as any }));
      this.expenses = (rows || []).map((raw: ExpenseDoc) => this.mapRow(raw));
    } catch(e) {
      console.error(e);
      this.toast.show('Failed to load expenses', 'error');
    } finally {
      this.loading = false;
    }
  }

  private mapRow(e: ExpenseDoc) {
    const d = this.toDate(e.date) || this.toDate(e.createdAt) || new Date();
    const dateStr = d.toLocaleDateString();
    const gstRate = typeof e.gstRate === 'number' ? e.gstRate : 0;
    const amount = Number(e.amount || 0);
    const gstAmount = typeof e.gstAmount === 'number' ? e.gstAmount : (amount * gstRate) / 100;
    const totalAmount =
      typeof e.totalAmount === 'number'
        ? e.totalAmount
        : e.gstCategory === 'GST'
          ? amount + gstAmount
          : amount;

    return {
      ...e,
      dateStr,
      displayType: e.customType || e.type,
      gstCategoryLabel: e.gstCategory === 'GST' ? 'GST expense' : 'No GST / Exempt',
      gstRateLabel: e.gstCategory === 'GST' && gstRate > 0 ? `${gstRate}%` : '—',
      amountStr: this.currency(amount),
      totalAmountStr: this.currency(totalAmount)
    };
  }

  private toDate(val: any): Date | null {
    if (!val) return null;
    try {
      if (val instanceof Date) return val;
      if (typeof val.toDate === 'function') return val.toDate();
      return new Date(val);
    } catch {
      return null;
    }
  }

  private currency(value: number): string {
    return (value || 0).toLocaleString('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0
    });
  }

  viewExpense(row: any) {
    if (!row?.id) return;
    this.router.navigate([`/stores/${this.storeId}/expenses/view`, row.id]);
  }
}

