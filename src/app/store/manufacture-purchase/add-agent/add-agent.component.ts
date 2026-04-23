import { Component, OnInit, AfterViewInit, NgZone, ViewEncapsulation, CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Firestore, doc, setDoc, updateDoc, getDoc, writeBatch } from '@angular/fire/firestore';
import {
  getStorage, ref, uploadBytesResumable, getDownloadURL, listAll, getMetadata
} from '@angular/fire/storage';
import { v4 as uuidv4 } from 'uuid';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ToastService } from '../../../services/toast.service';
import { Loader } from '@googlemaps/js-api-loader';
import { AuthService } from '../../../services/auth.service';
import { normalizeStoreUserRole } from '../../payment-approvals/payment-approvals-role.guard';
import { PincodeLookupService } from '../../shared/pincode-lookup/pincode-lookup.service';

export type AgentReferenceEntry = {
  date: string;
  firmName: string;
  cityOrAddress: string;
  personName: string;
  contactNo: string;
  refTakenBy: string;
};

type Agent = {
  name: string;
  /** Owner name (if different from agent profile name). */
  ownerName?: string;
  email: string;
  phone: string;
  /** Optional DOB in YYYY-MM-DD. */
  dateOfBirth?: string;
  /** Optional anniversary date in YYYY-MM-DD. */
  anniversaryDate?: string;
  address: string;
  city: string;
  state: string;
  pin: string;
  /** Purchaser contact (separate from agent / owner). */
  purchaserName?: string;
  purchaserPhone?: string;
  /** Accounts contact. */
  accountsName?: string;
  accountsPhone?: string;
  /** Trade / firm references — multiple rows. */
  referenceEntries?: AgentReferenceEntry[];
  pan?: string;
  /** GSTIN (15-character GST number), optional */
  gstin?: string;
  aadhaar?: string;
  bankAccountNumber?: string;
  bankIFSC?: string;
  bankName?: string;
  accountHolderName?: string;
  
  // Commission Configuration
  commissionType: 'percentage' | 'fixed' | 'tiered' | 'category';
  commissionRate?: number;        // For percentage (e.g., 10 for 10%)
  fixedAmount?: number;           // For fixed amount
  tieredRanges?: {                // For tiered
    min: number;
    max: number;
    rate: number;
  }[];
  categoryRates?: {               // For category-based
    categoryId: string;
    categoryName: string;
    rate: number;
  }[];
  
  // Rules
  minTransactionValue?: number;
  maxCommissionCap?: number;      // Per month/year
  /** Optional customer credit limit assigned to this agent. */
  creditLimit?: number;
  applicableCategories?: string[]; // Category IDs, empty = all
  
  // Status & Metadata
  status: 'active' | 'inactive';
  joiningDate: Date;
  notes: string;
  photos: string[];
  
  // Performance Tracking
  totalSales: number;
  totalCommissionEarned: number;
  totalCommissionPaid: number;
  
  createdAt?: any;
  updatedAt?: any;
};

@Component({
  selector: 'app-add-agent',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './add-agent.component.html',
  styleUrls: ['./add-agent.component.css'],
  encapsulation: ViewEncapsulation.None,
  schemas: [CUSTOM_ELEMENTS_SCHEMA]
})
export class AddManufactureAgentComponent implements OnInit, AfterViewInit {
  storeId = '';
  agentId: string | null = null;
  loading = false;
  currentUserId: string | null = null;
  currentUserRoleResolved = '';

  agent: Agent = {
    name: '',
    ownerName: '',
    email: '',
    phone: '',
    dateOfBirth: '',
    anniversaryDate: '',
    address: '',
    city: '',
    state: '',
    pin: '',
    purchaserName: '',
    purchaserPhone: '',
    accountsName: '',
    accountsPhone: '',
    referenceEntries: [],
    pan: '',
    gstin: '',
    aadhaar: '',
    bankAccountNumber: '',
    bankIFSC: '',
    bankName: '',
    accountHolderName: '',
    commissionType: 'percentage',
    commissionRate: 10,
    fixedAmount: 0,
    tieredRanges: [],
    categoryRates: [],
    minTransactionValue: 0,
    maxCommissionCap: 0,
    creditLimit: 0,
    applicableCategories: [],
    status: 'active',
    joiningDate: new Date(),
    notes: '',
    photos: [],
    totalSales: 0,
    totalCommissionEarned: 0,
    totalCommissionPaid: 0
  };

  // UI state
  isDragOver = false;
  previewUrls: string[] = [];
  
  // Commission UI
  showTieredConfig = false;
  showCategoryConfig = false;
  newTier = { min: 0, max: 0, rate: 0 };
  
  // Existing media modal
  showExistingPicker = false;
  existingMediaLoading = false;
  existingMedia: { url: string; name: string; timeCreated?: string }[] = [];
  selectedExistingUrls: string[] = [];
  searchExisting = '';
  sortAsc = true;

  readonly bulkCommissionTypeOptions: Array<'percentage' | 'fixed' | 'tiered' | 'category'> =
    ['percentage', 'fixed', 'tiered', 'category'];

  // Bulk upload state
  csvPreview: Record<string, string>[] = [];
  csvHeaders: string[] = [];
  showCsvModal = false;
  importing = false;
  progress = 0;
  pinLookupError = '';
  private lastResolvedPin = '';

  // centralized storage handle
  private storage = getStorage();

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private firestore: Firestore,
    private toast: ToastService,
    private ngZone: NgZone,
    private authService: AuthService,
    private pincodeLookup: PincodeLookupService
  ) {}

  async ngOnInit(): Promise<void> {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    if (!slug) { alert('Invalid store ID'); return; }
    this.storeId = slug;
    await this.loadCurrentUserRoleContext();

    this.agentId = this.route.snapshot.paramMap.get('id');
    if (this.agentId) this.loadAgent(this.agentId);
  }

  private async loadCurrentUserRoleContext(): Promise<void> {
    this.currentUserRoleResolved = '';
    try {
      const uid = await this.authService.getCurrentUserId();
      this.currentUserId = uid || null;
      let resolved = await this.authService.getCurrentUserRole();
      if (uid && this.storeId) {
        const storeUserRef = doc(this.firestore, `stores/${this.storeId}/users/${uid}`);
        const storeUserSnap = await getDoc(storeUserRef);
        if (storeUserSnap.exists()) {
          const d: any = storeUserSnap.data();
          resolved = String(d?.roleProfileName || d?.role || resolved || '');
        }
      }
      this.currentUserRoleResolved = normalizeStoreUserRole(resolved);
    } catch {
      this.currentUserRoleResolved = '';
    }
  }

  /** Admin roles can create agents directly without approval request. */
  get canCreateAgentDirectly(): boolean {
    const r = this.currentUserRoleResolved;
    return r === 'admin' || r === 'store admin' || r === 'store owner';
  }

  /** Any logged-in store user can submit agent creation request for admin approval. */
  get canCreateAgentRequest(): boolean {
    return !!this.currentUserId;
  }

  /** Bulk upload should be visible only to Admin / Account roles */
  get canUseBulkUpload(): boolean {
    return !this.agentId && (this.canCreateAgentDirectly || this.canCreateAgentRequest);
  }

  // ---------- Google Places ----------
  ngAfterViewInit(): void {
    const loader = new Loader({
      apiKey: 'AIzaSyAQuZFJy-7WEHUGAv31PTUPf99rDdxDn20',
      libraries: ['places']
    });

    loader.load().then(() => {
      const input = document.getElementById('agentAutocomplete') as HTMLInputElement | null;
      if (!input) return;

      const autocomplete = new google.maps.places.Autocomplete(input, {
        componentRestrictions: { country: 'in' }
      });

      autocomplete.addListener('place_changed', () => {
        this.ngZone.run(() => {
          const place = autocomplete.getPlace();
          if (!place.address_components) return;
          const parsed = this.parseAddressComponents(place.address_components);

          const partialAddress = [
            parsed.premise,
            parsed.subpremise,
            parsed.sublocality,
            parsed.route,
            parsed.streetNumber
          ].filter(Boolean).join(', ').trim();

          this.agent.address = partialAddress;
          this.agent.city = parsed.city;
          this.agent.state = parsed.state;
          this.agent.pin = parsed.postalCode;
        });
      });
    });
  }

  private parseAddressComponents(components: google.maps.GeocoderAddressComponent[]) {
    const address: any = {
      streetNumber: '',
      route: '',
      sublocality: '',
      premise: '',
      subpremise: '',
      city: '',
      state: '',
      postalCode: ''
    };

    for (const c of components) {
      const t = c.types;
      if (t.includes('street_number')) address.streetNumber = c.long_name;
      if (t.includes('route')) address.route = c.long_name;
      if (t.includes('sublocality') || t.includes('sublocality_level_1')) address.sublocality = c.long_name;
      if (t.includes('premise')) address.premise = c.long_name;
      if (t.includes('subpremise')) address.subpremise = c.long_name;
      if (t.includes('locality')) address.city = c.long_name;
      if (t.includes('administrative_area_level_1')) address.state = c.long_name;
      if (t.includes('postal_code')) address.postalCode = c.long_name;
    }
    return address;
  }

  // ---------- Date Helpers ----------
  getDateString(date: any): string {
    if (!date) return '';
    if (date instanceof Date) {
      return date.toISOString().split('T')[0];
    }
    if (typeof date === 'string') {
      return new Date(date).toISOString().split('T')[0];
    }
    return '';
  }

  onJoiningDateChange(event: Event) {
    const target = event.target as HTMLInputElement;
    if (target.value) {
      this.agent.joiningDate = new Date(target.value);
    }
  }

  async onPinInputChange(pinValue: string): Promise<void> {
    const pin = String(pinValue || '').replace(/\D+/g, '').slice(0, 6);
    this.agent.pin = pin;
    this.pinLookupError = '';
    if (pin.length !== 6) {
      this.lastResolvedPin = '';
      return;
    }
    if (this.lastResolvedPin === pin) return;
    try {
      const result = await this.pincodeLookup.lookupByPincode(pin);
      this.agent.state = result.state || this.agent.state || '';
      // District maps to city to keep existing agent schema unchanged.
      this.agent.city = result.district || this.agent.city || '';
      this.lastResolvedPin = pin;
    } catch {
      this.lastResolvedPin = '';
      this.pinLookupError = 'Wrong pincode';
    }
  }

  // ---------- Commission Configuration ----------
  onCommissionTypeChange() {
    // Reset related fields when type changes
    if (this.agent.commissionType !== 'percentage') {
      this.agent.commissionRate = 0;
    }
    if (this.agent.commissionType !== 'fixed') {
      this.agent.fixedAmount = 0;
    }
    if (this.agent.commissionType !== 'tiered') {
      this.agent.tieredRanges = [];
      this.showTieredConfig = false;
    }
    if (this.agent.commissionType !== 'category') {
      this.agent.categoryRates = [];
      this.showCategoryConfig = false;
    }
  }

  addTier(minVal?: string | number, maxVal?: string | number, rateVal?: string | number) {
    // Use provided values or fallback to model values
    const minValue = minVal !== undefined ? minVal : this.newTier.min;
    const maxValue = maxVal !== undefined ? maxVal : this.newTier.max;
    const rateValue = rateVal !== undefined ? rateVal : this.newTier.rate;

    // Convert to numbers with proper handling
    const min = minValue != null && minValue !== '' ? Number(minValue) : NaN;
    const max = maxValue != null && maxValue !== '' ? Number(maxValue) : NaN;
    const rate = rateValue != null && rateValue !== '' ? Number(rateValue) : NaN;

    // Check if values are provided and valid
    if (minValue == null || minValue === '' || isNaN(min)) {
      this.toast.show('Please enter minimum value', 'error');
      return;
    }
    if (maxValue == null || maxValue === '' || isNaN(max)) {
      this.toast.show('Please enter maximum value', 'error');
      return;
    }
    if (rateValue == null || rateValue === '' || isNaN(rate)) {
      this.toast.show('Please enter commission rate', 'error');
      return;
    }

    // Validation checks
    if (min < 0) {
      this.toast.show('Minimum value cannot be negative', 'error');
      return;
    }
    if (max <= min) {
      this.toast.show(`Maximum value (₹${max.toLocaleString('en-IN')}) must be greater than minimum value (₹${min.toLocaleString('en-IN')})`, 'error');
      return;
    }
    if (rate <= 0 || rate > 100) {
      this.toast.show('Commission rate must be between 0.01 and 100', 'error');
      return;
    }

    // Check for exact duplicate tiers (same min, max, and rate)
    if (this.agent.tieredRanges && this.agent.tieredRanges.length > 0) {
      const isDuplicate = this.agent.tieredRanges.some(tier => {
        return tier.min === min && tier.max === max && tier.rate === rate;
      });
      if (isDuplicate) {
        this.toast.show('This tier already exists with the same values', 'error');
        return;
      }
      
      // Allow overlapping ranges - user can define multiple tiers
      // Commission calculation will use the first matching tier or can be configured
      // Just show an info message if there's overlap
      const hasOverlap = this.agent.tieredRanges.some(tier => {
        return (min >= tier.min && min <= tier.max) || 
               (max >= tier.min && max <= tier.max) ||
               (min <= tier.min && max >= tier.max);
      });
      if (hasOverlap) {
        // Show info but allow it - overlapping tiers are allowed
        this.toast.show('Note: This tier overlaps with existing tier(s). Commission will be calculated based on priority order.', 'info');
      }
    }

    // All validations passed, add the tier
    if (!this.agent.tieredRanges) this.agent.tieredRanges = [];
    this.agent.tieredRanges.push({ 
      min: min, 
      max: max, 
      rate: rate 
    });
    this.agent.tieredRanges.sort((a, b) => a.min - b.min);
    this.newTier = { min: 0, max: 0, rate: 0 };
    this.toast.show('Tier added successfully', 'success');
  }

  removeTier(index: number) {
    if (this.agent.tieredRanges) {
      this.agent.tieredRanges.splice(index, 1);
    }
  }

  addReferenceRow(): void {
    if (!this.agent.referenceEntries) this.agent.referenceEntries = [];
    this.agent.referenceEntries.push({
      date: '',
      firmName: '',
      cityOrAddress: '',
      personName: '',
      contactNo: '',
      refTakenBy: ''
    });
  }

  removeReferenceRow(index: number): void {
    if (!this.agent.referenceEntries) return;
    this.agent.referenceEntries.splice(index, 1);
  }

  // ---------- Load / Save ----------
  async loadAgent(id: string) {
    this.loading = true;
    try {
      const docRef = doc(this.firestore, `stores/${this.storeId}/agents/${id}`);
      const snap = await getDoc(docRef);
      if (snap.exists()) {
        const data = snap.data() as any;
        // Handle date conversion
        if (data.joiningDate?.toDate) {
          data.joiningDate = data.joiningDate.toDate();
        } else if (typeof data.joiningDate === 'string') {
          data.joiningDate = new Date(data.joiningDate);
        }
        this.agent = { ...this.agent, ...data };
        if (!Array.isArray(this.agent.referenceEntries)) {
          this.agent.referenceEntries = [];
        }
        this.previewUrls = [...(this.agent.photos || [])];
        if (this.agent.commissionType === 'tiered' && this.agent.tieredRanges?.length) {
          this.showTieredConfig = true;
        }
        if (this.agent.commissionType === 'category' && this.agent.categoryRates?.length) {
          this.showCategoryConfig = true;
        }
      }
    } finally {
      this.loading = false;
    }
  }

  async saveAgent() {
    if (!this.agent.name.trim()) { 
      this.toast.show('Agent name is required', 'error'); 
      return; 
    }
    if (this.agent.email && !/^\S+@\S+\.\S+$/.test(this.agent.email)) { 
      this.toast.show('Invalid email format', 'error'); 
      return; 
    }
    if (this.agent.phone && !/^[0-9+\-\s]{7,15}$/.test(this.agent.phone)) { 
      this.toast.show('Invalid phone number', 'error'); 
      return; 
    }
    if (Number(this.agent.creditLimit || 0) < 0) {
      this.toast.show('Credit limit cannot be negative', 'error');
      return;
    }
    const gst = String(this.agent.gstin || '').trim().toUpperCase();
    if (gst) {
      if (gst.length !== 15 || !/^[0-9]{2}[A-Z0-9]{13}$/.test(gst)) {
        this.toast.show('GSTIN must be 15 characters (e.g. 27AAAAA0000A1Z5)', 'error');
        return;
      }
      this.agent.gstin = gst;
    }

    // Validate commission configuration
    if (this.agent.commissionType === 'percentage' && (!this.agent.commissionRate || this.agent.commissionRate <= 0)) {
      this.toast.show('Please enter a valid commission percentage', 'error');
      return;
    }
    if (this.agent.commissionType === 'fixed' && (!this.agent.fixedAmount || this.agent.fixedAmount <= 0)) {
      this.toast.show('Please enter a valid fixed commission amount', 'error');
      return;
    }
    if (this.agent.commissionType === 'tiered') {
      // Check if user has entered values in newTier but hasn't added them yet
      const hasUnaddedTier = this.newTier.min > 0 || this.newTier.max > 0 || this.newTier.rate > 0;
      if (hasUnaddedTier) {
        // Try to auto-add the tier if values are valid
        const min = Number(this.newTier.min);
        const max = Number(this.newTier.max);
        const rate = Number(this.newTier.rate);
        
        if (!isNaN(min) && !isNaN(max) && !isNaN(rate) && max > min && rate > 0 && rate <= 100) {
          // Auto-add the tier
          if (!this.agent.tieredRanges) this.agent.tieredRanges = [];
          this.agent.tieredRanges.push({ min, max, rate });
          this.agent.tieredRanges.sort((a, b) => a.min - b.min);
          this.toast.show('Tier added automatically', 'success');
        } else {
          this.toast.show('Please add the tier using "Add" button or clear the tier fields', 'error');
          return;
        }
      }
      
      // Final validation - must have at least one tier
      if (!this.agent.tieredRanges || this.agent.tieredRanges.length === 0) {
        this.toast.show('Please add at least one tier for tiered commission', 'error');
        return;
      }
    }

    this.loading = true;
    try {
      const id = this.agentId || uuidv4();
      const docRef = doc(this.firestore, `stores/${this.storeId}/agents/${id}`);

      const payload: Agent = {
        ...this.agent,
        referenceEntries: (this.agent.referenceEntries || []).filter(
          (r) =>
            String(r?.firmName || '').trim() ||
            String(r?.personName || '').trim() ||
            String(r?.contactNo || '').trim() ||
            String(r?.cityOrAddress || '').trim()
        ),
        photos: this.previewUrls.slice(0, 1),
        updatedAt: new Date(),
        ...(this.agentId ? {} : { 
          createdAt: new Date(),
          totalSales: 0,
          totalCommissionEarned: 0,
          totalCommissionPaid: 0
        })
      };

      if (this.agentId) {
        await updateDoc(docRef, payload as any);
        this.toast.show('Agent updated', 'success');
      } else {
        if (this.canCreateAgentDirectly) {
          await setDoc(docRef, payload as any, { merge: true });
          this.toast.show('Agent created', 'success');
        } else if (this.canCreateAgentRequest) {
          const requestRef = doc(this.firestore, `stores/${this.storeId}/agentApprovalRequests/${id}`);
          await setDoc(requestRef, {
            agentId: id,
            agent: payload,
            requestStatus: 'pending',
            requestedAt: new Date(),
            requestedByUserId: this.currentUserId || null,
            requestedByRole: this.currentUserRoleResolved || null
          } as any);
          this.toast.show('Agent request submitted. Waiting for admin approval.', 'success');
        } else {
          this.toast.show('You do not have permission to create agent', 'error');
          return;
        }
      }
      this.router.navigate([`/stores/${this.storeId}/manufacture-purchase/agent`]);
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to save agent', 'error');
    } finally {
      this.loading = false;
    }
  }

  // ---------- BULK UPLOAD ----------
  triggerBulkUpload(fileInput: HTMLInputElement): void {
    if (!this.canUseBulkUpload) return;
    fileInput.click();
  }

  async handleBulkFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      const rows = this.parseCSV(text);
      if (!rows.length) {
        this.toast.show('Empty CSV file', 'error');
        return;
      }
      this.csvPreview = rows;
      this.csvHeaders = Object.keys(rows[0] || {});
      this.showCsvModal = true;
    } catch (e) {
      console.error('CSV parse failed', e);
      this.toast.show('CSV parse failed', 'error');
    } finally {
      input.value = '';
    }
  }

  cancelBulkUpload(): void {
    this.showCsvModal = false;
    this.csvPreview = [];
    this.csvHeaders = [];
    this.progress = 0;
    this.importing = false;
  }

  addRowToPreview(): void {
    if (!this.csvHeaders.length) {
      this.csvHeaders = [
        'name', 'ownerName', 'email', 'phone', 'purchaserName', 'purchaserPhone', 'accountsName', 'accountsPhone',
        'dateOfBirth', 'anniversaryDate', 'address', 'city', 'state', 'pin', 'gstin',
        'commissionType', 'commissionRate', 'status', 'notes'
      ];
    }
    const row: Record<string, string> = {};
    this.csvHeaders.forEach((h) => row[h] = '');
    this.csvPreview.push(row);
  }

  deleteRowFromPreview(index: number): void {
    if (index >= 0 && index < this.csvPreview.length) this.csvPreview.splice(index, 1);
  }

  hasBulkValidationErrors(): boolean {
    return this.csvPreview.some((row) => {
      const name = String(row['name'] || '').trim();
      if (!name) return true;

      const email = String(row['email'] || '').trim();
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return true;

      const phone = String(row['phone'] || '').trim();
      if (phone && !/^[0-9+\-\s]{7,15}$/.test(phone)) return true;

      const cType = String(row['commissionType'] || 'percentage').trim().toLowerCase();
      if (!this.bulkCommissionTypeOptions.includes(cType as any)) return true;
      if (cType !== 'percentage') return true;

      const rate = Number(String(row['commissionRate'] || '').trim());
      if (!Number.isFinite(rate) || rate <= 0 || rate > 100) return true;

      const status = String(row['status'] || 'active').trim().toLowerCase();
      if (status && !['active', 'inactive'].includes(status)) return true;

      return false;
    });
  }

  isBulkCellInvalid(row: Record<string, string>, header: string): boolean {
    const value = String(row[header] || '').trim();
    if (header === 'name') return !value;
    if (header === 'email') return !!value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
    if (header === 'phone') return !!value && !/^[0-9+\-\s]{7,15}$/.test(value);
    if (header === 'commissionType') {
      const c = (value || 'percentage').trim().toLowerCase();
      return !this.bulkCommissionTypeOptions.includes(c as any) || c !== 'percentage';
    }
    if (header === 'commissionRate') {
      const n = Number(value);
      return !Number.isFinite(n) || n <= 0 || n > 100;
    }
    if (header === 'status') return !!value && !['active', 'inactive'].includes(value.toLowerCase());
    return false;
  }

  async confirmBulkUpload(): Promise<void> {
    if (!this.csvPreview.length || !this.canUseBulkUpload) return;
    if (this.hasBulkValidationErrors()) {
      this.toast.show('Please fix validation errors before import', 'error');
      return;
    }

    this.importing = true;
    this.progress = 0;
    try {
      const normalizedRows = this.csvPreview.map((r) => this.normalizeBulkRow(r));
      const total = normalizedRows.length || 1;
      let done = 0;

      if (this.canCreateAgentDirectly) {
        const batch = writeBatch(this.firestore);
        for (const row of normalizedRows) {
          const id = uuidv4();
          const ref = doc(this.firestore, `stores/${this.storeId}/agents/${id}`);
          batch.set(ref, row as any, { merge: true });
          done++;
          this.progress = Math.round((done / total) * 100);
        }
        await batch.commit();
        this.toast.show(`Bulk upload complete: ${normalizedRows.length} agents added`, 'success');
      } else if (this.canCreateAgentRequest) {
        const batch = writeBatch(this.firestore);
        for (const row of normalizedRows) {
          const id = uuidv4();
          const requestRef = doc(this.firestore, `stores/${this.storeId}/agentApprovalRequests/${id}`);
          batch.set(requestRef, {
            agentId: id,
            agent: row,
            requestStatus: 'pending',
            requestedAt: new Date(),
            requestedByUserId: this.currentUserId || null,
            requestedByRole: this.currentUserRoleResolved || null
          } as any, { merge: true });
          done++;
          this.progress = Math.round((done / total) * 100);
        }
        await batch.commit();
        this.toast.show(`Bulk requests submitted: ${normalizedRows.length}. Awaiting admin approval.`, 'success');
      } else {
        this.toast.show('You do not have permission for bulk upload', 'error');
        return;
      }

      this.cancelBulkUpload();
      this.router.navigate([`/stores/${this.storeId}/manufacture-purchase/agent`]);
    } catch (e) {
      console.error('Bulk upload failed', e);
      this.toast.show('Bulk upload failed', 'error');
    } finally {
      this.importing = false;
      this.progress = 0;
    }
  }

  downloadBulkTemplate(): void {
    const headers = [
      'name', 'ownerName', 'email', 'phone', 'purchaserName', 'purchaserPhone', 'accountsName', 'accountsPhone',
      'dateOfBirth', 'anniversaryDate', 'address', 'city', 'state', 'pin', 'gstin',
      'commissionType', 'commissionRate', 'status', 'notes'
    ];
    const sample = [
      'Rakesh Kumar', 'Rakesh Kumar', 'rakesh@example.com', '9876543210', 'Meena Patil', '9123456789', 'Amit Shah', '9988776655',
      '1992-01-15', '2018-11-23', 'MG Road', 'Mumbai', 'Maharashtra', '400001', '',
      'percentage', '10', 'active', 'Top performer'
    ];
    const csv = [headers.join(','), sample.map((v) => this.escapeCSV(v)).join(',')].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'agent_bulk_template.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  private normalizeBulkRow(row: Record<string, string>): Agent {
    const pick = (k: string) => String(row[k] || '').trim();
    const status = (pick('status') || 'active').toLowerCase() === 'inactive' ? 'inactive' : 'active';
    const commissionRate = Number(pick('commissionRate') || 0);

    return {
      name: pick('name'),
      ownerName: pick('ownerName'),
      email: pick('email'),
      phone: pick('phone'),
      dateOfBirth: pick('dateOfBirth'),
      anniversaryDate: pick('anniversaryDate'),
      purchaserName: pick('purchaserName'),
      purchaserPhone: pick('purchaserPhone'),
      accountsName: pick('accountsName'),
      accountsPhone: pick('accountsPhone'),
      referenceEntries: [],
      address: pick('address'),
      city: pick('city'),
      state: pick('state'),
      pin: pick('pin'),
      pan: pick('pan'),
      gstin: pick('gstin') || pick('gstNumber'),
      aadhaar: pick('aadhaar'),
      bankAccountNumber: '',
      bankIFSC: '',
      bankName: '',
      accountHolderName: '',
      commissionType: 'percentage',
      commissionRate: Number.isFinite(commissionRate) ? commissionRate : 0,
      fixedAmount: 0,
      tieredRanges: [],
      categoryRates: [],
      minTransactionValue: 0,
      maxCommissionCap: 0,
      applicableCategories: [],
      status,
      joiningDate: new Date(),
      notes: pick('notes'),
      photos: [],
      totalSales: 0,
      totalCommissionEarned: 0,
      totalCommissionPaid: 0,
      createdAt: new Date(),
      updatedAt: new Date()
    };
  }

  private parseCSV(text: string): Record<string, string>[] {
    const lines = text
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .split('\n')
      .filter((l) => l.trim().length);
    if (!lines.length) return [];
    const headers = this.splitCSVLine(lines[0]).map((h) => h.replace(/^\uFEFF/, '').trim());
    const rows: Record<string, string>[] = [];
    for (let i = 1; i < lines.length; i++) {
      const cells = this.splitCSVLine(lines[i]);
      const row: Record<string, string> = {};
      headers.forEach((h, idx) => row[h] = (cells[idx] ?? '').trim());
      rows.push(row);
    }
    return rows;
  }

  private splitCSVLine(line: string): string[] {
    const out: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        out.push(cur);
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur);
    return out;
  }

  private escapeCSV(val: string): string {
    const needs = /[",\n]/.test(val);
    return needs ? `"${val.replace(/"/g, '""')}"` : val;
  }


  // =========================================================================
  // MEDIA HELPERS
  // =========================================================================

  private async compressIfNeeded(file: File, maxWidth = 800, quality = 0.8, mime: 'image/webp'|'image/jpeg'|'image/png' = 'image/webp'): Promise<Blob|File> {
    const dataUrl = await new Promise<string>((res, rej) => {
      const fr = new FileReader();
      fr.onerror = rej;
      fr.onload = () => res(fr.result as string);
      fr.readAsDataURL(file);
    });

    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = dataUrl;
    });

    const scale = Math.min(1, maxWidth / img.width);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    const ctx = canvas.getContext('2d');
    ctx?.drawImage(img, 0, 0, canvas.width, canvas.height);

    const blob = await new Promise<Blob>((res, rej) =>
      canvas.toBlob(b => b ? res(b) : rej(new Error('Compression failed')), mime, quality)
    );
    return blob;
  }

  private buildFileName(index: number, file: File, baseName = 'AGENT') {
    const ext = (file.name.split('.').pop() || 'jpg').toLowerCase();
    const safe = (baseName || 'MEDIA').replace(/[^a-z0-9-_]/gi, '');
    const ts = Date.now();
    return `${this.storeId}-${safe}-${ts}-${index}.${ext}`;
  }

  private async uploadOne(file: File, opts?: { baseName?: string; onProgress?: (p: number)=>void; compress?: boolean }): Promise<string> {
    const folderRef = ref(this.storage, `stores/${this.storeId}/agents/`);
    const name = this.buildFileName(0, file, opts?.baseName);
    const fileRef = ref(folderRef, name);

    const body = opts?.compress ? await this.compressIfNeeded(file, 800, 0.8, 'image/webp') : file;
    const metadata = {
      contentType: (body as File).type || 'image/jpeg',
      cacheControl: 'public, max-age=31536000, immutable'
    };

    const task = uploadBytesResumable(fileRef, body, metadata);
    await new Promise<void>((resolve, reject) => {
      task.on('state_changed', s => {
        const pct = Math.round((s.bytesTransferred / s.totalBytes) * 100);
        opts?.onProgress?.(pct);
      }, reject, () => resolve());
    });

    return await getDownloadURL(fileRef);
  }

  private async listStoreFilesAgents(): Promise<{ url: string; name: string; timeCreated?: string }[]> {
    const baseRef = ref(this.storage, `stores/${this.storeId}/agents/`);
    const res = await listAll(baseRef);
    const rows = await Promise.all((res.items || []).map(async (itemRef) => {
      const [url, meta] = await Promise.all([
        getDownloadURL(itemRef),
        getMetadata(itemRef).catch(() => null)
      ]);
      return { url, name: itemRef.name, timeCreated: meta?.timeCreated };
    }));
    rows.sort((a, b) => a.name.localeCompare(b.name));
    return rows;
  }

  async handleImageUpload(event: any) {
    const file: File | undefined = event.target.files?.[0];
    if (!file) return;
    const url = await this.uploadOne(file, { baseName: 'AGENT', compress: true });
    this.previewUrls = [url];
    this.agent.photos = [url];
  }

  async onDrop(event: DragEvent) {
    event.preventDefault();
    this.isDragOver = false;
    const file = event.dataTransfer?.files?.[0];
    if (!file || !file.type.startsWith('image/')) return;
    const url = await this.uploadOne(file, { baseName: 'AGENT', compress: true });
    this.previewUrls = [url];
    this.agent.photos = [url];
  }

  onDragOver(e: DragEvent) { e.preventDefault(); this.isDragOver = true; }
  onDragLeave(e: DragEvent) { e.preventDefault(); this.isDragOver = false; }

  removePreview() {
    this.previewUrls = [];
    this.agent.photos = [];
  }

  async openExistingMediaPicker() {
    this.showExistingPicker = true;
    this.existingMediaLoading = true;
    try {
      this.existingMedia = await this.listStoreFilesAgents();
    } catch (e) {
      console.error('Existing media load failed', e);
      this.toast.show('Could not load existing media', 'error');
    } finally {
      this.existingMediaLoading = false;
    }
  }

  get filteredExisting() {
    const q = this.searchExisting.trim().toLowerCase();
    const data = q ? this.existingMedia.filter(m => m.name.toLowerCase().includes(q)) : this.existingMedia.slice();
    data.sort((a, b) => this.sortAsc ? a.name.localeCompare(b.name) : b.name.localeCompare(a.name));
    return data;
  }
  toggleSort() { this.sortAsc = !this.sortAsc; }

  toggleExistingSelection(url: string) {
    this.selectedExistingUrls = this.selectedExistingUrls.includes(url)
      ? this.selectedExistingUrls.filter(u => u !== url)
      : [url];
  }

  applyExistingSelection() {
    if (this.selectedExistingUrls.length) {
      this.previewUrls = [this.selectedExistingUrls[0]];
      this.agent.photos = [this.selectedExistingUrls[0]];
    }
    this.showExistingPicker = false;
    this.selectedExistingUrls = [];
  }
  cancelExistingSelection() {
    this.showExistingPicker = false;
    this.selectedExistingUrls = [];
  }
}

