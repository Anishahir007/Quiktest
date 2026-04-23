import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { PincodeLookupResult, PincodeLookupService } from './pincode-lookup.service';

@Component({
  selector: 'app-pincode-lookup',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './pincode-lookup.component.html',
  styleUrls: ['./pincode-lookup.component.css']
})
export class PincodeLookupComponent {
  @Input() label = 'PIN Code';
  @Input() placeholder = 'Enter 6-digit PIN code';
  @Input() buttonLabel = 'Fetch';
  @Input() autoLookupOnComplete = true;

  @Output() pincodeChange = new EventEmitter<string>();
  @Output() lookupSuccess = new EventEmitter<PincodeLookupResult>();
  @Output() lookupError = new EventEmitter<string>();

  pincode = '';
  loading = false;
  errorMessage = '';
  result: PincodeLookupResult | null = null;

  constructor(private pincodeService: PincodeLookupService) {}

  onPincodeInput(value: string): void {
    const cleaned = String(value || '').replace(/\D+/g, '').slice(0, 6);
    this.pincode = cleaned;
    this.pincodeChange.emit(cleaned);
    this.errorMessage = '';
    if (this.autoLookupOnComplete && cleaned.length === 6) {
      void this.lookup();
    }
  }

  async lookup(): Promise<void> {
    if (this.loading) return;
    const pin = String(this.pincode || '').replace(/\D+/g, '');
    if (pin.length !== 6) {
      this.errorMessage = 'PIN code must be 6 digits.';
      this.result = null;
      this.lookupError.emit(this.errorMessage);
      return;
    }
    this.loading = true;
    this.errorMessage = '';
    try {
      const result = await this.pincodeService.lookupByPincode(pin);
      this.result = result;
      this.lookupSuccess.emit(result);
    } catch (e: any) {
      this.result = null;
      this.errorMessage = String(e?.message || 'Failed to fetch PIN details.');
      this.lookupError.emit(this.errorMessage);
    } finally {
      this.loading = false;
    }
  }
}
