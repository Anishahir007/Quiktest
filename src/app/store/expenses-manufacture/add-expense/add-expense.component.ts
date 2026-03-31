import { Component, OnInit, AfterViewInit, OnDestroy, ElementRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { Firestore, collection, addDoc } from '@angular/fire/firestore';
import { ToastService } from '../../../services/toast.service';
import gsap from 'gsap';

type GstCategory = 'GST' | 'NON_GST';

const EXPENSE_TYPES = [
  'Service Expenses',
  'Transport / Freight',
  'Garment Job Work',
  'Goods Purchase',
  'RCM Transport (GTA)',
  'RCM Professional',
  'No GST / Exempt',
  'Manual'
] as const;

const DEFAULT_GST_BY_TYPE: Record<(typeof EXPENSE_TYPES)[number], { gstCategory: GstCategory; gstRate: string }> = {
  'Service Expenses': { gstCategory: 'GST', gstRate: '18' },
  'Transport / Freight': { gstCategory: 'GST', gstRate: '5' },
  'Garment Job Work': { gstCategory: 'GST', gstRate: '5' },
  'Goods Purchase': { gstCategory: 'GST', gstRate: '18' },
  'RCM Transport (GTA)': { gstCategory: 'GST', gstRate: '5' },
  'RCM Professional': { gstCategory: 'GST', gstRate: '18' },
  'No GST / Exempt': { gstCategory: 'NON_GST', gstRate: '0' },
  Manual: { gstCategory: 'GST', gstRate: '18' }
};

@Component({
  selector: 'app-add-expense',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './add-expense.component.html',
  styleUrls: ['./add-expense.component.css']
})
export class AddExpenseComponent implements OnInit, AfterViewInit, OnDestroy {
  storeId = '';

  expenseDate: string = new Date().toISOString().substring(0, 10);
  type: (typeof EXPENSE_TYPES)[number] = 'Service Expenses';
  customType: string = '';
  name: string = '';
  gstCategory: GstCategory = 'GST';
  gstRate: string = '18';
  gstRateManual: number | null = null;
  amount: number | null = null;
  notes: string = '';

  readonly expenseTypes = EXPENSE_TYPES;
  readonly gstRates = ['5', '12', '18', '28', 'Manual'];

  private gsapContext?: gsap.Context;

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
    // apply initial defaults for starting type
    this.applyGstDefaultsForType();
  }

  ngAfterViewInit(): void {
    this.gsapContext = gsap.context(() => {
      // Slide-in card
      gsap.from('.expense-form-card', {
        x: 40,
        opacity: 0,
        duration: 0.45,
        ease: 'power2.out'
      });

      // Form fields stagger
      gsap.from('.expense-form-card .form-label', {
        x: 16,
        opacity: 0,
        duration: 0.3,
        stagger: 0.04,
        ease: 'power1.out',
        delay: 0.1
      });

      // Summary block scale/fade
      gsap.from('.expense-summary-card', {
        scale: 0.96,
        opacity: 0,
        duration: 0.3,
        delay: 0.2,
        ease: 'power2.out'
      });

      // Hover animation for primary button
      const buttons = this.host.nativeElement.querySelectorAll('.btn-animated');
      buttons.forEach((btn) => {
        btn.addEventListener('mouseenter', () => {
          gsap.to(btn, { scale: 1.03, boxShadow: '0 10px 24px rgba(34,197,94,0.35)', duration: 0.18 });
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

  get isNoGstType(): boolean {
    return this.type === 'No GST / Exempt';
  }

  get effectiveGstRate(): number {
    if (this.isNoGstType || this.gstCategory === 'NON_GST') return 0;
    if (this.gstRate === 'Manual') {
      return Number(this.gstRateManual || 0);
    }
    return Number(this.gstRate || 0);
  }

  get computedTotals() {
    const base = Number(this.amount || 0);
    const rate = this.effectiveGstRate;
    const gstAmount = this.gstCategory === 'GST' && rate > 0 ? (base * rate) / 100 : 0;
    const total = base + gstAmount;
    return { base, gstAmount, total };
  }

  async save() {
    if (!this.expenseDate || !this.name || this.amount == null) {
      this.toast.show('Please fill required fields (date, name, amount)', 'error');
      return;
    }

    const { base, gstAmount, total } = this.computedTotals;
    const gstCategory: GstCategory = this.isNoGstType ? 'NON_GST' : this.gstCategory;

    const payload = {
      date: this.expenseDate,
      type: this.type,
      customType: this.type === 'Manual' ? (this.customType || '').trim() : '',
      name: this.name.trim(),
      gstCategory,
      gstRate: gstCategory === 'GST' ? this.effectiveGstRate : 0,
      amount: base,
      gstAmount: gstCategory === 'GST' ? gstAmount : 0,
      totalAmount: total,
      notes: (this.notes || '').trim(),
      createdAt: new Date().toISOString()
    };

    try {
      const colRef = collection(this.firestore, `stores/${this.storeId}/expenses`);
      await addDoc(colRef, payload);
      this.toast.show('Expense added', 'success');
      this.router.navigate([`/stores/${this.storeId}/expenses`]);
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to save expense', 'error');
    }
  }

  onTypeChange() {
    this.applyGstDefaultsForType();
  }

  private applyGstDefaultsForType() {
    const config = DEFAULT_GST_BY_TYPE[this.type];
    if (!config) {
      return;
    }
    this.gstCategory = config.gstCategory;
    this.gstRate = config.gstRate;
    if (this.gstRate !== 'Manual') {
      this.gstRateManual = null;
    }
  }
}

