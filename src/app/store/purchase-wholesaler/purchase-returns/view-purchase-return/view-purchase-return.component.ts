import { Component, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { CommonModule, CurrencyPipe, DatePipe } from '@angular/common';
import { Firestore, doc, getDoc, Timestamp } from '@angular/fire/firestore';
import { ToastService } from '../../../../services/toast.service';
import { PurchaseReturnService, PurchaseReturnEntry } from '../../services/purchase-return.service';
import { RouterModule } from '@angular/router';

@Component({
  selector: 'app-view-purchase-return',
  standalone: true,
  imports: [CommonModule, CurrencyPipe, DatePipe, RouterModule],
  templateUrl: './view-purchase-return.component.html',
  styleUrls: ['./view-purchase-return.component.css']
})
export class ViewPurchaseReturnComponent implements OnInit {
  storeId = '';
  returnId = '';
  returnData: PurchaseReturnEntry | null = null;
  loading = true;
  originalPurchase: any = null;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private firestore: Firestore,
    private toast: ToastService,
    private purchaseReturnService: PurchaseReturnService
  ) {}

  async ngOnInit(): Promise<void> {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    if (!slug) {
      this.toast.show('Invalid store ID', 'error');
      this.loading = false;
      return;
    }
    this.storeId = slug;
    this.returnId = this.route.snapshot.paramMap.get('id') || '';

    if (!this.storeId || !this.returnId) {
      this.toast.show('Invalid return ID', 'error');
      this.loading = false;
      return;
    }

    await this.loadReturnData();
  }

  async loadReturnData(): Promise<void> {
    this.loading = true;
    try {
      // Load return data
      this.returnData = await this.purchaseReturnService.getPurchaseReturn(this.storeId, this.returnId);
      
      if (!this.returnData) {
        this.toast.show('Purchase return not found', 'error');
        this.router.navigate(['../'], { relativeTo: this.route.parent });
        return;
      }

      // Load original purchase if purchaseId exists
      if (this.returnData.purchaseId) {
        const purchaseRef = doc(this.firestore, `stores/${this.storeId}/purchases/${this.returnData.purchaseId}`);
        const purchaseSnap = await getDoc(purchaseRef);
        if (purchaseSnap.exists()) {
          this.originalPurchase = { id: purchaseSnap.id, ...purchaseSnap.data() };
        }
      }
    } catch (error: any) {
      console.error('Error loading purchase return:', error);
      this.toast.show('Failed to load purchase return: ' + (error.message || 'Unknown error'), 'error');
    } finally {
      this.loading = false;
    }
  }

  getStatusBadgeClass(status: string): string {
    const statusMap: Record<string, string> = {
      pending: 'badge bg-warning text-dark',
      approved: 'badge bg-success',
      completed: 'badge bg-primary',
      rejected: 'badge bg-danger'
    };
    return statusMap[status] || 'badge bg-secondary';
  }

  getRefundMethodLabel(method: string): string {
    const methodMap: Record<string, string> = {
      credit: 'Credit Note',
      cash: 'Cash',
      'bank-transfer': 'Bank Transfer',
      adjustment: 'Adjustment'
    };
    return methodMap[method] || method || '—';
  }

  formatDate(date: Timestamp | Date | any): string {
    if (!date) return '—';
    try {
      const dateObj = date?.toDate ? date.toDate() : new Date(date);
      return dateObj.toLocaleDateString('en-IN', { 
        year: 'numeric', 
        month: 'short', 
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch (e) {
      return '—';
    }
  }

  goBack(): void {
    this.router.navigate(['../'], { relativeTo: this.route.parent });
  }

  async approveReturn(): Promise<void> {
    if (!this.returnData || this.returnData.status !== 'pending') {
      this.toast.show('Only pending returns can be approved', 'error');
      return;
    }

    if (!confirm(`Are you sure you want to approve return ${this.returnData.returnNumber}?`)) {
      return;
    }

    try {
      this.toast.show('Approving return...', 'info');
      await this.purchaseReturnService.approvePurchaseReturn(
        this.storeId,
        this.returnId,
        'current-user' // TODO: Get actual user ID
      );
      this.toast.show(`✅ Return ${this.returnData.returnNumber} approved successfully!`, 'success');
      await this.loadReturnData(); // Reload to show updated status
    } catch (error: any) {
      console.error('Error approving return:', error);
      this.toast.show('Failed to approve return: ' + (error.message || 'Unknown error'), 'error');
    }
  }

  async rejectReturn(): Promise<void> {
    if (!this.returnData || this.returnData.status !== 'pending') {
      this.toast.show('Only pending returns can be rejected', 'error');
      return;
    }

    const reason = prompt(`Enter rejection reason for return ${this.returnData.returnNumber}:`);
    if (!reason || reason.trim() === '') {
      this.toast.show('Rejection reason is required', 'info');
      return;
    }

    try {
      this.toast.show('Rejecting return...', 'info');
      await this.purchaseReturnService.updatePurchaseReturn(
        this.storeId,
        this.returnId,
        {
          status: 'rejected',
          internalNotes: `Rejected: ${reason}`,
          updatedBy: 'current-user' // TODO: Get actual user ID
        }
      );
      this.toast.show(`❌ Return ${this.returnData.returnNumber} rejected`, 'success');
      await this.loadReturnData(); // Reload to show updated status
    } catch (error: any) {
      console.error('Error rejecting return:', error);
      this.toast.show('Failed to reject return: ' + (error.message || 'Unknown error'), 'error');
    }
  }

  async generateDebitNote(): Promise<void> {
    if (!this.returnData || this.returnData.status !== 'approved') {
      this.toast.show('Only approved returns can generate debit notes', 'error');
      return;
    }

    try {
      this.toast.show('Generating debit note...', 'info');
      const debitNoteNumber = await this.purchaseReturnService.generateDebitNote(this.storeId, this.returnId);
      this.toast.show(`✅ Debit Note ${debitNoteNumber} generated successfully!`, 'success');
      await this.loadReturnData(); // Reload to show updated data
    } catch (error: any) {
      console.error('Error generating debit note:', error);
      this.toast.show('Failed to generate debit note: ' + (error.message || 'Unknown error'), 'error');
    }
  }

  viewOriginalPurchase(): void {
    if (this.returnData?.purchaseId) {
      this.router.navigate([`/stores/${this.storeId}/purchase/add/${this.returnData.purchaseId}`]);
    }
  }
}
