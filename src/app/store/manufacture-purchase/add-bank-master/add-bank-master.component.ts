import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Firestore, doc, getDoc, setDoc, updateDoc } from '@angular/fire/firestore';
import { v4 as uuidv4 } from 'uuid';
import { ToastService } from '../../../services/toast.service';

type BankAccountMaster = {
  accountName: string;
  bankName: string;
  branchName: string;
  accountNumber: string;
  ifscCode: string;
  upiId: string;
  openingBalance: number;
  accountType: 'current' | 'savings' | 'cash-credit' | 'od' | 'other';
  status: 'active' | 'inactive';
  notes: string;
  createdAt?: any;
  updatedAt?: any;
};

@Component({
  selector: 'app-add-manufacture-bank-master',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './add-bank-master.component.html',
  styleUrls: ['./add-bank-master.component.css']
})
export class AddManufactureBankMasterComponent implements OnInit {
  storeId = '';
  bankId: string | null = null;
  loading = false;

  form: BankAccountMaster = {
    accountName: '',
    bankName: '',
    branchName: '',
    accountNumber: '',
    ifscCode: '',
    upiId: '',
    openingBalance: 0,
    accountType: 'current',
    status: 'active',
    notes: ''
  };

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private firestore: Firestore,
    private toast: ToastService
  ) {}

  ngOnInit(): void {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    if (!slug) {
      this.toast.show('Invalid store ID', 'error');
      return;
    }
    this.storeId = slug;
    this.bankId = this.route.snapshot.paramMap.get('id');
    if (this.bankId) this.loadBankAccount(this.bankId);
  }

  private async loadBankAccount(id: string): Promise<void> {
    this.loading = true;
    try {
      const ref = doc(this.firestore, `stores/${this.storeId}/bankMasters/${id}`);
      const snap = await getDoc(ref);
      if (!snap.exists()) return;
      const d: any = snap.data();
      this.form = {
        ...this.form,
        ...d,
        openingBalance: Number(d?.openingBalance || 0),
        accountType: (d?.accountType || 'current') as BankAccountMaster['accountType'],
        status: (d?.status || 'active') as BankAccountMaster['status']
      };
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to load bank account', 'error');
    } finally {
      this.loading = false;
    }
  }

  async save(): Promise<void> {
    const accountName = this.form.accountName.trim();
    const bankName = this.form.bankName.trim();
    const accountNumber = this.form.accountNumber.trim();
    const ifsc = this.form.ifscCode.trim().toUpperCase();
    const upi = this.form.upiId.trim();

    if (!accountName) {
      this.toast.show('Account name is required', 'error');
      return;
    }
    if (!bankName) {
      this.toast.show('Bank name is required', 'error');
      return;
    }
    if (!accountNumber || !/^[0-9]{6,30}$/.test(accountNumber)) {
      this.toast.show('Account number must be 6-30 digits', 'error');
      return;
    }
    if (!ifsc || !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) {
      this.toast.show('Invalid IFSC code', 'error');
      return;
    }
    if (upi && !/^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z]{2,64}$/.test(upi)) {
      this.toast.show('Invalid UPI ID format', 'error');
      return;
    }

    this.loading = true;
    try {
      const id = this.bankId || uuidv4();
      const ref = doc(this.firestore, `stores/${this.storeId}/bankMasters/${id}`);
      const payload: BankAccountMaster = {
        ...this.form,
        accountName,
        bankName,
        branchName: this.form.branchName.trim(),
        accountNumber,
        ifscCode: ifsc,
        upiId: upi,
        openingBalance: Number(this.form.openingBalance || 0),
        notes: this.form.notes.trim(),
        updatedAt: new Date(),
        ...(this.bankId ? {} : { createdAt: new Date() })
      };
      if (this.bankId) {
        await updateDoc(ref, payload as any);
      } else {
        await setDoc(ref, payload as any);
      }
      this.toast.show(this.bankId ? 'Bank account updated' : 'Bank account added', 'success');
      this.router.navigate([`/stores/${this.storeId}/manufacture-purchase/bank-master`]);
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to save bank account', 'error');
    } finally {
      this.loading = false;
    }
  }
}
