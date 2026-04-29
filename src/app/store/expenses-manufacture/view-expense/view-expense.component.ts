import { Component, OnInit, AfterViewInit, OnDestroy, ElementRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { Firestore, doc, getDoc } from '@angular/fire/firestore';
import { ToastService } from '../../../services/toast.service';
import gsap from 'gsap';

@Component({
  selector: 'app-view-expense',
  standalone: true,
  imports: [CommonModule, RouterModule],
  templateUrl: './view-expense.component.html',
  styleUrls: ['./view-expense.component.css']
})
export class ViewExpenseComponent implements OnInit, AfterViewInit, OnDestroy {
  storeId = '';
  expenseId = '';
  expense: any = null;
  loading = true;
  private gsapContext?: gsap.Context;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private firestore: Firestore,
    private toast: ToastService,
    private host: ElementRef<HTMLElement>
  ) {}

  async ngOnInit(): Promise<void> {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    const id = this.route.snapshot.paramMap.get('id') || '';
    if (!slug || !id) {
      this.toast.show('Invalid expense', 'error');
      this.router.navigate(['/']);
      return;
    }
    this.storeId = slug;
    this.expenseId = id;

    try {
      const ref = doc(this.firestore, `stores/${this.storeId}/expenses/${this.expenseId}`);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        this.toast.show('Expense not found', 'error');
        this.router.navigate([`/stores/${this.storeId}/expenses`]);
        return;
      }
      const data = snap.data() as any;
      const d = this.toDate(data.date) || this.toDate(data.createdAt) || new Date();
      const base = Number(data.amount || 0);
      const total = Number(data.totalAmount || base);
      this.expense = {
        id,
        ...data,
        dateStr: d.toLocaleDateString(),
        gstCategoryLabel: data.gstCategory === 'GST' ? 'GST expense' : 'No GST / Exempt',
        gstRateLabel: data.gstCategory === 'GST' && data.gstRate ? `${data.gstRate}%` : '—',
        amountStr: this.currency(base),
        totalAmountStr: this.currency(total)
      };
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to load expense', 'error');
    } finally {
      this.loading = false;
    }
  }

  ngAfterViewInit(): void {
    this.gsapContext = gsap.context(() => {
      gsap.from('.expense-detail-card', {
        opacity: 0,
        y: 24,
        duration: 0.4,
        ease: 'power2.out'
      });
    }, this.host.nativeElement);
  }

  ngOnDestroy(): void {
    this.gsapContext?.revert();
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
}

