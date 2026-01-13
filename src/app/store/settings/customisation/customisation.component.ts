import { Component, OnInit, ViewEncapsulation } from '@angular/core';
import { doc, getDoc, setDoc, updateDoc, Firestore, DocumentData } from '@angular/fire/firestore';
import { Storage, ref, uploadBytes, getDownloadURL } from '@angular/fire/storage';
import { ActivatedRoute } from '@angular/router';
import { v4 as uuidv4 } from 'uuid';
import { ToastService } from '../../../services/toast.service';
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
    
    usps: [
        { text: 'Fast Delivery', icon: 'bi-truck' },
        { text: 'Easy Returns', icon: 'bi-arrow-repeat' },
        { text: 'Secure Payments', icon: 'bi-shield-check' },
        { text: 'Quality Assured', icon: 'bi-stars' }
    ] as USPItem[]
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
    }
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
    }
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

}