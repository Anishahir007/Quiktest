import { Component, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Firestore, doc, getDoc, updateDoc, collection, addDoc, getDocs, Timestamp } from '@angular/fire/firestore';
import { ToastService } from '../../../services/toast.service';
import { BoutiqueInvoiceService, BoutiqueInvoiceData } from '../services/boutique-invoice.service';
import { BOUTIQUE_ORDER_STATUSES } from '../boutique.constants';

@Component({
  selector: 'app-view-boutique-order',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './view-boutique-order.component.html',
  styleUrls: ['./view-boutique-order.component.css'],
})
export class ViewBoutiqueOrderComponent implements OnInit {
  storeId = '';
  orderId = '';
  order: any = null;
  loading = true;
  savingStage: number | null = null;
  stageOptions = [...BOUTIQUE_ORDER_STATUSES];

  // Payment tracking
  showRecordPaymentModal = false;
  recordingPayment = false;
  newPaymentAmount = 0;
  newPaymentMethod: 'cash' | 'card' | 'upi' | 'other' = 'cash';
  newPaymentNotes = '';

  // Timeline
  timeline: Array<{
    id?: string;
    type: 'stage' | 'payment' | 'order';
    timestamp: Date;
    description: string;
    amount?: number;
    itemName?: string;
    oldStage?: string;
    newStage?: string;
  }> = [];

  // Item detail modal
  showItemDetailModal = false;
  selectedItemIndex: number | null = null;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private firestore: Firestore,
    private toast: ToastService,
    private boutiqueInvoice: BoutiqueInvoiceService
  ) {}

  ngOnInit(): void {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    this.orderId = this.route.snapshot.paramMap.get('id') || '';
    if (!slug || !this.orderId) {
      this.router.navigate(['/not-found']);
      return;
    }
    this.storeId = slug;
    this.loadOrder();
  }

  // KPI getters
  get completedItemsCount(): number {
    return (this.order?.items || []).filter((item: any) => 
      (item.stage || '').toLowerCase() === 'delivered'
    ).length;
  }

  get pendingItemsCount(): number {
    return (this.order?.items || []).filter((item: any) => 
      !['delivered', 'cancelled'].includes((item.stage || '').toLowerCase())
    ).length;
  }

  get totalPaid(): number {
    const advance = Number(this.order?.advancePaid || 0);
    const paidNow = Number(this.order?.amountPaidNow || 0);
    const additionalPayments = (this.order?.additionalPayments || [])
      .reduce((sum: number, p: any) => sum + Number(p.amount || 0), 0);
    return advance + paidNow + additionalPayments;
  }

  get remainingBalance(): number {
    return Math.max(0, Number(this.order?.total || 0) - this.totalPaid);
  }

  get paymentStatus(): 'Paid' | 'Partial' | 'Pending' {
    const total = Number(this.order?.total || 0);
    const paid = this.totalPaid;
    if (paid >= total) return 'Paid';
    if (paid > 0) return 'Partial';
    return 'Pending';
  }

  get progressPercentage(): number {
    const totalItems = this.order?.items?.length || 0;
    if (totalItems === 0) return 0;
    return Math.round((this.completedItemsCount / totalItems) * 100);
  }

  async loadOrder(): Promise<void> {
    this.loading = true;
    try {
      const ref = doc(this.firestore, `stores/${this.storeId}/boutiqueOrders/${this.orderId}`);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        this.toast.show('Order not found', 'error');
        this.router.navigate([`/stores/${this.storeId}/boutique/orders`]);
        return;
      }
      const data = snap.data() as any;
      const createdAt = data.createdAt?.toDate?.() ?? (data.createdAt instanceof Date ? data.createdAt : new Date());
      const customerName = [data.firstName, data.lastName].filter(Boolean).join(' ').trim() || '—';
      const items = (data.items || []).map((i: any) => ({ ...i, stage: i.stage || 'Pending' }));
      this.order = { id: snap.id, ...data, createdAt, customerName, items };
      
      // Load timeline
      await this.loadTimeline();
      
      // Add initial order creation to timeline if not exists
      if (this.timeline.length === 0) {
        await this.addTimelineEntry('order', {
          description: `Order created with ${items.length} item(s)`,
          amount: this.order.total
        });
        await this.loadTimeline();
      }
    } catch (e) {
      console.error('Load boutique order error', e);
      this.toast.show('Failed to load order', 'error');
      this.router.navigate([`/stores/${this.storeId}/boutique/orders`]);
    } finally {
      this.loading = false;
    }
  }

  async onItemStageChange(itemIndex: number, newStage: string): Promise<void> {
    if (!this.order?.items?.[itemIndex]) return;
    const oldStage = this.order.items[itemIndex].stage;
    this.savingStage = itemIndex;
    try {
      const items = this.order.items.map((it: any, i: number) => (i === itemIndex ? { ...it, stage: newStage } : it));
      const ref = doc(this.firestore, `stores/${this.storeId}/boutiqueOrders/${this.orderId}`);
      await updateDoc(ref, { items });
      this.order.items[itemIndex].stage = newStage;
      
      // Add to timeline
      await this.addTimelineEntry('stage', {
        description: `${this.order.items[itemIndex].productName} stage changed from ${oldStage} to ${newStage}`,
        itemName: this.order.items[itemIndex].productName,
        oldStage,
        newStage
      });
      
      this.toast.show('Stage updated', 'success');
      this.loadTimeline(); // Refresh timeline
    } catch (e) {
      console.error('Update stage error', e);
      this.toast.show('Failed to update stage', 'error');
    } finally {
      this.savingStage = null;
    }
  }

  async recordPayment(): Promise<void> {
    if (this.newPaymentAmount <= 0) {
      this.toast.show('Enter valid payment amount', 'error');
      return;
    }
    
    this.recordingPayment = true;
    try {
      const payment = {
        amount: this.newPaymentAmount,
        method: this.newPaymentMethod,
        notes: this.newPaymentNotes.trim(),
        recordedAt: Timestamp.now(),
        recordedBy: 'admin' // Could be current user
      };

      // Add to order's additionalPayments array
      const currentPayments = this.order.additionalPayments || [];
      const updatedPayments = [...currentPayments, payment];
      
      const ref = doc(this.firestore, `stores/${this.storeId}/boutiqueOrders/${this.orderId}`);
      await updateDoc(ref, { additionalPayments: updatedPayments });
      
      this.order.additionalPayments = updatedPayments;
      
      // Add to timeline
      await this.addTimelineEntry('payment', {
        description: `Payment recorded: ₹${this.newPaymentAmount} via ${this.newPaymentMethod}`,
        amount: this.newPaymentAmount
      });
      
      this.toast.show('Payment recorded successfully', 'success');
      this.closeRecordPaymentModal();
      this.loadTimeline();
    } catch (e) {
      console.error('Record payment error', e);
      this.toast.show('Failed to record payment', 'error');
    } finally {
      this.recordingPayment = false;
    }
  }

  openRecordPaymentModal(): void {
    this.newPaymentAmount = 0;
    this.newPaymentMethod = 'cash';
    this.newPaymentNotes = '';
    this.showRecordPaymentModal = true;
  }

  closeRecordPaymentModal(): void {
    this.showRecordPaymentModal = false;
  }

  // ----- Item detail modal -----
  get selectedItem(): any | null {
    if (this.selectedItemIndex === null || !this.order?.items) return null;
    return this.order.items[this.selectedItemIndex] || null;
  }

  openItemDetailModal(index: number): void {
    this.selectedItemIndex = index;
    this.showItemDetailModal = true;
  }

  closeItemDetailModal(): void {
    this.showItemDetailModal = false;
    this.selectedItemIndex = null;
  }

  async addTimelineEntry(type: 'stage' | 'payment' | 'order', data: any): Promise<void> {
    try {
      const timelineRef = collection(this.firestore, `stores/${this.storeId}/boutiqueOrders/${this.orderId}/timeline`);
      await addDoc(timelineRef, {
        type,
        timestamp: Timestamp.now(),
        ...data
      });
    } catch (e) {
      console.error('Timeline entry error', e);
    }
  }

  async loadTimeline(): Promise<void> {
    try {
      const timelineRef = collection(this.firestore, `stores/${this.storeId}/boutiqueOrders/${this.orderId}/timeline`);
      const snap = await getDocs(timelineRef);
      this.timeline = snap.docs
        .map(d => ({ id: d.id, ...d.data() }))
        .map((entry: any) => ({
          ...entry,
          timestamp: entry.timestamp?.toDate?.() || new Date(entry.timestamp || Date.now())
        }))
        .sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());
    } catch (e) {
      console.error('Load timeline error', e);
      this.timeline = [];
    }
  }

  getStageClass(stage: string): string {
    const s = (stage || '').toLowerCase();
    if (s === 'delivered') return 'stage-delivered';
    if (s === 'ready') return 'stage-ready';
    if (s === 'in progress') return 'stage-progress';
    if (s === 'cancelled') return 'stage-cancelled';
    return 'stage-pending';
  }

  backToList(): void {
    this.router.navigate([`/stores/${this.storeId}/boutique/orders`]);
  }

  async downloadInvoice(): Promise<void> {
    if (!this.order) return;
    const data: BoutiqueInvoiceData = {
      orderId: this.order.id,
      orderNumber: this.order.orderNumber || this.order.id,
      date: this.order.createdAt,
      customer: { name: this.order.customerName || '—', phone: this.order.phone, email: this.order.email, address: this.order.address, city: this.order.city, state: this.order.state, pin: this.order.pin },
      items: (this.order.items || []).map((i: any) => ({
        productName: i.productName || '—',
        quantity: i.quantity || 1,
        unitPrice: i.price || 0,
        total: i.total || 0,
        measurements: i.measurements || [],
        details: i.details || '',
        trialDate: i.trialDate || undefined,
        deliveryDate: i.deliveryDate || undefined,
        managementNotes: i.managementNotes || undefined,
      })),
      subtotal: this.order.subtotal ?? this.order.total ?? 0,
      total: this.order.total ?? 0,
      paymentMethod: this.order.paymentMethod,
      status: this.order.status,
      advancePaid: this.order.advancePaid,
      amountPaidNow: this.order.amountPaidNow,
      pendingAmount: this.order.pendingAmount,
    };
    await this.boutiqueInvoice.downloadInvoice(data, this.storeId);
  }
}
