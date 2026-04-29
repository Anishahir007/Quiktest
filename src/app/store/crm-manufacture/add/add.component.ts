import { Component, OnInit, AfterViewInit, NgZone, ViewEncapsulation } from '@angular/core';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { Firestore, doc, setDoc, getDoc, Timestamp, collection, getDocs } from '@angular/fire/firestore';
import { ToastService } from '../../../services/toast.service';
import { v4 as uuidv4 } from 'uuid';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Loader } from '@googlemaps/js-api-loader';
import { AuthService } from '../../../services/auth.service';
import { PincodeLookupService } from '../../shared/pincode-lookup/pincode-lookup.service';
import {
  CrmTransportMasterRow,
  fetchTransportMastersForStore
} from '../crm-transport-masters.util';
import { findExistingLeadIdWithPhone } from '../crm-phone-uniqueness.util';


/** Keep in sync with `CrmComponent.leadSourceOptions` for dropdowns + bulk validation. */
const LEAD_SOURCE_OPTIONS = [
  'Online Store',
  'Offline',
  'WhatsApp',
  'Meta',
  'YouTube',
  'Referral',
  'Exhibition'
];

@Component({
  selector: 'app-add',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './add.component.html',
  styleUrl: './add.component.css',
  encapsulation: ViewEncapsulation.None

})
export class AddComponent implements OnInit {
  readonly leadSourceOptions = LEAD_SOURCE_OPTIONS;
  storeId = '';
  loading = false;
  storeType: 'retailer' | 'manufacturer' | 'wholesaler' | string = 'retailer';
  agentsList: Array<{ id: string; name: string }> = [];
  transportMastersList: CrmTransportMasterRow[] = [];
  showSourceError = false;
  currentUserId = '';
  currentUserRole = '';
  currentUserName = '';
  private lastResolvedPin = '';
  pinLookupError = '';

  customer: any = {
    firstName: '',
    lastName: '',
    companyName: '',
    phone: '',
    email: '',
    address: '',
    apartment: '',
    city: '',
    state: '',
    pin: '',
    source: '',
    referralDetails: '',
    dateOfBirth: '',
    anniversaryDate: '',
    stage: 'new',
    transporterName: '',
    /** Customer / lead GSTIN (manual). */
    customerGstNumber: '',
    /** Transporter GSTIN — from Transport master when manufacturer selects transporter. */
    gstNumber: '',
    transportMasterId: '',
    customerType: '',
    agencyName: '',
    agencyId: ''
  };

  readonly stageOptions = ['new', 'contacted', 'qualified', 'won', 'lost'];
  readonly customerTypeDropdownOptions = [
    'Retailer',
    'Wholesaler',
    'Family Store',
    'E-commerce',
    'Chain Store',
    'Website',
    'Reseller'
  ];

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private firestore: Firestore,
    private toast: ToastService,
    private ngZone: NgZone,
    private authSvc: AuthService,
    private pincodeLookup: PincodeLookupService
  ) {}

  async ngOnInit(): Promise<void> {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    if (!slug) {
      alert('Invalid store ID');
      return;
    }
    this.storeId = slug;
    await this.loadCurrentUserContext();
    await this.loadStoreTypeAndAgents();
    await this.loadTransportMasters();
  }

  get isManufacturerStore(): boolean {
    return this.storeType === 'manufacturer';
  }

  private async loadStoreTypeAndAgents(): Promise<void> {
    try {
      const storeSnap = await getDoc(doc(this.firestore, 'stores', this.storeId));
      if (storeSnap.exists()) {
        const info: any = storeSnap.data();
        const type = String(info?.type || '').toLowerCase();
        if (type.includes('manufactur')) this.storeType = 'manufacturer';
        else if (type.includes('wholesale')) this.storeType = 'wholesaler';
        else if (type.includes('retail')) this.storeType = 'retailer';
        else this.storeType = 'retailer';
      }
    } catch {
      this.storeType = 'retailer';
    }

    if (!this.isManufacturerStore) {
      this.agentsList = [];
      this.transportMastersList = [];
      return;
    }

    try {
      const agentsRef = collection(this.firestore, `stores/${this.storeId}/agents`);
      const snap = await getDocs(agentsRef);
      this.agentsList = snap.docs
        .map((d) => {
          const data: any = d.data();
          const name = String(data?.name || data?.fullName || '').trim();
          return { id: d.id, name };
        })
        .filter((a) => !!a.name)
        .sort((a, b) => a.name.localeCompare(b.name));
    } catch {
      this.agentsList = [];
    }
  }

  private async loadTransportMasters(): Promise<void> {
    if (!this.isManufacturerStore || !this.storeId) {
      return;
    }
    try {
      this.transportMastersList = await fetchTransportMastersForStore(this.firestore, this.storeId);
    } catch {
      this.transportMastersList = [];
    }
  }

  /** Manufacturer: Transport master — fills transporter name + transporter GST only (not customer GST). */
  onTransportMasterSelect(masterId: string): void {
    const id = String(masterId || '').trim();
    this.customer.transportMasterId = id;
    if (!id) {
      this.customer.transporterName = '';
      this.customer.gstNumber = '';
      return;
    }
    const m = this.transportMastersList.find((t) => t.id === id);
    if (!m) {
      return;
    }
    this.customer.transporterName = m.name;
    this.customer.gstNumber = m.gstNumber;
  }

  onAddAgencySelect(agentId: string): void {
    const id = String(agentId || '').trim();
    if (!id) {
      this.customer.agencyName = '';
      return;
    }
    const ag = this.agentsList.find((a) => a.id === id);
    this.customer.agencyName = ag?.name || '';
  }

  ngAfterViewInit(): void {
    const loader = new Loader({
      apiKey: 'AIzaSyAQuZFJy-7WEHUGAv31PTUPf99rDdxDn20',
      libraries: ['places']
    });

    loader.load().then(() => {
      const input = document.getElementById('autocomplete') as HTMLInputElement;
      if (input) {
        const autocomplete = new google.maps.places.Autocomplete(input, {
          componentRestrictions: { country: 'in' }
        });

        autocomplete.addListener('place_changed', () => {
          this.ngZone.run(() => {
            const place = autocomplete.getPlace();
            if (place.address_components) {
              const parsed = this.parseAddressComponents(place.address_components);

              const partialAddress = [
                parsed.premise,
                parsed.subpremise,
                parsed.sublocality,
                parsed.route,
                parsed.streetNumber,
              ].filter(Boolean).join(', ').trim();

              this.customer.address = partialAddress;
              this.customer.apartment = parsed.apartment;
              this.customer.city = parsed.city;
              this.customer.state = parsed.state;
              this.customer.pin = parsed.postalCode;
            }
          });
        });
      }
    });
  }

  parseAddressComponents(components: google.maps.GeocoderAddressComponent[]) {
    const address: any = {
      streetNumber: '',
      route: '',
      sublocality: '',
      premise: '',
      subpremise: '',
      apartment: '',
      city: '',
      state: '',
      postalCode: ''
    };

    for (const component of components) {
      const types = component.types;
      if (types.includes('street_number')) address.streetNumber = component.long_name;
      if (types.includes('route')) address.route = component.long_name;
      if (types.includes('sublocality') || types.includes('sublocality_level_1')) address.sublocality = component.long_name;
      if (types.includes('premise')) address.premise = component.long_name;
      if (types.includes('subpremise')) address.subpremise = component.long_name;
      if (types.includes('locality')) address.city = component.long_name;
      if (types.includes('administrative_area_level_1')) address.state = component.long_name;
      if (types.includes('postal_code')) address.postalCode = component.long_name;
    }

    address.apartment = address.sublocality || address.subpremise || address.premise;
    return address;
  }

  onSourceChange(): void {
    // Clear error when user selects a source
    if (this.customer.source && this.customer.source.trim() !== '') {
      this.showSourceError = false;
    }
    if (String(this.customer.source || '').trim().toLowerCase() !== 'referral') {
      this.customer.referralDetails = '';
    }
  }

  async onPinInputChange(pinValue: string): Promise<void> {
    const pin = String(pinValue || '').replace(/\D+/g, '').slice(0, 6);
    this.customer.pin = pin;
    this.pinLookupError = '';
    if (pin.length !== 6) {
      this.lastResolvedPin = '';
      return;
    }
    if (this.lastResolvedPin === pin) return;
    try {
      const result = await this.pincodeLookup.lookupByPincode(pin);
      this.customer.state = result.state || this.customer.state || '';
      // District is mapped to city to keep existing CRM schema unchanged.
      this.customer.city = result.district || this.customer.city || '';
      this.lastResolvedPin = pin;
    } catch {
      this.lastResolvedPin = '';
      this.pinLookupError = 'Wrong pincode';
    }
  }

  private normalizeRole(role: string | null | undefined): string {
    return String(role || '')
      .toLowerCase()
      .replace(/[_-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  private get isAutoAssignRole(): boolean {
    const r = this.normalizeRole(this.currentUserRole);
    return r === 'sales manager' || r === 'sales person';
  }

  private async loadCurrentUserContext(): Promise<void> {
    try {
      const uid = await this.authSvc.getCurrentUserId();
      this.currentUserId = String(uid || '');
      const rootRole = await this.authSvc.getCurrentUserRole();
      this.currentUserRole = this.normalizeRole(rootRole);
      this.currentUserName = '';

      if (this.currentUserId && this.storeId) {
        const userRef = doc(this.firestore, `stores/${this.storeId}/users/${this.currentUserId}`);
        const userSnap = await getDoc(userRef);
        if (userSnap.exists()) {
          const userData: any = userSnap.data();
          const roleProfileName = String(userData?.roleProfileName || '').trim();
          const storeRole = String(userData?.role || '').trim();
          const finalRole = roleProfileName || storeRole || this.currentUserRole;
          this.currentUserRole = this.normalizeRole(finalRole);
          this.currentUserName = String(
            userData?.name ||
            userData?.fullName ||
            userData?.displayName ||
            userData?.email ||
            ''
          ).trim();
        }
      }
    } catch (e) {
      console.warn('Failed to resolve current user context for lead create', e);
    }
  }

  async saveCustomer() {
    // Reset error state
    this.showSourceError = false;
    
    // Validate required fields
    if (!this.customer.firstName || !this.customer.phone || !this.customer.city || !this.customer.state) {
      this.toast.show('Please fill required fields: Name, Phone, City, State', 'error');
      return;
    }

    this.loading = true;
    const id = uuidv4();
    const docRef = doc(this.firestore, `stores/${this.storeId}/customers/${id}`);
    try {
      const dupId = await findExistingLeadIdWithPhone(
        this.firestore,
        this.storeId,
        String(this.customer.phone || '').trim()
      );
      if (dupId) {
        this.toast.show('This phone number already exists for another lead.', 'error');
        this.loading = false;
        return;
      }

      const stage = String(this.customer.stage || 'new').toLowerCase();
      const now = Timestamp.now();
      const payload: any = {
        ...this.customer,
        stage,
        pipelineStage: stage,
        leadScore: this.getScoreByStage(stage),
        createdAt: now,
        createdByUserId: this.currentUserId || null,
        createdByName: this.currentUserName || null,
        createdByRole: this.currentUserRole || null
      };

      if (this.isManufacturerStore) {
        const selId = String(this.customer.agencyId || '').trim();
        if (selId) {
          const ag = this.agentsList.find((a) => a.id === selId);
          payload.agencyId = selId;
          payload.agencyName = ag?.name || String(this.customer.agencyName || '').trim() || '';
        } else {
          delete payload.agencyId;
          delete payload.agencyName;
        }
        payload.customerType = String(this.customer.customerType || '').trim() || undefined;
        const tmId = String(this.customer.transportMasterId || '').trim();
        if (tmId) payload.transportMasterId = tmId;
        else delete payload.transportMasterId;

        const cGst = String(this.customer.customerGstNumber || '').trim();
        if (cGst) payload.customerGstNumber = cGst;
        else delete payload.customerGstNumber;

        const tGst = String(this.customer.gstNumber || '').trim();
        if (tGst) payload.gstNumber = tGst;
        else delete payload.gstNumber;
      } else {
        delete payload.agencyId;
        delete payload.customerType;
        delete payload.transportMasterId;
        const cGst = String(this.customer.customerGstNumber || '').trim();
        if (cGst) payload.customerGstNumber = cGst;
        else delete payload.customerGstNumber;

        const tGst = String(this.customer.gstNumber || '').trim();
        if (tGst) payload.gstNumber = tGst;
        else delete payload.gstNumber;
      }

      const source = String(this.customer.source || '').trim();
      if (source.toLowerCase() === 'referral') {
        payload.referralDetails = String(this.customer.referralDetails || '').trim() || undefined;
      } else {
        delete payload.referralDetails;
      }

      if (this.isAutoAssignRole && this.currentUserId) {
        payload.assignedToUserId = this.currentUserId;
        payload.assignedToName = this.currentUserName || 'User';
        payload.assignedAt = now;
      }

      const dob = String(this.customer.dateOfBirth || '').trim();
      const anniversary = String(this.customer.anniversaryDate || '').trim();
      if (dob) payload.dateOfBirth = dob;
      else delete payload.dateOfBirth;
      if (anniversary) payload.anniversaryDate = anniversary;
      else delete payload.anniversaryDate;

      // Firestore rejects `undefined`; optional fields (transporter, customer type, etc.) must be omitted.
      await setDoc(docRef, this.stripUndefinedDeep(payload));
      this.toast.show('Lead added successfully', 'success');
      this.router.navigate([`/stores/${this.storeId}/crm`]);
    } catch (err: any) {
      console.error('Add lead failed', err);
      const hint =
        typeof err?.message === 'string' && err.message.trim()
          ? err.message.trim()
          : 'Could not save. Check console or Firestore rules.';
      this.toast.show(hint.length > 120 ? 'Error saving customer — see browser console' : hint, 'error');
    }
    this.loading = false;
  }

  private getScoreByStage(stage: string): number {
    const stageScores: Record<string, number> = {
      new: 20,
      contacted: 40,
      qualified: 65,
      won: 95,
      lost: 5
    };
    return stageScores[stage] ?? 20;
  }

  private stripUndefinedDeep<T>(value: T): T {
    if (value === undefined) return value;
    if (value === null) return value;
    if (Array.isArray(value)) return value.map((v) => this.stripUndefinedDeep(v)) as unknown as T;
    if (typeof value === 'object') {
      const proto = Object.getPrototypeOf(value);
      const isPlainObject = proto === Object.prototype || proto === null;
      if (!isPlainObject) return value;
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
        if (v === undefined) continue;
        out[k] = this.stripUndefinedDeep(v);
      }
      return out as T;
    }
    return value;
  }
}
