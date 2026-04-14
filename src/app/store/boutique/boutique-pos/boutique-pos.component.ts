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
  query,
  limit,
} from '@angular/fire/firestore';
import { Storage, ref, uploadBytes, getDownloadURL } from '@angular/fire/storage';
import { ToastService } from '../../../services/toast.service';
import { BOUTIQUE_MEASUREMENT_OPTIONS, BOUTIQUE_MEASUREMENT_CUSTOM_OPTION } from '../boutique.constants';
import { BoutiqueInvoiceService, BoutiqueInvoiceData } from '../services/boutique-invoice.service';
import { calculateGstComponents } from '../../../utils/gst-slab.util';
import { CreditManagementService } from '../../credit-management/credit-management.service';
import type { CreditAccount } from '../../credit-management/credit-management.service';

export interface BoutiqueMeasurementEntry {
  name: string;
  value: string;
  /** When name is "Custom (type below)", this holds the typed custom measurement name */
  customName?: string;
}

export interface BoutiqueLineItem {
  productName: string;
  price: number; // Unit price (base or with GST depending on pricingMode)
  quantity: number;
  total: number; // price * quantity
  measurements: BoutiqueMeasurementEntry[];
  details: string;
  /** Reference image URLs (multiple uploads to Storage) */
  referenceImageUrls?: string[];
  /** Trial date (e.g. for fitting) */
  trialDate?: string;
  /** Expected delivery date */
  deliveryDate?: string;
  /** Manual management / notes when no system value */
  managementNotes?: string;
  /** Voice note recording URL (uploaded to Storage) */
  voiceNoteUrl?: string;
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
  customMeasurementOption = BOUTIQUE_MEASUREMENT_CUSTOM_OPTION;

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

  /** Voice recording: index of item being recorded, or null */
  recordingItemIndex: number | null = null;
  private mediaRecorder: MediaRecorder | null = null;
  private voiceAudioChunks: Blob[] = [];
  private voiceRecordingItem: BoutiqueLineItem | null = null;
  voiceRecordUploading = false;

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
    private storage: Storage,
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
      const snap = await getDocs(query(ref, limit(500)));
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
      referenceImageUrls: [],
      trialDate: undefined,
      deliveryDate: undefined,
      managementNotes: undefined,
      voiceNoteUrl: undefined,
    });
  }

  onReferenceImageChange(item: BoutiqueLineItem, event: Event): void {
    const input = event.target as HTMLInputElement;
    const files = input?.files;
    if (!files?.length || !this.storeId) return;
    if (!item.referenceImageUrls) item.referenceImageUrls = [];
    const uploadOne = (file: File): Promise<string> => {
      const ext = file.name.split('.').pop() || 'jpg';
      const path = `stores/${this.storeId}/boutiqueReference/${Date.now()}_${Math.random().toString(36).slice(2)}.${ext}`;
      const storageRef = ref(this.storage, path);
      return uploadBytes(storageRef, file).then(() => getDownloadURL(storageRef));
    };
    Promise.all(Array.from(files).map((f) => uploadOne(f)))
      .then((urls) => {
        item.referenceImageUrls!.push(...urls);
        input.value = '';
      })
      .catch((err) => {
        console.error('Reference image upload failed', err);
        this.toast.show('Failed to upload reference image(s)', 'error');
        input.value = '';
      });
  }

  removeReferenceImage(item: BoutiqueLineItem, index: number): void {
    if (!item.referenceImageUrls) return;
    item.referenceImageUrls.splice(index, 1);
  }

  async startVoiceRecord(item: BoutiqueLineItem, index: number): Promise<void> {
    if (this.recordingItemIndex !== null) {
      this.toast.show('Stop the current recording first', 'error');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      this.voiceAudioChunks = [];
      const storeId = this.storeId;
      const storageRef = this.storage;
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) this.voiceAudioChunks.push(e.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const itemToUpdate = this.voiceRecordingItem;
        this.mediaRecorder = null;
        this.recordingItemIndex = null;
        this.voiceRecordingItem = null;
        const chunks = [...this.voiceAudioChunks];
        this.voiceAudioChunks = [];
        if (chunks.length === 0 || !storeId || !itemToUpdate) {
          this.voiceRecordUploading = false;
          return;
        }
        this.voiceRecordUploading = true;
        const blob = new Blob(chunks, { type: 'audio/webm' });
        const path = `stores/${storeId}/boutiqueVoice/${Date.now()}_${Math.random().toString(36).slice(2)}.webm`;
        const refStorage = ref(storageRef, path);
        uploadBytes(refStorage, blob)
          .then(() => getDownloadURL(refStorage))
          .then((url) => {
            itemToUpdate.voiceNoteUrl = url;
            this.toast.show('Voice note saved', 'success');
          })
          .catch((e) => {
            console.error('Voice upload failed', e);
            this.toast.show('Failed to save voice note', 'error');
          })
          .finally(() => {
            this.voiceRecordUploading = false;
          });
      };
      recorder.start(200);
      this.mediaRecorder = recorder;
      this.voiceRecordingItem = item;
      this.recordingItemIndex = index;
      this.toast.show('Recording... Click Stop when done', 'info');
    } catch (err: any) {
      console.error('Voice record start failed', err);
      if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
        this.toast.show('Microphone permission denied. Allow access to record voice.', 'error');
      } else {
        this.toast.show('Could not access microphone. Check permissions.', 'error');
      }
    }
  }

  stopVoiceRecord(): void {
    if (!this.mediaRecorder || this.recordingItemIndex === null) return;
    this.mediaRecorder.stop();
  }

  removeVoiceNote(item: BoutiqueLineItem): void {
    item.voiceNoteUrl = undefined;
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
          measurements: (i.measurements || [])
            .map((m) => ({
              name: m.name === this.customMeasurementOption ? (m.customName || '').trim() : (m.name || '').trim(),
              value: m.value || '',
            }))
            .filter((m) => m.name),
          details: (i.details || '').trim(),
          referenceImageUrls: Array.isArray(i.referenceImageUrls) ? i.referenceImageUrls : [],
          trialDate: i.trialDate || null,
          deliveryDate: i.deliveryDate || null,
          managementNotes: (i.managementNotes || '').trim() || null,
          voiceNoteUrl: i.voiceNoteUrl || null,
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
          measurements: (i.measurements || [])
            .map((m) => ({
              name: m.name === this.customMeasurementOption ? (m.customName || '').trim() : (m.name || '').trim(),
              value: m.value || '',
            }))
            .filter((m) => m.name)
            .map((m) => ({ name: m.name, value: m.value })),
          details: (i.details || '').trim(),
          trialDate: i.trialDate || undefined,
          deliveryDate: i.deliveryDate || undefined,
          managementNotes: (i.managementNotes || '').trim() || undefined,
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
