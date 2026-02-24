import { Component, OnInit, HostListener } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  Firestore,
  collection,
  getDocs,
  addDoc,
  Timestamp,
  doc,
  getDoc,
} from '@angular/fire/firestore';
import { ToastService } from '../../../services/toast.service';
import { BOUTIQUE_MEASUREMENT_OPTIONS } from '../boutique.constants';
import { BoutiqueInvoiceService, BoutiqueInvoiceData } from '../services/boutique-invoice.service';
import { calculateGstComponents } from '../../../utils/gst-slab.util';
import { CreditManagementService } from '../../credit-management/credit-management.service';
import type { CreditAccount } from '../../credit-management/credit-management.service';

export interface BoutiqueMeasurementEntry {
  name: string;
  value: string;
}

export interface BoutiqueLineItem {
  productName: string;
  price: number; // Unit price (base or with GST depending on pricingMode)
  quantity: number;
  total: number; // price * quantity
  measurements: BoutiqueMeasurementEntry[];
  details: string;
  // GST fields (calculated on the fly)
  gstRate?: number;
  gstAmount?: number;
  baseAmount?: number;
  totalWithGst?: number;
  cgst?: number;
  sgst?: number;
  igst?: number;
}

@Component({
  selector: 'app-boutique-pos',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './boutique-pos.component.html',
  styleUrls: ['./boutique-pos.component.css'],
})
export class BoutiquePosComponent implements OnInit {
  storeId = '';
  loading = false;

  measurementOptions = BOUTIQUE_MEASUREMENT_OPTIONS;

  customers: any[] = [];
  filteredCustomers: any[] = [];
  selectedCustomer: any = null;
  customerSearch = '';
  showCustomerDropdown = false;
  showAddCustomerModal = false;
  newCustomer: {
    firstName: string;
    lastName: string;
    phone: string;
    email: string;
    address: string;
    city: string;
    state: string;
    pin: string;
  } = {
    firstName: '',
    lastName: '',
    phone: '',
    email: '',
    address: '',
    city: '',
    state: '',
    pin: ''
  };

  lineItems: BoutiqueLineItem[] = [];
  paymentMethod: 'cash' | 'card' | 'upi' | 'other' = 'cash';

  /** Advance already given (₹). Pending = total - advance */
  advancePaid = 0;

  /** GST Settings */
  pricingMode: 'inclusive' | 'exclusive' = 'exclusive'; // Default: exclusive (price + GST)
  storeState = '';
  storeProfile: any = null;
  /** Store type for wholesaler credit checks */
  storeType: string = 'retailer';
  /** Wholesaler only: credit account for selected customer */
  customerCreditAccount: CreditAccount | null = null;
  customerCreditAccountLoading = false;
  /** Wholesaler only: when true, order is billed on credit and limit is enforced */
  billOnCredit = false;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private firestore: Firestore,
    private toast: ToastService,
    private boutiqueInvoice: BoutiqueInvoiceService,
    private creditService: CreditManagementService
  ) {}

  ngOnInit(): void {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    if (!slug) {
      this.router.navigate(['/not-found']);
      return;
    }
    this.storeId = slug;
    this.loadCustomers();
    this.loadStoreProfile();
  }

  async loadStoreProfile(): Promise<void> {
    try {
      const profileRef = doc(this.firestore, `stores/${this.storeId}/settings/profile`);
      const storeRef = doc(this.firestore, `stores/${this.storeId}`);
      const [profileSnap, storeSnap] = await Promise.all([getDoc(profileRef), getDoc(storeRef)]);
      
      if (profileSnap.exists()) {
        this.storeProfile = profileSnap.data();
      }
      if (storeSnap.exists()) {
        const storeData = storeSnap.data() as any;
        this.storeState = this.storeProfile?.state || storeData?.state || '';
        const type = (storeData?.type || '').toLowerCase();
        if (type.includes('wholesale')) this.storeType = 'wholesaler';
        else if (type.includes('manufactur')) this.storeType = 'manufacturer';
        else this.storeType = 'retailer';
      }
    } catch (e) {
      console.error('Load store profile error', e);
    }
  }

  @HostListener('document:click', ['$event'])
  handleClickOutside(event: MouseEvent): void {
    const target = event.target as HTMLElement;
    if (!target.closest('.boutique-customer-dropdown')) {
      this.showCustomerDropdown = false;
    }
  }

  async loadCustomers(): Promise<void> {
    try {
      const ref = collection(this.firestore, `stores/${this.storeId}/customers`);
      const snap = await getDocs(ref);
      this.customers = snap.docs.map((d) => ({
        id: d.id,
        ...d.data(),
        fullName: `${(d.data() as any)['firstName'] || ''} ${(d.data() as any)['lastName'] || ''}`.trim(),
      }));
    } catch (e) {
      console.error('Load customers error', e);
    }
  }

  filterCustomers(): void {
    const term = this.customerSearch.trim().toLowerCase();
    if (!term) {
      this.filteredCustomers = [];
      this.showCustomerDropdown = false;
      return;
    }
    this.filteredCustomers = this.customers.filter((c) => {
      const name = (c.fullName || '').toLowerCase();
      const phone = ((c.phone || '') + '').replace(/\s+/g, '');
      const email = (c.email || '').toLowerCase();
      return name.includes(term) || phone.includes(term.replace(/\s+/g, '')) || email.includes(term);
    });
    this.showCustomerDropdown = true;
  }

  selectCustomer(c: any): void {
    this.selectedCustomer = c;
    this.customerSearch = c.fullName;
    this.showCustomerDropdown = false;
    if (this.storeType === 'wholesaler') this.loadCustomerCreditAccount();
    this.recalcTotals();
  }

  clearCustomer(): void {
    this.selectedCustomer = null;
    this.customerSearch = '';
    this.customerCreditAccount = null;
    this.billOnCredit = false;
    this.recalcTotals();
  }

  openAddCustomerModal(): void {
    this.showAddCustomerModal = true;
  }

  closeAddCustomerModal(): void {
    this.showAddCustomerModal = false;
    this.newCustomer = {
      firstName: '',
      lastName: '',
      phone: '',
      email: '',
      address: '',
      city: '',
      state: '',
      pin: ''
    };
  }

  async saveNewCustomer(): Promise<void> {
    if (!this.newCustomer.firstName?.trim() || !this.newCustomer.phone?.trim() || !this.newCustomer.email?.trim()) {
      this.toast.show('Please fill First Name, Phone and Email', 'error');
      return;
    }
    this.loading = true;
    try {
      const customerRef = collection(this.firestore, `stores/${this.storeId}/customers`);
      const docRef = await addDoc(customerRef, {
        ...this.newCustomer,
        createdAt: Timestamp.now()
      });
      this.toast.show('Customer added successfully', 'success');
      await this.loadCustomers();
      const added = this.customers.find((c) => c.id === docRef.id);
      if (added) this.selectCustomer(added);
      this.closeAddCustomerModal();
    } catch (err: any) {
      console.error('Error saving customer:', err);
      this.toast.show('Failed to save customer', 'error');
    } finally {
      this.loading = false;
    }
  }

  async loadCustomerCreditAccount(): Promise<void> {
    if (!this.storeId || !this.selectedCustomer?.id) {
      this.customerCreditAccount = null;
      return;
    }
    this.customerCreditAccountLoading = true;
    this.customerCreditAccount = null;
    try {
      this.customerCreditAccount = await this.creditService.getAccountByCustomerId(this.storeId, this.selectedCustomer.id);
    } catch (err) {
      console.error('Error loading customer credit:', err);
    } finally {
      this.customerCreditAccountLoading = false;
    }
  }

  addLineItem(): void {
    this.lineItems.push({
      productName: '',
      price: 0,
      quantity: 1,
      total: 0,
      measurements: [],
      details: '',
    });
  }

  removeLineItem(index: number): void {
    this.lineItems.splice(index, 1);
    this.recalcTotals();
  }

  addMeasurement(item: BoutiqueLineItem): void {
    item.measurements.push({ name: '', value: '' });
  }

  removeMeasurement(item: BoutiqueLineItem, idx: number): void {
    item.measurements.splice(idx, 1);
  }

  onItemChange(item: BoutiqueLineItem): void {
    item.total = Math.round(item.price * item.quantity * 100) / 100;
    this.calculateItemGst(item);
  }

  calculateItemGst(item: BoutiqueLineItem): void {
    const customerState = this.selectedCustomer?.state || '';
    const gst = calculateGstComponents(
      item.total,
      item.price,
      this.pricingMode,
      1, // pieceCount = 1 for boutique items
      this.storeState,
      customerState
    );
    
    item.baseAmount = gst.baseAmount;
    item.gstAmount = gst.gstAmount;
    item.totalWithGst = gst.totalWithGst;
    item.gstRate = gst.rate;
    item.cgst = gst.cgst || 0;
    item.sgst = gst.sgst || 0;
    item.igst = gst.igst || 0;
  }

  recalcTotals(): void {
    this.lineItems.forEach((item) => {
      item.total = Math.round(item.price * item.quantity * 100) / 100;
      this.calculateItemGst(item);
    });
  }

  get subtotal(): number {
    if (this.pricingMode === 'inclusive') {
      return Math.round(this.lineItems.reduce((sum, i) => sum + (i.baseAmount || 0), 0) * 100) / 100;
    } else {
      return Math.round(this.lineItems.reduce((sum, i) => sum + i.total, 0) * 100) / 100;
    }
  }

  get totalGst(): number {
    return Math.round(this.lineItems.reduce((sum, i) => sum + (i.gstAmount || 0), 0) * 100) / 100;
  }

  get totalCgst(): number {
    return Math.round(this.lineItems.reduce((sum, i) => sum + (i.cgst || 0), 0) * 100) / 100;
  }

  get totalSgst(): number {
    return Math.round(this.lineItems.reduce((sum, i) => sum + (i.sgst || 0), 0) * 100) / 100;
  }

  get totalIgst(): number {
    return Math.round(this.lineItems.reduce((sum, i) => sum + (i.igst || 0), 0) * 100) / 100;
  }

  get grandTotal(): number {
    if (this.pricingMode === 'inclusive') {
      return Math.round(this.lineItems.reduce((sum, i) => sum + i.total, 0) * 100) / 100;
    } else {
      return Math.round(this.lineItems.reduce((sum, i) => sum + (i.totalWithGst || i.total), 0) * 100) / 100;
    }
  }

  get pendingAmount(): number {
    const adv = Number(this.advancePaid) || 0;
    return Math.max(0, Math.round((this.grandTotal - adv) * 100) / 100);
  }

  generateOrderNumber(): string {
    return `BO-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  }

  async submitOrder(): Promise<void> {
    if (!this.selectedCustomer) {
      this.toast.show('Please select a customer', 'error');
      return;
    }
    const validItems = this.lineItems.filter((i) => (i.productName || '').trim() && i.price > 0 && i.quantity > 0);
    if (validItems.length === 0) {
      this.toast.show('Add at least one item with name, price and quantity', 'error');
      return;
    }

    const orderTotal = this.grandTotal;
    if (this.storeType === 'wholesaler' && this.billOnCredit && this.customerCreditAccount) {
      const acc = this.customerCreditAccount;
      if (acc.status === 'on_hold' || acc.status === 'blocked') {
        this.toast.show('Credit account is on hold or blocked. Order cannot be placed.', 'error');
        return;
      }
      const newOutstanding = (acc.outstandingAmount || 0) + orderTotal;
      if (newOutstanding > (acc.limitInr || 0)) {
        this.toast.show(
          `Order total (₹${orderTotal.toFixed(2)}) exceeds available credit. Limit: ₹${(acc.limitInr || 0).toFixed(2)}, Outstanding: ₹${(acc.outstandingAmount || 0).toFixed(2)}.`,
          'error'
        );
        return;
      }
    }

    this.loading = true;
    try {
      const orderNumber = this.generateOrderNumber();
      const orderData = {
        orderNumber,
        status: 'Pending',
        paymentMethod: this.paymentMethod,
        pricingMode: this.pricingMode,
        createdAt: Timestamp.now(),
        customerId: this.selectedCustomer.id,
        firstName: this.selectedCustomer.firstName || '',
        lastName: this.selectedCustomer.lastName || '',
        email: this.selectedCustomer.email || '',
        phone: this.selectedCustomer.phone || '',
        address: this.selectedCustomer.address || '',
        city: this.selectedCustomer.city || '',
        state: this.selectedCustomer.state || '',
        pin: this.selectedCustomer.pin || '',
        items: validItems.map((i) => ({
          productName: (i.productName || '').trim(),
          price: i.price,
          quantity: i.quantity,
          total: i.total,
          baseAmount: i.baseAmount || 0,
          gstAmount: i.gstAmount || 0,
          totalWithGst: i.totalWithGst || i.total,
          gstRate: i.gstRate || 0,
          cgst: i.cgst || 0,
          sgst: i.sgst || 0,
          igst: i.igst || 0,
          stage: 'Pending',
          measurements: (i.measurements || []).filter((m) => (m.name || '').trim()),
          details: (i.details || '').trim(),
        })),
        subtotal: this.subtotal,
        totalGst: this.totalGst,
        cgst: this.totalCgst,
        sgst: this.totalSgst,
        igst: this.totalIgst,
        total: this.grandTotal,
        advancePaid: Math.round((Number(this.advancePaid) || 0) * 100) / 100,
        amountPaidNow: 0,
        pendingAmount: this.pendingAmount,
      };

      const colRef = collection(this.firestore, `stores/${this.storeId}/boutiqueOrders`);
      const docRef = await addDoc(colRef, orderData);
      const savedId = docRef.id;

      // Wholesaler + Bill on credit: record credit sale so limit/utilization updates
      if (this.storeType === 'wholesaler' && this.billOnCredit && this.customerCreditAccount && this.selectedCustomer) {
        try {
          await this.creditService.addTransaction(this.storeId, {
            creditAccountId: this.customerCreditAccount.id,
            customerId: this.selectedCustomer.id,
            type: 'credit_sale',
            reference: orderNumber,
            amount: this.grandTotal,
            orderId: savedId,
            status: 'pending',
            note: 'Boutique order',
          });
        } catch (creditErr) {
          console.error('Credit transaction record failed', creditErr);
          this.toast.show('Order saved but credit balance could not be updated.', 'error');
        }
      }

      this.toast.show('Boutique order saved successfully!', 'success');

      const invoiceData: BoutiqueInvoiceData = {
        orderId: savedId,
        orderNumber,
        date: new Date(),
        customer: {
          name: this.selectedCustomer.fullName || '',
          phone: this.selectedCustomer.phone,
          email: this.selectedCustomer.email,
          address: this.selectedCustomer.address,
          city: this.selectedCustomer.city,
          state: this.selectedCustomer.state,
          pin: this.selectedCustomer.pin,
        },
        items: validItems.map((i) => ({
          productName: (i.productName || '').trim(),
          quantity: i.quantity,
          unitPrice: i.price,
          total: i.total,
          baseAmount: i.baseAmount || 0,
          gstAmount: i.gstAmount || 0,
          totalWithGst: i.totalWithGst || i.total,
          gstRate: i.gstRate || 0,
          measurements: (i.measurements || []).filter((m) => (m.name || '').trim()).map((m) => ({ name: m.name, value: m.value })),
          details: (i.details || '').trim(),
        })),
        subtotal: this.subtotal,
        totalGst: this.totalGst,
        cgst: this.totalCgst,
        sgst: this.totalSgst,
        igst: this.totalIgst,
        total: this.grandTotal,
        paymentMethod: this.paymentMethod,
        status: 'Pending',
        pricingMode: this.pricingMode,
        advancePaid: Math.round((Number(this.advancePaid) || 0) * 100) / 100,
        amountPaidNow: 0,
        pendingAmount: this.pendingAmount,
      };
      await this.boutiqueInvoice.downloadInvoice(invoiceData, this.storeId);

      this.lineItems = [];
      this.selectedCustomer = null;
      this.customerSearch = '';
      this.customerCreditAccount = null;
      this.billOnCredit = false;
      this.advancePaid = 0;
    } catch (err: any) {
      console.error('Boutique order submit error', err);
      this.toast.show(err?.message || 'Failed to save order', 'error');
    } finally {
      this.loading = false;
    }
  }
}
