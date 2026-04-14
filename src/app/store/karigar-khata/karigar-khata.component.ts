import { Component, OnInit, OnDestroy, ViewEncapsulation, ChangeDetectorRef } from '@angular/core';
import { CommonModule, DatePipe, CurrencyPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Firestore, collection, getDocs, addDoc, Timestamp, onSnapshot, Unsubscribe, query, limit } from '@angular/fire/firestore';
import { ToastService } from '../../services/toast.service';
import { AuthService } from '../../services/auth.service';

interface Karigar {
  id?: string;
  fullName: string;
  mobileNumber: string;
  city?: string;
  primaryProcess: string;
  wip?: number;
  balance?: number;
  createdAt?: any;
}

interface WorkHistory {
  id: string;
  date: Date | null;
  jobslip: string;
  jobslipId?: string;
  item: string;
  given: number;
  received: number;
  rate: number;
  total: number;
  status: string;
  karigarId: string;
}

interface Payment {
  id: string;
  date: Date | null;
  description: string;
  mode: string;
  workAmount: number;
  paidAmount: number;
  karigarId: string;
}

interface IssuedMaterial {
  id: string;
  dateIssued: Date | null;
  materialName: string;
  qtyIssued: number;
  unit: string;
  returned: number;
  balance: number;
  status: string;
  karigarId: string;
}

@Component({
  selector: 'app-karigar-khata',
  standalone: true,
  imports: [CommonModule, FormsModule, DatePipe, CurrencyPipe],
  templateUrl: './karigar-khata.component.html',
  styleUrls: ['./karigar-khata.component.css'],
  encapsulation: ViewEncapsulation.None
})
export class KarigarKhataComponent implements OnInit, OnDestroy {
  storeId = '';
  karigars: Karigar[] = [];
  selectedKarigar: Karigar | null = null;
  searchQuery = '';
  filteredKarigars: Karigar[] = [];
  
  activeTab: 'workHistory' | 'payments' | 'issuedMaterials' = 'workHistory';
  
  workHistory: WorkHistory[] = [];
  payments: Payment[] = [];
  issuedMaterials: IssuedMaterial[] = [];
  
  showAddKarigarModal = false;
  showPaymentModal = false;
  showIssueMaterialModal = false;
  
  private workHistoryUnsubscribe: Unsubscribe | null = null;
  
  newKarigar: Partial<Karigar> = {
    fullName: '',
    mobileNumber: '',
    city: '',
    primaryProcess: 'Stitching'
  };
  
  paymentData = {
    amount: 0,
    date: new Date().toISOString().split('T')[0],
    paymentMode: 'Cash',
    remarks: ''
  };
  
  materialData = {
    materialName: '',
    quantity: 0,
    unit: 'Pcs',
    date: new Date().toISOString().split('T')[0]
  };
  
  processOptions = ['Stitching', 'Embroidery', 'Finishing', 'Cutting', 'Packing'];
  paymentModes = ['Cash', 'UPI', 'Bank Transfer', 'Cheque'];
  materialUnits = ['Pcs', 'Kg', 'Meter', 'Cones', 'Rolls'];
  
  loading = false;
  
  constructor(
    private route: ActivatedRoute,
    private firestore: Firestore,
    private toast: ToastService,
    private authService: AuthService,
    private router: Router,
    private cdr: ChangeDetectorRef
  ) {}
  
  ngOnInit(): void {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    if (!slug) {
      this.toast.show('Invalid store ID', 'error');
      return;
    }
    this.storeId = slug;
    this.loadKarigars();
    
    // Check for karigarId query parameter
    const karigarId = this.route.snapshot.queryParams['karigarId'];
    if (karigarId) {
      // Wait for karigars to load, then select the specified karigar
      setTimeout(() => {
        const karigar = this.karigars.find(k => k.id === karigarId);
        if (karigar) {
          this.selectKarigar(karigar);
        }
      }, 500);
    }
  }
  
  async loadKarigars(): Promise<void> {
    try {
      this.loading = true;
      const karigarsRef = collection(this.firestore, `stores/${this.storeId}/karigars`);
      const snap = await getDocs(query(karigarsRef, limit(200)));
      
      this.karigars = snap.docs.map(docSnap => ({
        id: docSnap.id,
        ...docSnap.data()
      })) as Karigar[];
      
      this.filterKarigars();
      
      if (this.karigars.length > 0) {
        await Promise.all(this.karigars.map(async (karigar) => {
          const stats = await this.calculateKarigarStats(karigar.id!);
          karigar.wip = stats.wip;
          karigar.balance = stats.balance;
        }));
        this.filterKarigars();
        
        // Check if karigarId query parameter exists
        const karigarId = this.route.snapshot.queryParams['karigarId'];
        if (karigarId) {
          const karigar = this.karigars.find(k => k.id === karigarId);
          if (karigar) {
            this.selectKarigar(karigar);
          } else if (!this.selectedKarigar && this.karigars.length > 0) {
            this.selectKarigar(this.karigars[0]);
          }
        } else if (!this.selectedKarigar && this.karigars.length > 0) {
          this.selectKarigar(this.karigars[0]);
        }
      }
    } catch (error: any) {
      console.error('Error loading karigars:', error);
      this.toast.show('Failed to load karigars', 'error');
    } finally {
      this.loading = false;
    }
  }
  
  async calculateKarigarStats(karigarId: string): Promise<{ wip: number; balance: number }> {
    let wip = 0;
    let balance = 0;
    
    try {
      const [jobslipsSnap, workHistorySnap, paymentsSnap] = await Promise.all([
        getDocs(collection(this.firestore, `stores/${this.storeId}/jobslips`)).catch(() => ({ docs: [] })),
        getDocs(collection(this.firestore, `stores/${this.storeId}/karigars/${karigarId}/workHistory`)).catch(() => ({ docs: [] })),
        getDocs(collection(this.firestore, `stores/${this.storeId}/karigars/${karigarId}/payments`)).catch(() => ({ docs: [] }))
      ]);
      
      jobslipsSnap.docs.forEach(doc => {
        const data = doc.data();
        if (data['karigarId'] === karigarId && ['Issued', 'In Progress'].includes(data['status'])) {
          const issued = Number(data['issuedQty'] || 0);
          const received = Number(data['receivedQty'] || 0);
          wip += (issued - received);
        }
      });
      
      let totalEarned = 0;
      workHistorySnap.docs.forEach(doc => {
        const data = doc.data();
        totalEarned += Number(data['total'] || 0);
      });
      
      let totalPaid = 0;
      paymentsSnap.docs.forEach(doc => {
        const data = doc.data();
        totalPaid += Number(data['paidAmount'] || 0);
      });
      
      balance = totalEarned - totalPaid;
    } catch (error) {
      console.error('Error calculating stats:', error);
    }
    
    return { wip, balance };
  }
  
  filterKarigars(): void {
    if (!this.searchQuery.trim()) {
      this.filteredKarigars = [...this.karigars];
      return;
    }
    const query = this.searchQuery.toLowerCase();
    this.filteredKarigars = this.karigars.filter(k =>
      k.fullName.toLowerCase().includes(query) ||
      k.mobileNumber.includes(query) ||
      k.primaryProcess.toLowerCase().includes(query)
    );
  }
  
  async selectKarigar(karigar: Karigar): Promise<void> {
    this.selectedKarigar = karigar;
    this.activeTab = 'workHistory';
    this.cdr.markForCheck();
    await this.loadKarigarDetails();
    this.cdr.detectChanges();
  }
  
  async loadKarigarDetails(): Promise<void> {
    if (!this.selectedKarigar?.id) return;
    await Promise.all([
      this.loadWorkHistory(),
      this.loadPayments(),
      this.loadIssuedMaterials()
    ]);
  }
  
  async loadWorkHistory(): Promise<void> {
    if (!this.selectedKarigar?.id) {
      this.workHistory = [];
      this.cdr.detectChanges();
      return;
    }
    
    if (this.workHistoryUnsubscribe) {
      this.workHistoryUnsubscribe();
      this.workHistoryUnsubscribe = null;
    }
    
    try {
      const workHistoryRef = collection(this.firestore, `stores/${this.storeId}/karigars/${this.selectedKarigar.id}/workHistory`);
      
      const snap = await getDocs(workHistoryRef);
      const normalized = this.normalizeWorkHistory(snap.docs);
      this.workHistory = [...normalized];
      this.cdr.markForCheck();
      this.cdr.detectChanges();
      
      this.workHistoryUnsubscribe = onSnapshot(workHistoryRef, (snap) => {
        const normalized = this.normalizeWorkHistory(snap.docs);
        this.workHistory = [...normalized];
        this.cdr.markForCheck();
        this.cdr.detectChanges();
      });
    } catch (error: any) {
      console.error('Error loading work history:', error);
      this.workHistory = [];
      this.cdr.detectChanges();
    }
  }
  
  private normalizeWorkHistory(docs: any[]): WorkHistory[] {
    return docs.map(doc => {
      const data = doc.data();
      let dateValue: Date | null = null;
      const dateField = data['date'] || data['createdAt'];
      
      if (dateField) {
        if (dateField.toDate && typeof dateField.toDate === 'function') {
          dateValue = dateField.toDate();
        } else if (dateField.seconds) {
          dateValue = new Date(dateField.seconds * 1000);
        } else if (dateField instanceof Date) {
          dateValue = dateField;
        }
      }
      
      return {
        id: doc.id,
        date: dateValue,
        jobslip: String(data['jobslip'] || ''),
        jobslipId: String(data['jobslipId'] || ''),
        item: String(data['item'] || 'N/A'),
        given: Number(data['given'] || 0),
        received: Number(data['received'] || 0),
        rate: Number(data['rate'] || 0),
        total: Number(data['total'] || 0),
        status: String(data['status'] || 'In Progress'),
        karigarId: String(data['karigarId'] || this.selectedKarigar?.id || '')
      } as WorkHistory;
    }).sort((a, b) => {
      const timeA = a.date ? a.date.getTime() : 0;
      const timeB = b.date ? b.date.getTime() : 0;
      return timeB - timeA;
    });
  }
  
  async loadPayments(): Promise<void> {
    if (!this.selectedKarigar?.id) {
      this.payments = [];
      this.cdr.detectChanges();
      return;
    }
    
    try {
      const paymentsRef = collection(this.firestore, `stores/${this.storeId}/karigars/${this.selectedKarigar.id}/payments`);
      const snap = await getDocs(paymentsRef);
      const normalized = this.normalizePayments(snap.docs);
      this.payments = [...normalized];
      this.cdr.markForCheck();
      this.cdr.detectChanges();
    } catch (error: any) {
      console.error('Error loading payments:', error);
      this.payments = [];
      this.cdr.detectChanges();
    }
  }
  
  private normalizePayments(docs: any[]): Payment[] {
    return docs.map(doc => {
      const data = doc.data();
      let dateValue: Date | null = null;
      const dateField = data['date'] || data['createdAt'];
      
      if (dateField) {
        if (dateField.toDate && typeof dateField.toDate === 'function') {
          dateValue = dateField.toDate();
        } else if (dateField.seconds) {
          dateValue = new Date(dateField.seconds * 1000);
        } else if (dateField instanceof Date) {
          dateValue = dateField;
        }
      }
      
      return {
        id: doc.id,
        date: dateValue,
        description: String(data['description'] || 'Payment'),
        mode: String(data['mode'] || 'Cash'),
        workAmount: Number(data['workAmount'] || 0),
        paidAmount: Number(data['paidAmount'] || 0),
        karigarId: String(data['karigarId'] || this.selectedKarigar?.id || '')
      } as Payment;
    }).sort((a, b) => {
      const timeA = a.date ? a.date.getTime() : 0;
      const timeB = b.date ? b.date.getTime() : 0;
      return timeB - timeA;
    });
  }
  
  async loadIssuedMaterials(): Promise<void> {
    if (!this.selectedKarigar?.id) {
      this.issuedMaterials = [];
      this.cdr.detectChanges();
      return;
    }
    
    try {
      const materialsRef = collection(this.firestore, `stores/${this.storeId}/karigars/${this.selectedKarigar.id}/issuedMaterials`);
      const snap = await getDocs(materialsRef);
      const normalized = this.normalizeIssuedMaterials(snap.docs);
      this.issuedMaterials = [...normalized];
      this.cdr.markForCheck();
      this.cdr.detectChanges();
    } catch (error: any) {
      console.error('Error loading issued materials:', error);
      this.issuedMaterials = [];
      this.cdr.detectChanges();
    }
  }
  
  private normalizeIssuedMaterials(docs: any[]): IssuedMaterial[] {
    return docs.map(doc => {
      const data = doc.data();
      let dateValue: Date | null = null;
      const dateField = data['dateIssued'] || data['createdAt'];
      
      if (dateField) {
        if (dateField.toDate && typeof dateField.toDate === 'function') {
          dateValue = dateField.toDate();
        } else if (dateField.seconds) {
          dateValue = new Date(dateField.seconds * 1000);
        } else if (dateField instanceof Date) {
          dateValue = dateField;
        }
      }
      
      return {
        id: doc.id,
        dateIssued: dateValue,
        materialName: String(data['materialName'] || ''),
        qtyIssued: Number(data['qtyIssued'] || 0),
        unit: String(data['unit'] || 'Pcs'),
        returned: Number(data['returned'] || 0),
        balance: Number(data['balance'] || data['qtyIssued'] || 0),
        status: String(data['status'] || 'Pending'),
        karigarId: String(data['karigarId'] || this.selectedKarigar?.id || '')
      } as IssuedMaterial;
    }).sort((a, b) => {
      const timeA = a.dateIssued ? a.dateIssued.getTime() : 0;
      const timeB = b.dateIssued ? b.dateIssued.getTime() : 0;
      return timeB - timeA;
    });
  }
  
  async refreshWorkHistory(): Promise<void> {
    if (this.selectedKarigar?.id) {
      await this.loadWorkHistory();
      this.toast.show('Work history refreshed', 'success');
    }
  }
  
  openAddKarigarModal(): void {
    this.showAddKarigarModal = true;
    this.newKarigar = {
      fullName: '',
      mobileNumber: '',
      city: '',
      primaryProcess: 'Stitching'
    };
  }
  
  closeAddKarigarModal(): void {
    this.showAddKarigarModal = false;
  }
  
  async saveKarigar(): Promise<void> {
    if (!this.newKarigar.fullName || !this.newKarigar.mobileNumber) {
      this.toast.show('Please fill required fields', 'error');
      return;
    }
    
    try {
      this.loading = true;
      const karigarsRef = collection(this.firestore, `stores/${this.storeId}/karigars`);
      await addDoc(karigarsRef, {
        ...this.newKarigar,
        createdAt: Timestamp.now(),
        wip: 0,
        balance: 0
      });
      
      this.toast.show('Karigar added successfully', 'success');
      this.closeAddKarigarModal();
      await this.loadKarigars();
    } catch (error: any) {
      console.error('Error saving karigar:', error);
      this.toast.show('Failed to add karigar', 'error');
    } finally {
      this.loading = false;
    }
  }
  
  openPaymentModal(): void {
    if (!this.selectedKarigar) {
      this.toast.show('Please select a karigar first', 'error');
      return;
    }
    this.showPaymentModal = true;
    this.paymentData = {
      amount: 0,
      date: new Date().toISOString().split('T')[0],
      paymentMode: 'Cash',
      remarks: ''
    };
  }
  
  closePaymentModal(): void {
    this.showPaymentModal = false;
  }
  
  async recordPayment(): Promise<void> {
    if (!this.selectedKarigar?.id || !this.paymentData.amount) {
      this.toast.show('Please enter payment amount', 'error');
      return;
    }
    
    try {
      this.loading = true;
      const paymentsRef = collection(this.firestore, `stores/${this.storeId}/karigars/${this.selectedKarigar.id}/payments`);
      await addDoc(paymentsRef, {
        date: Timestamp.fromDate(new Date(this.paymentData.date)),
        description: this.paymentData.remarks || 'Payment',
        mode: this.paymentData.paymentMode,
        paidAmount: Number(this.paymentData.amount),
        workAmount: 0,
        karigarId: this.selectedKarigar.id,
        createdAt: Timestamp.now()
      });
      
      this.toast.show('Payment recorded successfully', 'success');
      this.closePaymentModal();
      await this.loadPayments();
      await this.loadKarigars();
    } catch (error: any) {
      console.error('Error recording payment:', error);
      this.toast.show('Failed to record payment', 'error');
    } finally {
      this.loading = false;
    }
  }
  
  openIssueMaterialModal(): void {
    if (!this.selectedKarigar) {
      this.toast.show('Please select a karigar first', 'error');
      return;
    }
    this.showIssueMaterialModal = true;
    this.materialData = {
      materialName: '',
      quantity: 0,
      unit: 'Pcs',
      date: new Date().toISOString().split('T')[0]
    };
  }
  
  closeIssueMaterialModal(): void {
    this.showIssueMaterialModal = false;
  }
  
  async issueMaterial(): Promise<void> {
    if (!this.selectedKarigar?.id || !this.materialData.materialName || !this.materialData.quantity) {
      this.toast.show('Please fill all required fields', 'error');
      return;
    }
    
    try {
      this.loading = true;
      const materialsRef = collection(this.firestore, `stores/${this.storeId}/karigars/${this.selectedKarigar.id}/issuedMaterials`);
      await addDoc(materialsRef, {
        dateIssued: Timestamp.fromDate(new Date(this.materialData.date)),
        materialName: String(this.materialData.materialName),
        qtyIssued: Number(this.materialData.quantity),
        unit: String(this.materialData.unit),
        returned: 0,
        balance: Number(this.materialData.quantity),
        status: 'Pending',
        karigarId: this.selectedKarigar.id,
        createdAt: Timestamp.now()
      });
      
      this.toast.show('Material issued successfully', 'success');
      this.closeIssueMaterialModal();
      await this.loadIssuedMaterials();
    } catch (error: any) {
      console.error('Error issuing material:', error);
      this.toast.show('Failed to issue material', 'error');
    } finally {
      this.loading = false;
    }
  }
  
  getAvatarText(karigar: Karigar): string {
    return karigar.fullName.substring(0, 1).toUpperCase();
  }
  
  getBalanceClass(balance: number): string {
    return balance >= 0 ? 'text-success' : 'text-danger';
  }
  
  getStatusClass(status: string): string {
    const statusMap: Record<string, string> = {
      'Completed': 'badge-success',
      'In Progress': 'badge-warning',
      'Pending': 'badge-info',
      'Delayed': 'badge-danger'
    };
    return statusMap[status] || 'badge-secondary';
  }
  
  navigateToJobSlip(jobslipId: string): void {
    this.router.navigate([`/stores/${this.storeId}/job-slips`], { queryParams: { id: jobslipId } });
  }
  
  trackByWorkId(index: number, work: WorkHistory): string {
    return work.id;
  }
  
  trackByPaymentId(index: number, payment: Payment): string {
    return payment.id;
  }
  
  trackByMaterialId(index: number, material: IssuedMaterial): string {
    return material.id;
  }
  
  setActiveTab(tab: 'workHistory' | 'payments' | 'issuedMaterials'): void {
    this.activeTab = tab;
    this.cdr.markForCheck();
    this.cdr.detectChanges();
  }
  
  getFormattedDate(date: Date | null): string {
    if (!date || !(date instanceof Date) || isNaN(date.getTime())) {
      return '—';
    }
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
  
  getRemainingPayment(payment: Payment): number {
    if (!this.selectedKarigar?.id || !payment.date) {
      return 0;
    }
    
    // Calculate total earned from work history up to payment date (inclusive)
    let totalEarned = 0;
    this.workHistory.forEach(work => {
      if (work.date && work.date <= payment.date!) {
        totalEarned += work.total;
      }
    });
    
    // Calculate total paid including this payment
    let totalPaid = 0;
    this.payments.forEach(p => {
      if (p.date && p.date <= payment.date!) {
        totalPaid += p.paidAmount;
      }
    });
    
    // Remaining payment = total earned - total paid
    return Math.max(0, totalEarned - totalPaid);
  }
  
  ngOnDestroy(): void {
    if (this.workHistoryUnsubscribe) {
      this.workHistoryUnsubscribe();
      this.workHistoryUnsubscribe = null;
    }
  }
}
