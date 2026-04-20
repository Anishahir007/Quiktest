import { Component, OnInit } from '@angular/core';
import { Router, ActivatedRoute } from '@angular/router';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Firestore, collection, getDocs, orderBy, query } from '@angular/fire/firestore';
import { ToastService } from '../../../services/toast.service';
import { DynamicTableComponent } from '../../dynamic-table/dynamic-table.component';
import { PurchaseReturnService } from '../services/purchase-return.service';
import { migratePurchaseReturnGstin } from '../../../utils/migrate-return-gstin';

@Component({
  selector: 'app-purchase-returns',
  standalone: true,
  imports: [CommonModule, FormsModule, DynamicTableComponent],
  templateUrl: './purchase-returns.component.html',
  styleUrls: ['./purchase-returns.component.css']
})
export class PurchaseReturnsComponent implements OnInit {
  storeId = '';
  returns: any[] = [];
  loading = true;
  migrating = false;

  summary = {
    all: { count: 0, amount: 0 },
    pending: { count: 0, amount: 0 },
    approved: { count: 0, amount: 0 },
    completed: { count: 0, amount: 0 }
  };

  tableColumns = [
    { label: 'Return No', field: 'returnNumber' },
    { label: 'Date', field: 'returnDateStr' },
    { label: 'Vendor', field: 'vendorName' },
    { label: 'Original Invoice', field: 'originalInvoiceNo' },
    { label: 'Items', field: 'itemsCount' },
    { label: 'Subtotal', field: 'subtotalStr' },
    { label: 'Tax', field: 'taxStr' },
    { label: 'Net Refund', field: 'netRefundStr' },
    { label: 'Status', field: 'statusBadge' },
    { label: 'Refund Method', field: 'refundMethodLabel' }
  ];

  customActions = [
    {
      label: 'Approve',
      icon: 'bi-check-circle',
      click: (row: any) => this.approveReturn(row),
      class: 'btn-sm btn-success',
      visible: (row: any) => row.status === 'pending'
    },
    {
      label: 'Reject',
      icon: 'bi-x-circle',
      click: (row: any) => this.rejectReturn(row),
      class: 'btn-sm btn-danger',
      visible: (row: any) => row.status === 'pending'
    },
    {
      label: 'View Details',
      icon: 'bi-eye',
      click: (row: any) => this.viewReturn(row),
      class: 'btn-sm btn-outline-primary'
    },
    {
      label: 'Generate Debit Note',
      icon: 'bi-file-earmark-pdf',
      click: (row: any) => this.generateDebitNote(row),
      class: 'btn-sm btn-outline-success',
      visible: (row: any) => row.status === 'approved' && !row.debitNoteGenerated
    },
    {
      label: 'Download Debit Note',
      icon: 'bi-download',
      click: (row: any) => this.downloadDebitNote(row),
      class: 'btn-sm btn-outline-success',
      visible: (row: any) => row.debitNoteGenerated
    }
  ];

  get gstinFixTableButton() {
    return {
      label: this.migrating ? 'Migrating...' : 'Fix Returns GSTIN',
      icon: this.migrating ? 'bi bi-arrow-repeat spin' : 'bi bi-database-fill-gear',
      class: 'btn-warning',
      requireSelection: false,
      click: () => this.migrateGstinToReturns(),
      visible: () => true,
    };
  }

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private firestore: Firestore,
    private toast: ToastService,
    private purchaseReturnService: PurchaseReturnService
  ) {}

  ngOnInit(): void {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    if (!slug) {
      this.toast.show('Invalid store ID', 'error');
      return;
    }
    this.storeId = slug;
    this.loadReturns();
  }

  private async loadReturns(): Promise<void> {
    this.loading = true;
    try {
      const returnsRef = collection(this.firestore, `stores/${this.storeId}/purchase-returns`);
      const q = query(returnsRef, orderBy('returnDate', 'desc'));
      const snap = await getDocs(q);
      const rows = snap.docs.map(d => ({ id: d.id, ...d.data() as any }));
      this.returns = rows.map(r => this.mapRow(r));
      this.computeSummary();
    } catch (err) {
      console.error('Error loading returns:', err);
      this.toast.show('Failed to load purchase returns', 'error');
    } finally {
      this.loading = false;
    }
  }

  private mapRow(r: any) {
    const returnDate = r.returnDate?.toDate() || new Date();
    const itemsCount = (r.items || []).length;
    const subtotal = Number(r.subtotal || 0);
    const taxTotal = Number(r.tax?.total || 0);
    const netRefund = Number(r.netRefundAmount || 0);

    const statusBadgeMap: Record<string, string> = {
      pending: 'badge bg-warning text-dark',
      approved: 'badge bg-success',
      completed: 'badge bg-primary',
      rejected: 'badge bg-danger'
    };

    const refundMethodMap: Record<string, string> = {
      credit: 'Credit Note',
      cash: 'Cash',
      'bank-transfer': 'Bank Transfer',
      adjustment: 'Adjustment'
    };

    return {
      ...r,
      returnDateStr: returnDate.toLocaleDateString(),
      itemsCount,
      subtotalStr: `₹${subtotal.toFixed(2)}`,
      taxStr: `₹${taxTotal.toFixed(2)}`,
      netRefundStr: `₹${netRefund.toFixed(2)}`,
      statusBadge: `<span class="${statusBadgeMap[r.status] || 'badge bg-secondary'}">${r.status.toUpperCase()}</span>`,
      refundMethodLabel: refundMethodMap[r.refundMethod] || r.refundMethod || '—'
    };
  }

  private computeSummary() {
    this.summary = {
      all: { count: 0, amount: 0 },
      pending: { count: 0, amount: 0 },
      approved: { count: 0, amount: 0 },
      completed: { count: 0, amount: 0 }
    };

    for (const r of this.returns) {
      const amount = Number(r.netRefundAmount || 0);
      
      this.summary.all.count++;
      this.summary.all.amount += amount;

      if (r.status === 'pending') {
        this.summary.pending.count++;
        this.summary.pending.amount += amount;
      } else if (r.status === 'approved') {
        this.summary.approved.count++;
        this.summary.approved.amount += amount;
      } else if (r.status === 'completed') {
        this.summary.completed.count++;
        this.summary.completed.amount += amount;
      }
    }
  }

  async approveReturn(row: any) {
    if (!confirm(`Are you sure you want to approve return ${row.returnNumber}?`)) {
      return;
    }

    try {
      this.toast.show('Approving return...', 'info');
      await this.purchaseReturnService.approvePurchaseReturn(
        this.storeId, 
        row.id, 
        'current-user' // TODO: Get actual user ID
      );
      this.toast.show(`✅ Return ${row.returnNumber} approved successfully!`, 'success');
      this.loadReturns(); // Refresh list
    } catch (error: any) {
      console.error('Error approving return:', error);
      this.toast.show('Failed to approve return: ' + (error.message || 'Unknown error'), 'error');
    }
  }

  async rejectReturn(row: any) {
    const reason = prompt(`Enter rejection reason for return ${row.returnNumber}:`);
    if (!reason || reason.trim() === '') {
      this.toast.show('Rejection reason is required', 'info');
      return;
    }

    try {
      this.toast.show('Rejecting return...', 'info');
      await this.purchaseReturnService.updatePurchaseReturn(
        this.storeId,
        row.id,
        { 
          status: 'rejected',
          internalNotes: `Rejected: ${reason}`,
          updatedBy: 'current-user' // TODO: Get actual user ID
        }
      );
      this.toast.show(`❌ Return ${row.returnNumber} rejected`, 'success');
      this.loadReturns(); // Refresh list
    } catch (error: any) {
      console.error('Error rejecting return:', error);
      this.toast.show('Failed to reject return: ' + (error.message || 'Unknown error'), 'error');
    }
  }

  viewReturn(row: any) {
    this.router.navigate([`/stores/${this.storeId}/purchase/returns/${row.id}`]);
  }

  async generateDebitNote(row: any) {
    try {
      this.toast.show('Generating debit note...', 'info');
      const debitNoteNumber = await this.purchaseReturnService.generateDebitNote(this.storeId, row.id);
      this.toast.show(`✅ Debit Note ${debitNoteNumber} generated successfully!`, 'success');
      this.loadReturns(); // Refresh list
    } catch (error: any) {
      console.error('Error generating debit note:', error);
      this.toast.show('Failed to generate debit note: ' + (error.message || 'Unknown error'), 'error');
    }
  }

  downloadDebitNote(row: any) {
    // TODO: Implement debit note PDF download
    this.toast.show('Debit note download feature coming soon', 'info');
  }

  // ================= Migration: Add Vendor GSTIN to Old Returns =================
  async migrateGstinToReturns() {
    if (this.migrating) {
      this.toast.show('Migration already in progress', 'info');
      return;
    }

    try {
      this.migrating = true;
      this.toast.show('Running migration dry-run...', 'info');

      // Step 1: Dry run to see what will be updated
      const dryRunResults = await migratePurchaseReturnGstin(this.firestore, this.storeId, true);
      
      console.log('Dry run results:', dryRunResults);
      
      const message = `Migration Preview:
      
✅ Returns to update: ${dryRunResults.updated}
⏭️ Returns to skip: ${dryRunResults.skipped}
❌ Errors: ${dryRunResults.errors}

Skipped returns are either:
- Already have GSTIN
- Vendor has no GSTIN
- Invalid vendor ID

Do you want to proceed with updating ${dryRunResults.updated} purchase returns?`;

      if (!confirm(message)) {
        this.migrating = false;
        this.toast.show('Migration cancelled', 'info');
        return;
      }

      // Step 2: Run actual migration
      this.toast.show(`Updating ${dryRunResults.updated} returns...`, 'info');
      const results = await migratePurchaseReturnGstin(this.firestore, this.storeId, false);
      
      console.log('Migration results:', results);
      
      const successMessage = `Migration Complete!
      
✅ Updated: ${results.updated}
⏭️ Skipped: ${results.skipped}
❌ Errors: ${results.errors}

Your purchase returns now have vendor GSTIN and will appear in GSTR-2A reports.`;

      alert(successMessage);
      this.toast.show(`Successfully updated ${results.updated} returns!`, 'success');
      
      // Reload returns to show updated data
      this.loadReturns();

    } catch (error: any) {
      console.error('Migration error:', error);
      this.toast.show('Migration failed: ' + (error.message || 'Unknown error'), 'error');
    } finally {
      this.migrating = false;
    }
  }

  goToAddReturn() {
    this.router.navigate([`/stores/${this.storeId}/purchase`]);
  }
}
