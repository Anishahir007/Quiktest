import { Component, OnInit, ViewEncapsulation } from '@angular/core';
import { doc, getDoc, setDoc, updateDoc, Firestore, DocumentData } from '@angular/fire/firestore';
import { Storage, ref, uploadBytes, getDownloadURL } from '@angular/fire/storage';
import { ActivatedRoute } from '@angular/router';
import { v4 as uuidv4 } from 'uuid';
import { ToastService } from '../../../services/toast.service';
import {
  computeSkuPrefix,
  formatSkuWithSequence,
  skuSettingsFromCustomisation
} from '../../sku-generation.util';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

type USPItem = {
    text: string;
    icon: string; // CSS class for the icon (e.g., 'bi-truck')
};

@Component({
  selector: 'app-customisation',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './customisation.component.html',
  styleUrl: './customisation.component.css',
  encapsulation: ViewEncapsulation.None
})
export class CustomisationComponent implements OnInit {
  storeId: string = '';
  storeName: string = 'Your Store';
  storeTypeRaw: string = '';
  loading: boolean = false;

  customisation = {
    logo: '',
    banners: [] as string[],
    promotionalBanners: [] as string[], // 4 promotional banners for Modern theme
    minimalBanners: [] as string[], // 2 banners for Minimal theme auto-scroll
    tagline: '',
    font: 'Inter',
    headingSize: 24,
    bodySize: 16,
    primaryColor: '#0c9349',
    secondaryColor: '#ffffff',
    roundedButtons: true,
    favicon: '',
    showBannerInfo: true,
    videoUrl: '', // Video URL for Minimal theme
    footerImage: '', // Footer image for Minimal theme
    
    // 💡 NEW FIELD ADDED: Controls whether prices include tax
    pricingMode: 'inclusive' as 'inclusive' | 'exclusive', 

    // Logo Dimensions
    logoWidth: 180, 
    logoHeight: 50,
    
    // Email Settings for Invoice Sending
    storeEmail: '', // Gmail address for sending invoices
    appPassword: '', // Gmail App Password (not regular password)
    /** Header background color override for admin layout top bar */
    headerBackgroundColor: '',
    /** Auto-picked color from uploaded logo/image */
    headerBackgroundAutoColor: '',
    /** Optional custom background image for admin header */
    headerBackgroundImage: '',
    /** Header image visibility percentage (100 = fully visible) */
    headerBackgroundImageOpacity: 100,
    
    usps: [
        { text: 'Fast Delivery', icon: 'bi-truck' },
        { text: 'Easy Returns', icon: 'bi-arrow-repeat' },
        { text: 'Secure Payments', icon: 'bi-shield-check' },
        { text: 'Quality Assured', icon: 'bi-stars' }
    ] as USPItem[],

    /** Product auto-SKU (saved flat for Firestore merge) */
    skuGenStoreSlugLen: 3,
    skuGenCategoryLen: 3,
    skuGenProductNameLen: 0,
    /** e.g. '' (legacy MOHFUS) or '-' → MOH-FUS */
    skuGenBetweenSegments: '',
    skuGenBeforeNumber: '-',
    skuGenSequencePad: 4,
    wholesalerInvoicePrefix: 'ORD-',
    wholesalerInvoiceSeriesStart: 1
  };

  currentTheme: 'classic' | 'modern' | 'minimal' = 'classic';

  constructor(
    private firestore: Firestore,
    private storage: Storage,
    private route: ActivatedRoute,
    private toast: ToastService
  ) {}

  async ngOnInit(): Promise<void> {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    if (!slug) {
      this.toast.show('Invalid store ID', 'error');
      return;
    }
    this.storeId = slug;
    await this.loadStoreMeta();
    await this.loadCurrentTheme();
    await this.loadCustomisation();
  }

  async loadStoreMeta() {
    const docRef = doc(this.firestore, `stores/${this.storeId}`);
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      const data = snap.data() as any;
      this.storeName = data.name || 'Your Store';
      this.storeTypeRaw = String(data.type || data.storeType || data.businessType || '');
    }
  }

  get isWholesalerStore(): boolean {
    const normalized = String(this.storeTypeRaw || '')
      .toLowerCase()
      .replace(/[_-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return normalized.includes('wholesale');
  }

  async loadCurrentTheme() {
    // Check theme from stores/{storeId}/settings/theme or stores/{storeId}
    const themeRef = doc(this.firestore, `stores/${this.storeId}/settings/theme`);
    const themeSnap = await getDoc(themeRef);
    
    if (themeSnap.exists()) {
      const themeData = themeSnap.data() as any;
      this.currentTheme = themeData.theme || 'classic';
    } else {
      // Fallback to store document
      const storeRef = doc(this.firestore, `stores/${this.storeId}`);
      const storeSnap = await getDoc(storeRef);
      if (storeSnap.exists()) {
        const storeData = storeSnap.data() as any;
        this.currentTheme = storeData.theme || 'classic';
      }
    }
  }

  async loadCustomisation() {
    const docRef = doc(this.firestore, `stores/${this.storeId}/settings/customisation`);
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      const data = snap.data() as DocumentData; // Treat as DocumentData
      
      this.customisation = { 
        ...this.customisation, 
        ...data as any, // Spread data properties
        
        banners: Array.isArray(data['banners']) ? data['banners'] as string[] : [],
        promotionalBanners: Array.isArray(data['promotionalBanners']) ? data['promotionalBanners'] as string[] : [],
        minimalBanners: Array.isArray(data['minimalBanners']) ? data['minimalBanners'] as string[] : [],
        usps: Array.isArray(data['usps']) ? data['usps'] as USPItem[] : this.customisation.usps
      };
      
      // Ensure new properties are set if they exist in data
      this.customisation.logoWidth = data['logoWidth'] ?? this.customisation.logoWidth;
      this.customisation.logoHeight = data['logoHeight'] ?? this.customisation.logoHeight;
      this.customisation.pricingMode = data['pricingMode'] ?? this.customisation.pricingMode; // 👈 Load new property
      this.customisation.videoUrl = data['videoUrl'] ?? this.customisation.videoUrl;
      this.customisation.footerImage = data['footerImage'] ?? this.customisation.footerImage;
      this.customisation.storeEmail = data['storeEmail'] ?? this.customisation.storeEmail;
      this.customisation.appPassword = data['appPassword'] ?? this.customisation.appPassword;
      this.customisation.headerBackgroundColor = data['headerBackgroundColor'] ?? this.customisation.headerBackgroundColor;
      this.customisation.headerBackgroundAutoColor = data['headerBackgroundAutoColor'] ?? this.customisation.headerBackgroundAutoColor;
      this.customisation.headerBackgroundImage = data['headerBackgroundImage'] ?? this.customisation.headerBackgroundImage;
      this.customisation.headerBackgroundImageOpacity = data['headerBackgroundImageOpacity'] ?? this.customisation.headerBackgroundImageOpacity;
      this.customisation.skuGenStoreSlugLen = data['skuGenStoreSlugLen'] ?? this.customisation.skuGenStoreSlugLen;
      this.customisation.skuGenCategoryLen = data['skuGenCategoryLen'] ?? this.customisation.skuGenCategoryLen;
      this.customisation.skuGenProductNameLen = data['skuGenProductNameLen'] ?? this.customisation.skuGenProductNameLen;
      this.customisation.skuGenBetweenSegments = data['skuGenBetweenSegments'] ?? this.customisation.skuGenBetweenSegments;
      this.customisation.skuGenBeforeNumber = data['skuGenBeforeNumber'] ?? this.customisation.skuGenBeforeNumber;
      this.customisation.skuGenSequencePad = data['skuGenSequencePad'] ?? this.customisation.skuGenSequencePad;
      this.customisation.wholesalerInvoicePrefix = data['wholesalerInvoicePrefix'] ?? this.customisation.wholesalerInvoicePrefix;
      this.customisation.wholesalerInvoiceSeriesStart = data['wholesalerInvoiceSeriesStart'] ?? this.customisation.wholesalerInvoiceSeriesStart;
    }
  }

  /** Example SKU for the form (does not reserve counters). */
  get skuGenPreviewLine(): string {
    const cfg = skuSettingsFromCustomisation(this.customisation as unknown as Record<string, unknown>);
    const { prefixLabel } = computeSkuPrefix(cfg, {
      storeId: this.storeId || 'store',
      category: 'Fusion Wear',
      productName: 'FW126'
    });
    return formatSkuWithSequence(cfg, prefixLabel, 1);
  }

  async uploadLogo(event: any) {
    const file = event.target.files?.[0];
    if (!file) return;

    const blob = await this.compressImage(file, 800, 0.75);
    const path = `stores/${this.storeId}/customisation/logo_${uuidv4()}.webp`;
    const storageRef = ref(this.storage, path);
    const snap = await uploadBytes(storageRef, blob);
    const url = await getDownloadURL(snap.ref);

    this.customisation.logo = url;
    // If no manual header color is provided, derive a usable color from the uploaded logo.
    if (!String(this.customisation.headerBackgroundColor || '').trim()) {
      const autoColor = await this.extractDominantColor(file);
      if (autoColor) {
        this.customisation.headerBackgroundAutoColor = autoColor;
      }
    }
  }

  async uploadBanner(event: any) {
    const file = event.target.files?.[0];
    if (!file) return;

    const blob = await this.compressImage(file, 1920, 0.90);
    const path = `stores/${this.storeId}/customisation/banner_${uuidv4()}.webp`;
    const storageRef = ref(this.storage, path);
    const snap = await uploadBytes(storageRef, blob);
    const url = await getDownloadURL(snap.ref);

    this.customisation.banners.push(url);
  }

  removeLogo() {
    this.customisation.logo = '';
  }

  async uploadHeaderBackgroundImage(event: any) {
    const file = event.target.files?.[0];
    if (!file) return;
    const isGif = String(file.type || '').toLowerCase() === 'image/gif';
    const uploadBody = isGif ? file : await this.compressImage(file, 1920, 0.9);
    const ext = isGif ? 'gif' : 'webp';
    const path = `stores/${this.storeId}/customisation/header_bg_${uuidv4()}.${ext}`;
    const storageRef = ref(this.storage, path);
    const snap = await uploadBytes(storageRef, uploadBody);
    const url = await getDownloadURL(snap.ref);
    this.customisation.headerBackgroundImage = url;
    this.toast.show(isGif ? 'Header GIF uploaded' : 'Header background image uploaded', 'success');
  }

  removeHeaderBackgroundImage() {
    this.customisation.headerBackgroundImage = '';
  }

  get headerImageOpacityLabel(): string {
    const raw = Number(this.customisation.headerBackgroundImageOpacity ?? 100);
    const val = Number.isFinite(raw) ? Math.max(0, Math.min(100, raw)) : 100;
    return `${val}%`;
  }

  clearHeaderManualColor() {
    this.customisation.headerBackgroundColor = '';
  }

  get effectiveHeaderPreviewColor(): string {
    return (
      String(this.customisation.headerBackgroundColor || '').trim() ||
      String(this.customisation.headerBackgroundAutoColor || '').trim() ||
      '#0c0c0c'
    );
  }

  removeBanner(index: number) {
    this.customisation.banners.splice(index, 1);
  }

  async uploadPromotionalBanner(event: any, index: number) {
    const file = event.target.files?.[0];
    if (!file) return;

    const blob = await this.compressImage(file, 1920, 0.90);
    const path = `stores/${this.storeId}/customisation/promotional_banner_${index}_${uuidv4()}.webp`;
    const storageRef = ref(this.storage, path);
    const snap = await uploadBytes(storageRef, blob);
    const url = await getDownloadURL(snap.ref);

    // Ensure array has 4 slots
    while (this.customisation.promotionalBanners.length < 4) {
      this.customisation.promotionalBanners.push('');
    }
    this.customisation.promotionalBanners[index] = url;
  }

  removePromotionalBanner(index: number) {
    if (this.customisation.promotionalBanners[index]) {
      this.customisation.promotionalBanners[index] = '';
    }
  }

  getPromoInput(index: number): HTMLInputElement | null {
    return document.getElementById(`promoBannerInput${index}`) as HTMLInputElement | null;
  }


  compressImage(file: File, maxWidth: number, quality: number): Promise<Blob> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);

      reader.onload = () => {
        const img = new Image();
        img.src = reader.result as string;

        img.onload = () => {
          const canvas = document.createElement('canvas');
          const scale = maxWidth / img.width;
          canvas.width = maxWidth;
          canvas.height = img.height * scale;

          const ctx = canvas.getContext('2d');
          ctx?.drawImage(img, 0, 0, canvas.width, canvas.height);

          canvas.toBlob((blob) => {
            if (blob) resolve(blob);
            else reject(new Error('Image compression failed'));
          }, 'image/webp', quality);
        };

        img.onerror = reject;
      };

      reader.onerror = reject;
    });
  }

  async saveCustomisation() {
    this.loading = true;
    const docRef = doc(this.firestore, `stores/${this.storeId}/settings/customisation`);

    try {
      await setDoc(docRef, this.customisation, { merge: true });
      this.toast.show('Customisation saved successfully', 'success');
    } catch (err) {
      this.toast.show('Failed to save customisation', 'error');
    }

    this.loading = false;
  }

  fontOptions = [
    'Inter',
    'Poppins',
    'Roboto',
    'Playfair Display',
    'Montserrat',
    'Lato',
    'Open Sans'
  ];
  
  async uploadFavicon(event: any) {
    const file = event.target.files?.[0];
    if (!file) return;
  
    const compressed = await this.compressImage(file, 64, 0.9); // Slight compression
    const path = `stores/${this.storeId}/customisation/favicon_${uuidv4()}.webp`;
    const storageRef = ref(this.storage, path);
  
    const snapshot = await uploadBytes(storageRef, compressed);
    const url = await getDownloadURL(snapshot.ref);
  
    this.customisation.favicon = url;
  }
  
  removeFavicon() {
    this.customisation.favicon = '';
  }

  async uploadVideo(event: any) {
    const file = event.target.files?.[0];
    if (!file) return;

    // Check if file is a video
    if (!file.type.startsWith('video/')) {
      this.toast.show('Please upload a video file', 'error');
      return;
    }

    // Check file size (max 50MB)
    if (file.size > 50 * 1024 * 1024) {
      this.toast.show('Video file size should be less than 50MB', 'error');
      return;
    }

    try {
      const path = `stores/${this.storeId}/customisation/video_${uuidv4()}.${file.name.split('.').pop()}`;
      const storageRef = ref(this.storage, path);
      const snap = await uploadBytes(storageRef, file);
      const url = await getDownloadURL(snap.ref);
      this.customisation.videoUrl = url;
      this.toast.show('Video uploaded successfully', 'success');
    } catch (error) {
      this.toast.show('Failed to upload video', 'error');
      console.error('Video upload error:', error);
    }
  }

  removeVideo() {
    this.customisation.videoUrl = '';
  }

  async uploadMinimalBanner(event: any, index: number) {
    const file = event.target.files?.[0];
    if (!file) return;

    const blob = await this.compressImage(file, 1920, 0.90);
    const path = `stores/${this.storeId}/customisation/minimal_banner_${index}_${uuidv4()}.webp`;
    const storageRef = ref(this.storage, path);
    const snap = await uploadBytes(storageRef, blob);
    const url = await getDownloadURL(snap.ref);

    // Ensure array has 2 slots
    while (this.customisation.minimalBanners.length < 2) {
      this.customisation.minimalBanners.push('');
    }
    this.customisation.minimalBanners[index] = url;
  }

  removeMinimalBanner(index: number) {
    if (this.customisation.minimalBanners[index]) {
      this.customisation.minimalBanners[index] = '';
    }
  }

  getMinimalBannerInput(index: number): HTMLInputElement | null {
    return document.getElementById(`minimalBannerInput${index}`) as HTMLInputElement | null;
  }

  async uploadFooterImage(event: any) {
    const file = event.target.files?.[0];
    if (!file) return;

    const blob = await this.compressImage(file, 1920, 0.90); // High quality for footer images
    const path = `stores/${this.storeId}/customisation/footer_image_${uuidv4()}.webp`;
    const storageRef = ref(this.storage, path);
    const snap = await uploadBytes(storageRef, blob);
    const url = await getDownloadURL(snap.ref);

    this.customisation.footerImage = url;
    this.toast.show('Footer image uploaded successfully', 'success');
  }

  removeFooterImage() {
    this.customisation.footerImage = '';
    this.toast.show('Footer image removed', 'success');
  }

  getFooterImageInput(): HTMLInputElement | null {
    return document.getElementById('footerImageInput') as HTMLInputElement | null;
  }

  private extractDominantColor(file: File): Promise<string | null> {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          try {
            const canvas = document.createElement('canvas');
            const max = 32;
            const ratio = Math.min(max / img.width, max / img.height, 1);
            canvas.width = Math.max(1, Math.floor(img.width * ratio));
            canvas.height = Math.max(1, Math.floor(img.height * ratio));
            const ctx = canvas.getContext('2d');
            if (!ctx) return resolve(null);
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
            let r = 0, g = 0, b = 0, count = 0;
            for (let i = 0; i < pixels.length; i += 4) {
              const alpha = pixels[i + 3];
              if (alpha < 32) continue;
              r += pixels[i];
              g += pixels[i + 1];
              b += pixels[i + 2];
              count++;
            }
            if (!count) return resolve(null);
            const rr = Math.round(r / count);
            const gg = Math.round(g / count);
            const bb = Math.round(b / count);
            const toHex = (n: number) => n.toString(16).padStart(2, '0');
            resolve(`#${toHex(rr)}${toHex(gg)}${toHex(bb)}`);
          } catch {
            resolve(null);
          }
        };
        img.onerror = () => resolve(null);
        img.src = String(reader.result || '');
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    });
  }

}