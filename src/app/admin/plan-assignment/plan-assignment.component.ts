import { Component, OnInit, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Firestore, doc, getDoc, updateDoc, collection, addDoc, Timestamp, getDocs, query, orderBy, limit, setDoc } from '@angular/fire/firestore';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ToastService } from '../../services/toast.service';
import { AuthService } from '../../services/auth.service';
import { PlanService } from '../../services/plan.service';
import { PlanInvoiceService } from '../../services/plan-invoice.service';

interface PlanAssignment {
  moduleType: 'retailer' | 'wholesaler' | 'manufacturer';
  plan: 'free-trial' | 'starter' | 'classic' | 'pro';
  period: 0 | 1 | 2 | 3;
  validityDate: Date;
  restrictions: {
    maxProducts: number;
    maxUsers: number;
  };
  assignedBy?: string;
  assignedAt?: Timestamp;
}

interface PlanChangeLog {
  id?: string;
  storeId: string;
  previousPlan?: string;
  newPlan: string;
  previousModuleType?: string;
  newModuleType: string;
  previousPeriod?: number;
  newPeriod: number;
  previousValidity?: Timestamp;
  newValidity: Timestamp;
  changedBy: string;
  changedAt: Timestamp;
  reason?: string;
}

@Component({
  selector: 'app-plan-assignment',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './plan-assignment.component.html',
  styleUrls: ['./plan-assignment.component.css']
})
export class PlanAssignmentComponent implements OnInit {
  storeId: string = '';
  storeData: any = null;
  loading = signal(true);
  saving = signal(false);
  
  assignment: PlanAssignment = {
    moduleType: 'retailer',
    plan: 'starter',
    period: 1,
    validityDate: new Date(),
    restrictions: {
      maxProducts: 50,
      maxUsers: 1
    }
  };
  
  changeLogs = signal<PlanChangeLog[]>([]);
  
  moduleTypes = [
    { value: 'retailer', label: 'Retailer' },
    { value: 'wholesaler', label: 'Wholesaler' },
    { value: 'manufacturer', label: 'Manufacturer' }
  ];
  
  plans = [
    { value: 'free-trial', label: 'Free Trial' },
    { value: 'starter', label: 'Starter' },
    { value: 'classic', label: 'Classic' },
    { value: 'pro', label: 'Pro' }
  ];
  
  periods = [1, 2, 3];
  currentUserId: string | null = null;

  // Pricing data
  pricingData: Record<string, { starter: number; classic: number; pro: number }> = {
    retailer: { starter: 9999, classic: 14999, pro: 18999 },
    wholesaler: { starter: 9999, classic: 18999, pro: 50999 },
    manufacturer: { starter: 9999, classic: 28999, pro: 65999 }
  };

  // Period discounts
  periodDiscounts: Record<number, number> = {
    1: 0,
    2: 0.15, // 15% discount
    3: 0.30  // 30% discount
  };

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private firestore: Firestore,
    private toast: ToastService,
    private authService: AuthService,
    private planService: PlanService,
    private planInvoiceService: PlanInvoiceService
  ) {}

  async ngOnInit() {
    this.storeId = this.route.snapshot.paramMap.get('storeId') || '';
    this.currentUserId = await this.authService.getCurrentUserId();
    
    if (!this.storeId) {
      this.toast.show('Store ID not found', 'error');
      this.router.navigate(['/admin/stores']);
      return;
    }
    
    await this.loadStoreData();
    await this.loadCurrentAssignment();
    await this.loadChangeLogs();
  }

  async loadStoreData() {
    try {
      const storeRef = doc(this.firestore, 'stores', this.storeId);
      const storeSnap = await getDoc(storeRef);
      
      if (!storeSnap.exists()) {
        this.toast.show('Store not found', 'error');
        this.router.navigate(['/admin/stores']);
        return;
      }
      
      this.storeData = { id: storeSnap.id, ...storeSnap.data() };
    } catch (error) {
      console.error('Error loading store:', error);
      this.toast.show('Failed to load store data', 'error');
    }
  }

  async loadCurrentAssignment() {
    try {
      const assignmentRef = doc(this.firestore, `stores/${this.storeId}/settings/plan`);
      const assignmentSnap = await getDoc(assignmentRef);
      
      if (assignmentSnap.exists()) {
        const data = assignmentSnap.data();
        const plan = data['plan'] || 'starter';
        // Free trial has period 0, other plans default to 1
        const period = plan === 'free-trial' ? (data['period'] !== undefined ? data['period'] : 0) : (data['period'] || 1);
        this.assignment = {
          moduleType: data['moduleType'] || 'retailer',
          plan: plan as 'free-trial' | 'starter' | 'classic' | 'pro',
          period: period as 0 | 1 | 2 | 3,
          validityDate: data['validityDate']?.toDate() || new Date(),
          restrictions: data['restrictions'] || { maxProducts: 50, maxUsers: 1 }
        };
      } else {
        if (this.storeData?.type) {
          const typeLower = this.storeData.type.toLowerCase();
          if (typeLower.includes('retail')) this.assignment.moduleType = 'retailer';
          else if (typeLower.includes('wholesale')) this.assignment.moduleType = 'wholesaler';
          else if (typeLower.includes('manufactur')) this.assignment.moduleType = 'manufacturer';
        }
      }
      
      this.updateRestrictions();
    } catch (error) {
      console.error('Error loading assignment:', error);
    } finally {
      this.loading.set(false);
    }
  }

  async loadChangeLogs() {
    try {
      const logsRef = collection(this.firestore, `stores/${this.storeId}/planChangeLogs`);
      const logsQuery = query(logsRef, orderBy('changedAt', 'desc'), limit(50));
      const logsSnap = await getDocs(logsQuery);
      
      this.changeLogs.set(logsSnap.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      } as PlanChangeLog)));
    } catch (error) {
      console.error('Error loading change logs:', error);
    }
  }

  onPlanChange() {
    this.updateRestrictions();
  }

  onModuleTypeChange() {
    this.updateRestrictions();
  }

  selectPlan(planValue: string) {
    this.assignment.plan = planValue as 'free-trial' | 'starter' | 'classic' | 'pro';
    this.onPlanChange();
  }

  updateRestrictions() {
    const { moduleType, plan } = this.assignment;
    const restrictions = this.planService.getPlanRestrictions(moduleType, plan);
    this.assignment.restrictions = {
      maxProducts: restrictions.maxProducts,
      maxUsers: restrictions.maxUsers
    };
  }

  calculateValidityDate(): Date {
    // Free trial has no time limit - set to a far future date (e.g., 100 years)
    if (this.assignment.plan === 'free-trial') {
      const farFutureDate = new Date();
      farFutureDate.setFullYear(farFutureDate.getFullYear() + 100);
      return farFutureDate;
    }
    
    // Use store's created date if available, otherwise use current date
    const baseDate = this.storeData?.createdAt 
      ? (this.storeData.createdAt instanceof Date 
          ? this.storeData.createdAt 
          : this.storeData.createdAt.toDate?.() || new Date())
      : new Date();
    
    const years = Number(this.assignment.period);
    
    // Create a new date to avoid mutation
    const calculatedDate = new Date(baseDate);
    const baseYear = Number(calculatedDate.getFullYear());
    const baseMonth = Number(calculatedDate.getMonth());
    const baseDay = Number(calculatedDate.getDate());
    
    // Calculate new year
    const newYear = baseYear + years;
    
    // Create new date with calculated year
    const newDate = new Date(newYear, baseMonth, baseDay);
    
    // Validate the date
    if (isNaN(newDate.getTime())) {
      // Fallback to current date + years
      const fallbackDate = new Date();
      fallbackDate.setFullYear(fallbackDate.getFullYear() + years);
      return fallbackDate;
    }
    
    return newDate;
  }

  async saveAssignment() {
    if (!this.storeId || !this.currentUserId) return;
    
    this.saving.set(true);
    
    try {
      const prevAssignmentRef = doc(this.firestore, `stores/${this.storeId}/settings/plan`);
      const prevAssignmentSnap = await getDoc(prevAssignmentRef);
      const previousAssignment = prevAssignmentSnap.exists() ? prevAssignmentSnap.data() : null;
      
      const validityDate = this.calculateValidityDate();
      
      // Validate date is not invalid
      if (!validityDate || !(validityDate instanceof Date) || isNaN(validityDate.getTime())) {
        throw new Error('Invalid validity date calculated');
      }
      
      // Validate date is reasonable
      // Check if date is in the past (shouldn't happen, but validate)
      const now = new Date();
      if (validityDate.getTime() < now.getTime()) {
        // If date is in the past, recalculate from current date
        const correctedDate = new Date();
        correctedDate.setFullYear(correctedDate.getFullYear() + this.assignment.period);
        correctedDate.setHours(23, 59, 59, 999);
        const validityTimestamp = Timestamp.fromDate(correctedDate);
        
        const assignmentData: any = {
          moduleType: this.assignment.moduleType,
          plan: this.assignment.plan,
          period: this.assignment.plan === 'free-trial' ? 0 : this.assignment.period,
          restrictions: this.assignment.restrictions,
          validityDate: validityTimestamp,
          assignedBy: this.currentUserId,
          assignedAt: Timestamp.now(),
          updatedAt: Timestamp.now()
        };
        
        await setDoc(prevAssignmentRef, assignmentData);
        
        // Format subscription plan name
        let subscriptionPlanName = '';
        if (this.assignment.plan === 'free-trial') {
          subscriptionPlanName = 'Free Trial Plan';
        } else {
          subscriptionPlanName = `${this.assignment.period}-Year ${this.assignment.plan.charAt(0).toUpperCase() + this.assignment.plan.slice(1)} Plan`;
        }

        const storeRef = doc(this.firestore, 'stores', this.storeId);
        await updateDoc(storeRef, {
          type: this.assignment.moduleType.charAt(0).toUpperCase() + this.assignment.moduleType.slice(1),
          subscriptionPlan: subscriptionPlanName,
          validUpto: validityTimestamp,
          planDetails: {
            moduleType: this.assignment.moduleType,
            plan: this.assignment.plan,
            period: this.assignment.plan === 'free-trial' ? 0 : this.assignment.period,
            restrictions: this.assignment.restrictions
          },
          updatedAt: Timestamp.now()
        });
        
        await this.loadChangeLogs();
        this.toast.show('Plan assigned successfully!', 'success');
        
        // Generate and download invoice
        try {
          await this.generatePlanInvoice(correctedDate);
          // Wait a bit more to ensure download is triggered
          await new Promise((resolve) => setTimeout(resolve, 800));
        } catch (invoiceError) {
          console.error('Error generating invoice:', invoiceError);
          // Don't block plan assignment if invoice fails
        }
        
        // Redirect back to stores list
        this.router.navigate(['/admin/stores']);
        return;
      }
      
      // Set to end of day for consistency
      validityDate.setHours(23, 59, 59, 999);
      const validityTimestamp = Timestamp.fromDate(validityDate);
      
        const assignmentData: any = {
          moduleType: this.assignment.moduleType,
          plan: this.assignment.plan,
          period: this.assignment.plan === 'free-trial' ? 0 : this.assignment.period,
          restrictions: this.assignment.restrictions,
          validityDate: validityTimestamp,
          assignedBy: this.currentUserId,
          assignedAt: Timestamp.now(),
          updatedAt: Timestamp.now()
        };
      
      await setDoc(prevAssignmentRef, assignmentData);
      
        // Format subscription plan name
        let subscriptionPlanName = '';
        if (this.assignment.plan === 'free-trial') {
          subscriptionPlanName = 'Free Trial Plan';
        } else {
          subscriptionPlanName = `${this.assignment.period}-Year ${this.assignment.plan.charAt(0).toUpperCase() + this.assignment.plan.slice(1)} Plan`;
        }

        const storeRef = doc(this.firestore, 'stores', this.storeId);
        await updateDoc(storeRef, {
          type: this.assignment.moduleType.charAt(0).toUpperCase() + this.assignment.moduleType.slice(1),
          subscriptionPlan: subscriptionPlanName,
          validUpto: validityTimestamp,
          planDetails: {
            moduleType: this.assignment.moduleType,
            plan: this.assignment.plan,
            period: this.assignment.plan === 'free-trial' ? 0 : this.assignment.period,
            restrictions: this.assignment.restrictions
          },
          updatedAt: Timestamp.now()
        });
      
      if (previousAssignment) {
        const changeLog: PlanChangeLog = {
          storeId: this.storeId,
          previousPlan: previousAssignment['plan'],
          newPlan: this.assignment.plan,
          previousModuleType: previousAssignment['moduleType'],
          newModuleType: this.assignment.moduleType,
          previousPeriod: previousAssignment['period'],
          newPeriod: this.assignment.plan === 'free-trial' ? 0 : this.assignment.period,
          previousValidity: previousAssignment['validityDate'] instanceof Timestamp 
            ? previousAssignment['validityDate'] 
            : (previousAssignment['validityDate']?.toDate ? Timestamp.fromDate(previousAssignment['validityDate'].toDate()) : Timestamp.now()),
          newValidity: validityTimestamp,
          changedBy: this.currentUserId,
          changedAt: Timestamp.now()
        };
        
        const logsRef = collection(this.firestore, `stores/${this.storeId}/planChangeLogs`);
        await addDoc(logsRef, changeLog);
      } else {
        const changeLog: PlanChangeLog = {
          storeId: this.storeId,
          newPlan: this.assignment.plan,
          newModuleType: this.assignment.moduleType,
          newPeriod: this.assignment.plan === 'free-trial' ? 0 : this.assignment.period,
          newValidity: validityTimestamp,
          changedBy: this.currentUserId,
          changedAt: Timestamp.now(),
          reason: 'Initial plan assignment'
        };
        
        const logsRef = collection(this.firestore, `stores/${this.storeId}/planChangeLogs`);
        await addDoc(logsRef, changeLog);
      }
      
      await this.loadChangeLogs();
      this.toast.show('Plan assigned successfully!', 'success');
      
      // Generate and download invoice
      try {
        await this.generatePlanInvoice(validityDate);
        // Wait a bit more to ensure download is triggered
        await new Promise((resolve) => setTimeout(resolve, 800));
      } catch (invoiceError) {
        console.error('Error generating invoice:', invoiceError);
        // Don't block plan assignment if invoice fails
      }
      
      // Redirect back to stores list
      this.router.navigate(['/admin/stores']);
      
    } catch (error) {
      console.error('Error saving assignment:', error);
      this.toast.show('Failed to assign plan', 'error');
    } finally {
      this.saving.set(false);
    }
  }

  formatDate(date: Date | Timestamp): string {
    if (date instanceof Timestamp) {
      return date.toDate().toLocaleDateString('en-IN', { year: 'numeric', month: 'short', day: 'numeric' });
    }
    return date.toLocaleDateString('en-IN', { year: 'numeric', month: 'short', day: 'numeric' });
  }

  getBasePrice(): number {
    // Free trial has no price
    if (this.assignment.plan === 'free-trial') {
      return 0;
    }
    const module = this.assignment.moduleType;
    const plan = this.assignment.plan;
    return this.pricingData[module]?.[plan] || 0;
  }

  getPlanPrice(plan: string): number {
    // Free trial has no price
    if (plan === 'free-trial') {
      return 0;
    }
    const module = this.assignment.moduleType;
    return this.pricingData[module]?.[plan as keyof typeof this.pricingData[typeof module]] || 0;
  }

  getPeriodPrice(): number {
    // Free trial has no price
    if (this.assignment.plan === 'free-trial') {
      return 0;
    }
    const basePrice = this.getBasePrice();
    const years = this.assignment.period;
    const discount = this.periodDiscounts[years] || 0;
    const totalPrice = basePrice * years;
    return totalPrice * (1 - discount);
  }

  getDiscountAmount(): number {
    const basePrice = this.getBasePrice();
    const years = this.assignment.period;
    const discount = this.periodDiscounts[years] || 0;
    const totalPrice = basePrice * years;
    return totalPrice * discount;
  }

  getDiscountPercent(): number {
    return (this.periodDiscounts[this.assignment.period] || 0) * 100;
  }

  formatPrice(price: number): string {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0
    }).format(price);
  }

  goBack() {
    this.router.navigate(['/admin/stores']);
  }

  async generatePlanInvoice(validityDate: Date) {
    if (!this.storeData) return;

    const invoiceNumber = this.planInvoiceService.generateInvoiceNumber();
    const basePrice = this.getBasePrice();
    const totalAmount = this.getPeriodPrice();
    const discountAmount = this.getDiscountAmount();

    const invoiceData = {
      invoiceNumber: invoiceNumber,
      date: new Date(),
      store: {
        name: this.storeData.name || '',
        slug: this.storeId,
        email: this.storeData.email || '',
        phone: this.storeData.phone || '',
        address: this.storeData.address || '',
        gstin: this.storeData.gstNo || ''
      },
      plan: {
        name: this.assignment.plan === 'free-trial' ? 'Free Trial' : this.assignment.plan.charAt(0).toUpperCase() + this.assignment.plan.slice(1),
        moduleType: this.assignment.moduleType,
        period: this.assignment.plan === 'free-trial' ? 0 : this.assignment.period,
        basePrice: basePrice,
        discountPercent: this.getDiscountPercent(),
        discountAmount: discountAmount,
        totalAmount: totalAmount,
        validityDate: validityDate
      }
    };

    await this.planInvoiceService.downloadInvoice(invoiceData);
  }
}

