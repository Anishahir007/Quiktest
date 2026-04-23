import { Component, OnInit, AfterViewInit, NgZone, ViewEncapsulation, CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Firestore, doc, setDoc, updateDoc, getDoc } from '@angular/fire/firestore';
import {
  getStorage, ref, uploadBytesResumable, getDownloadURL, listAll, getMetadata
} from '@angular/fire/storage';
import { v4 as uuidv4 } from 'uuid';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ToastService } from '../../../services/toast.service';
import { Loader } from '@googlemaps/js-api-loader';
import { PincodeLookupService } from '../../shared/pincode-lookup/pincode-lookup.service';

type Vendor = {
  vendorUniqueId?: string;
  name: string;
  email: string;
  phone: string;
  gstin: string;
  address: string;
  city: string;
  state: string;
  pin: string;
  contactPerson: string;
  paymentTerms: string;
  openingBalance: number;
  status: 'active' | 'inactive';
  notes: string;
  tags: string[];
  photos: string[];
  createdAt?: any;
  updatedAt?: any;
};

@Component({
  selector: 'app-add-vendor',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './add-vendor.component.html',
  styleUrls: ['./add-vendor.component.css'],
  encapsulation: ViewEncapsulation.None,
  schemas: [CUSTOM_ELEMENTS_SCHEMA]
})
export class AddManufactureVendorComponent implements OnInit, AfterViewInit {
  storeId = '';
  vendorId: string | null = null;
  loading = false;

  vendor: Vendor = {
    name: '',
    email: '',
    phone: '',
    gstin: '',
    address: '',
    city: '',
    state: '',
    pin: '',
    contactPerson: '',
    paymentTerms: 'NET 30',
    openingBalance: 0,
    status: 'active',
    notes: '',
    tags: [],
    photos: []
  };

  // UI state
  isDragOver = false;
  previewUrls: string[] = [];
  tagInput = '';
  filteredTags: string[] = [];
  allTags: string[] = [];
  selectedSuggestionIndex = 0;

  // Existing media modal
  showExistingPicker = false;
  existingMediaLoading = false;
  existingMedia: { url: string; name: string; timeCreated?: string }[] = [];
  selectedExistingUrls: string[] = [];
  searchExisting = '';
  sortAsc = true;
  pinLookupError = '';
  private lastResolvedPin = '';

  // centralized storage handle (local to this component)
  private storage = getStorage();

  get displayVendorUniqueId(): string {
    if (this.vendor.vendorUniqueId) return this.vendor.vendorUniqueId;
    if (this.vendorId) return this.buildVendorCodeFromId(this.vendorId);
    return 'Will be auto-generated on save';
  }

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private firestore: Firestore,
    private toast: ToastService,
    private ngZone: NgZone,
    private pincodeLookup: PincodeLookupService
  ) {}

  ngOnInit(): void {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    if (!slug) { alert('Invalid store ID'); return; }
    this.storeId = slug;

    this.vendorId = this.route.snapshot.paramMap.get('id');
    if (this.vendorId) this.loadVendor(this.vendorId);
  }

  // ---------- Google Places ----------
  ngAfterViewInit(): void {
    const loader = new Loader({
      apiKey: 'AIzaSyAQuZFJy-7WEHUGAv31PTUPf99rDdxDn20',
      libraries: ['places']
    });

    loader.load().then(() => {
      const input = document.getElementById('vendorAutocomplete') as HTMLInputElement | null;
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

          this.vendor.address = partialAddress;
          this.vendor.city = parsed.city;
          this.vendor.state = parsed.state;
          this.vendor.pin = parsed.postalCode;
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

  private buildVendorCodeFromId(id: string): string {
    return `VND-${String(id || '').slice(0, 8).toUpperCase()}`;
  }

  async onPinInputChange(pinValue: string): Promise<void> {
    const pin = String(pinValue || '').replace(/\D+/g, '').slice(0, 6);
    this.vendor.pin = pin;
    this.pinLookupError = '';
    if (pin.length !== 6) {
      this.lastResolvedPin = '';
      return;
    }
    if (this.lastResolvedPin === pin) return;
    try {
      const result = await this.pincodeLookup.lookupByPincode(pin);
      this.vendor.state = result.state || this.vendor.state || '';
      // District maps to city to keep existing vendor schema unchanged.
      this.vendor.city = result.district || this.vendor.city || '';
      this.lastResolvedPin = pin;
    } catch {
      this.lastResolvedPin = '';
      this.pinLookupError = 'Wrong pincode';
    }
  }

  // ---------- Load / Save ----------
  async loadVendor(id: string) {
    this.loading = true;
    try {
      const docRef = doc(this.firestore, `stores/${this.storeId}/vendors/${id}`);
      const snap = await getDoc(docRef);
      if (snap.exists()) {
        const data = snap.data() as Vendor;
        this.vendor = { ...this.vendor, ...data };
        if (!this.vendor.vendorUniqueId) this.vendor.vendorUniqueId = this.buildVendorCodeFromId(id);
        this.previewUrls = [...(this.vendor.photos || [])];
      }
    } finally {
      this.loading = false;
    }
  }

  async saveVendor() {
    if (!this.vendor.name.trim()) { this.toast.show('Vendor name is required', 'error'); return; }
    if (this.vendor.email && !/^\S+@\S+\.\S+$/.test(this.vendor.email)) { this.toast.show('Invalid email format', 'error'); return; }
    if (this.vendor.phone && !/^[0-9+\-\s]{7,15}$/.test(this.vendor.phone)) { this.toast.show('Invalid phone number', 'error'); return; }
    if (this.vendor.gstin && !/^[0-9A-Z]{15}$/.test(this.vendor.gstin)) { this.toast.show('Invalid GSTIN (15 uppercase alphanumerics)', 'error'); return; }

    this.loading = true;
    try {
      const id = this.vendorId || uuidv4();
      const docRef = doc(this.firestore, `stores/${this.storeId}/vendors/${id}`);

      const payload: Vendor = {
        ...this.vendor,
        vendorUniqueId: this.vendor.vendorUniqueId || this.buildVendorCodeFromId(id),
        photos: this.previewUrls.slice(0, 1),
        updatedAt: new Date(),
        ...(this.vendorId ? {} : { createdAt: new Date() })
      };

      await (this.vendorId ? updateDoc(docRef, payload as any) : setDoc(docRef, payload as any));

      this.toast.show(this.vendorId ? 'Vendor updated' : 'Vendor added', 'success');
      this.router.navigate([`/stores/${this.storeId}/manufacture-purchase/vendor`]);
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to save vendor', 'error');
    } finally {
      this.loading = false;
    }
  }

  // =========================================================================
  // CENTRALIZED (LOCAL) MEDIA HELPERS  — used only inside this component for now
  // =========================================================================

  /** Optional compression (client-side) */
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

  /** Default filename builder */
  private buildFileName(index: number, file: File, baseName = 'VENDOR') {
    const ext = (file.name.split('.').pop() || 'jpg').toLowerCase();
    const safe = (baseName || 'MEDIA').replace(/[^a-z0-9-_]/gi, '');
    const ts = Date.now();
    return `${this.storeId}-${safe}-${ts}-${index}.${ext}`;
  }

  /** Upload one file under stores/{storeId}/vendors/ and return URL */
  private async uploadOne(file: File, opts?: { baseName?: string; onProgress?: (p: number)=>void; compress?: boolean }): Promise<string> {
    const folderRef = ref(this.storage, `stores/${this.storeId}/vendors/`);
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

  /** List all media under stores/{storeId}/vendors/ */
  private async listStoreFilesVendors(): Promise<{ url: string; name: string; timeCreated?: string }[]> {
    const baseRef = ref(this.storage, `stores/${this.storeId}/vendors/`);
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

  // ---------- Upload (UI hooks) using centralized helpers ----------
  async handleImageUpload(event: any) {
    const file: File | undefined = event.target.files?.[0];
    if (!file) return;
    const url = await this.uploadOne(file, { baseName: 'VENDOR', compress: true });
    this.previewUrls = [url];
    this.vendor.photos = [url];
  }

  async onDrop(event: DragEvent) {
    event.preventDefault();
    this.isDragOver = false;
    const file = event.dataTransfer?.files?.[0];
    if (!file || !file.type.startsWith('image/')) return;
    const url = await this.uploadOne(file, { baseName: 'VENDOR', compress: true });
    this.previewUrls = [url];
    this.vendor.photos = [url];
  }

  onDragOver(e: DragEvent) { e.preventDefault(); this.isDragOver = true; }
  onDragLeave(e: DragEvent) { e.preventDefault(); this.isDragOver = false; }

  removePreview() {
    this.previewUrls = [];
    this.vendor.photos = [];
  }

  // ---------- Existing media picker ----------
  async openExistingMediaPicker() {
    this.showExistingPicker = true;
    this.existingMediaLoading = true;
    try {
      this.existingMedia = await this.listStoreFilesVendors();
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
      : [url]; // single select
  }

  applyExistingSelection() {
    if (this.selectedExistingUrls.length) {
      this.previewUrls = [this.selectedExistingUrls[0]];
      this.vendor.photos = [this.selectedExistingUrls[0]];
    }
    this.showExistingPicker = false;
    this.selectedExistingUrls = [];
  }
  cancelExistingSelection() {
    this.showExistingPicker = false;
    this.selectedExistingUrls = [];
  }

  // ---------- Tags (optional) ----------
  onTagInputChange() {
    const input = this.tagInput.trim().toLowerCase();
    this.filteredTags = input
      ? this.allTags.filter(t => t.includes(input) && !this.vendor.tags.includes(t)).slice(0, 5)
      : [];
    this.selectedSuggestionIndex = 0;
  }
  selectTag(tag: string) {
    const t = (tag || '').trim().toLowerCase();
    if (t && !this.vendor.tags.includes(t)) this.vendor.tags.push(t);
    this.tagInput = ''; this.filteredTags = [];
  }
  removeTag(tag: string) {
    this.vendor.tags = this.vendor.tags.filter(t => t !== tag);
  }
  onKeyDown(event: KeyboardEvent) {
    const k = event.key;
    if (k === 'ArrowDown') { event.preventDefault(); if (this.selectedSuggestionIndex < this.filteredTags.length - 1) this.selectedSuggestionIndex++; }
    else if (k === 'ArrowUp') { event.preventDefault(); if (this.selectedSuggestionIndex > 0) this.selectedSuggestionIndex--; }
    else if (k === 'Enter') {
      event.preventDefault();
      if (this.filteredTags[this.selectedSuggestionIndex]) this.selectTag(this.filteredTags[this.selectedSuggestionIndex]);
      else if (this.tagInput.trim()) this.selectTag(this.tagInput.trim());
    }
  }
}
