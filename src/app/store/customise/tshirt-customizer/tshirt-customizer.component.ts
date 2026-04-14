import {
  Component,
  OnInit,
  OnDestroy,
  ViewChild,
  ElementRef,
  AfterViewInit,
  ChangeDetectorRef,
  HostListener,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Storage, ref, uploadBytes, getDownloadURL } from '@angular/fire/storage';
import { Firestore, doc, setDoc, getDoc, collection, addDoc, Timestamp, getDocs, query, where, limit } from '@angular/fire/firestore';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ToastService } from '../../../services/toast.service';
import { v4 as uuidv4 } from 'uuid';

export interface DesignLayer {
  url: string;
  x: number; // 0–1 relative to canvas
  y: number;
  width: number; // 0–1 relative to canvas
  height: number;
  rotation?: number; // degrees, default 0
}

@Component({
  selector: 'app-tshirt-customizer',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './tshirt-customizer.component.html',
  styleUrl: './tshirt-customizer.component.css',
})
export class TshirtCustomizerComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('frontCanvas') frontCanvasRef!: ElementRef<HTMLCanvasElement>;
  @ViewChild('backCanvas') backCanvasRef!: ElementRef<HTMLCanvasElement>;
  @ViewChild('view360Front') view360FrontRef!: ElementRef<HTMLCanvasElement>;
  @ViewChild('view360Back') view360BackRef!: ElementRef<HTMLCanvasElement>;
  @ViewChild('view360Right') view360RightRef!: ElementRef<HTMLCanvasElement>;
  @ViewChild('view360Left') view360LeftRef!: ElementRef<HTMLCanvasElement>;
  @ViewChild('designOverlay') designOverlayRef!: ElementRef<HTMLElement>;

  slug: string = '';
  loading = false;
  uploadProgress: Record<string, boolean> = {};

  /** Base t-shirt: separate front, back, and optional side for full 360° */
  baseTshirtFrontUrl = '';
  baseTshirtBackUrl = '';
  baseTshirtSideUrl = '';

  /** Metadata for saving */
  designName: string = '';
  designCustomerEmail: string = '';

  // Customer selector (reused pattern from POS)
  customers: any[] = [];
  filteredCustomers: any[] = [];
  customerSearch = '';
  showCustomerDropdown = false;
  selectedCustomer: any | null = null;

  // Product selector for using existing product photos as base
  productsForBase: any[] = [];
  filteredProductsForBase: any[] = [];
  productSearchForBase = '';
  showProductDropdown = false;
  selectedProductForBase: any | null = null;

  // Design overlays (only on front and back)
  frontDesign: DesignLayer = { url: '', x: 0.35, y: 0.25, width: 0.3, height: 0.35, rotation: 0 };
  backDesign: DesignLayer = { url: '', x: 0.35, y: 0.25, width: 0.3, height: 0.35, rotation: 0 };

  activeTab: 'front' | 'back' = 'front';
  view360Angle = 0;
  /** 360° view zoom: 0.5 = 50%, 2 = 200% */
  view360Zoom = 1;
  readonly canvasWidth = 400;
  readonly canvasHeight = 480;
  readonly view360Width = 200;
  readonly view360Height = 240;

  /** When true, 360° preview is shown in a modal (opened via Preview button) */
  showPreviewModal = false;

  private frontCtx: CanvasRenderingContext2D | null = null;
  private backCtx: CanvasRenderingContext2D | null = null;

  /** When true, show bounding box and resize/rotate handles on the design */
  designBoxSelected = false;

  /** Inline edit: drag, resize by handle, or rotate */
  editMode: 'drag' | 'resize' | 'rotate' | null = null;
  resizeHandle: string | null = null; // 'nw'|'n'|'ne'|'e'|'se'|'s'|'sw'|'w'
  private startX = 0;
  private startY = 0;
  private startNormX = 0;
  private startNormY = 0;
  private startW = 0;
  private startH = 0;
  private startRotation = 0;
  private startAngle = 0;

  constructor(
    private route: ActivatedRoute,
    private storage: Storage,
    private firestore: Firestore,
    private toast: ToastService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    if (slug) this.slug = slug;
    this.loadCustomers();
    this.loadProductsForBase();
  }

  ngAfterViewInit(): void {
    this.initCanvases();
    setTimeout(() => this.drawAll(), 100);
  }

  ngOnDestroy(): void {}

  private initCanvases(): void {
    const f = this.frontCanvasRef?.nativeElement;
    const b = this.backCanvasRef?.nativeElement;
    if (f) {
      f.width = this.canvasWidth;
      f.height = this.canvasHeight;
      this.frontCtx = f.getContext('2d');
    }
    if (b) {
      b.width = this.canvasWidth;
      b.height = this.canvasHeight;
      this.backCtx = b.getContext('2d');
    }
  }

  /** Base URL for front view (fallback: back then side) */
  private get baseFront(): string {
    return this.baseTshirtFrontUrl || this.baseTshirtBackUrl || this.baseTshirtSideUrl;
  }
  /** Base URL for back view (fallback: front then side) */
  private get baseBack(): string {
    return this.baseTshirtBackUrl || this.baseTshirtFrontUrl || this.baseTshirtSideUrl;
  }
  /** Base URL for side view (fallback: front then back) */
  private get baseSide(): string {
    return this.baseTshirtSideUrl || this.baseTshirtFrontUrl || this.baseTshirtBackUrl;
  }

  private drawAll(): void {
    const skipFrontDesign = this.designBoxSelected && this.activeTab === 'front';
    const skipBackDesign = this.designBoxSelected && this.activeTab === 'back';
    this.drawComposite(this.frontCtx, this.baseFront, this.frontDesign, skipFrontDesign);
    this.drawComposite(this.backCtx, this.baseBack, this.backDesign, skipBackDesign);
    this.update360Canvases();
    this.cdr.markForCheck();
  }

  /** When true, only base t-shirt is drawn on canvas (design shown by overlay) to avoid blink during drag/resize/rotate */
  private drawComposite(
    ctx: CanvasRenderingContext2D | null,
    baseUrl: string,
    design: DesignLayer,
    skipDesignOnCanvas = false
  ): void {
    if (!ctx) return;
    ctx.clearRect(0, 0, this.canvasWidth, this.canvasHeight);

    const drawBase = (img: HTMLImageElement) => {
      ctx.drawImage(img, 0, 0, this.canvasWidth, this.canvasHeight);
      if (design.url && !skipDesignOnCanvas) {
        const dx = design.x * this.canvasWidth;
        const dy = design.y * this.canvasHeight;
        const dw = design.width * this.canvasWidth;
        const dh = design.height * this.canvasHeight;
        const rot = (design.rotation ?? 0) * Math.PI / 180;
        const cx = dx + dw / 2;
        const cy = dy + dh / 2;
        const designImg = new Image();
        designImg.crossOrigin = 'anonymous';
        designImg.onload = () => {
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(rot);
          ctx.translate(-cx, -cy);
          ctx.drawImage(designImg, dx, dy, dw, dh);
          ctx.restore();
          this.cdr.markForCheck();
        };
        designImg.src = design.url;
      }
    };

    if (baseUrl) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => drawBase(img);
      img.onerror = () => this.cdr.markForCheck();
      img.src = baseUrl;
    }
  }

  private update360Canvases(): void {
    const vFront = this.view360FrontRef?.nativeElement;
    const vBack = this.view360BackRef?.nativeElement;
    const vRight = this.view360RightRef?.nativeElement;
    const vLeft = this.view360LeftRef?.nativeElement;
    if (!vFront || !vBack || !vRight || !vLeft) return;
    const setSize = (el: HTMLCanvasElement) => {
      el.width = this.view360Width;
      el.height = this.view360Height;
    };
    setSize(vFront);
    setSize(vBack);
    setSize(vRight);
    setSize(vLeft);
    const w = this.view360Width;
    const h = this.view360Height;
    this.drawCompositeToSize(vFront.getContext('2d')!, this.baseFront, this.frontDesign, w, h);
    this.drawCompositeToSize(vBack.getContext('2d')!, this.baseBack, this.backDesign, w, h);
    this.drawCompositeToSize(vRight.getContext('2d')!, this.baseSide, { url: '', x: 0, y: 0, width: 0, height: 0 }, w, h);
    this.drawCompositeToSize(vLeft.getContext('2d')!, this.baseSide, { url: '', x: 0, y: 0, width: 0, height: 0 }, w, h);
  }

  private drawCompositeToSize(
    ctx: CanvasRenderingContext2D,
    baseUrl: string,
    design: DesignLayer,
    w: number,
    h: number
  ): void {
    ctx.clearRect(0, 0, w, h);
    const drawBase = (img: HTMLImageElement) => {
      ctx.drawImage(img, 0, 0, w, h);
      if (design.url) {
        const dx = design.x * w;
        const dy = design.y * h;
        const dw = design.width * w;
        const dh = design.height * h;
        const rot = (design.rotation ?? 0) * Math.PI / 180;
        const cx = dx + dw / 2;
        const cy = dy + dh / 2;
        const designImg = new Image();
        designImg.crossOrigin = 'anonymous';
        designImg.onload = () => {
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(rot);
          ctx.translate(-cx, -cy);
          ctx.drawImage(designImg, dx, dy, dw, dh);
          ctx.restore();
          this.cdr.markForCheck();
        };
        designImg.src = design.url;
      }
    };
    if (baseUrl) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => drawBase(img);
      img.onerror = () => this.cdr.markForCheck();
      img.src = baseUrl;
    }
  }

  setActiveTab(tab: 'front' | 'back'): void {
    this.activeTab = tab;
    this.designBoxSelected = false;
    this.cdr.markForCheck();
    setTimeout(() => this.drawAll(), 0);
  }

  on360SliderChange(deg: number): void {
    this.view360Angle = deg;
  }

  openPreviewModal(): void {
    this.showPreviewModal = true;
    this.cdr.markForCheck();
    setTimeout(() => this.update360Canvases(), 80);
  }

  closePreviewModal(): void {
    this.showPreviewModal = false;
    this.cdr.markForCheck();
  }

  get360Label(): string {
    const a = this.view360Angle % 360;
    if (a < 45 || a >= 315) return 'Front';
    if (a >= 45 && a < 135) return 'Right side';
    if (a >= 135 && a < 225) return 'Back';
    return 'Left side';
  }

  /** Design position/size for active tab (0–100 for UI) */
  get activeDesignX(): number { return (this.activeTab === 'front' ? this.frontDesign : this.backDesign).x * 100; }
  set activeDesignX(v: number) {
    const d = this.activeTab === 'front' ? this.frontDesign : this.backDesign;
    d.x = Math.max(0, Math.min(1, v / 100));
    this.drawAll();
  }
  get activeDesignY(): number { return (this.activeTab === 'front' ? this.frontDesign : this.backDesign).y * 100; }
  set activeDesignY(v: number) {
    const d = this.activeTab === 'front' ? this.frontDesign : this.backDesign;
    d.y = Math.max(0, Math.min(1, v / 100));
    this.drawAll();
  }
  get activeDesignWidth(): number { return (this.activeTab === 'front' ? this.frontDesign : this.backDesign).width * 100; }
  set activeDesignWidth(v: number) {
    const d = this.activeTab === 'front' ? this.frontDesign : this.backDesign;
    d.width = Math.max(0.05, Math.min(0.9, v / 100));
    this.drawAll();
  }
  get activeDesignHeight(): number { return (this.activeTab === 'front' ? this.frontDesign : this.backDesign).height * 100; }
  set activeDesignHeight(v: number) {
    const d = this.activeTab === 'front' ? this.frontDesign : this.backDesign;
    d.height = Math.max(0.05, Math.min(0.9, v / 100));
    this.drawAll();
  }

  get hasActiveDesign(): boolean {
    return (this.activeTab === 'front' ? this.frontDesign.url : this.backDesign.url).length > 0;
  }

  view360ZoomIn(): void {
    this.view360Zoom = Math.min(2, this.view360Zoom + 0.25);
    this.cdr.markForCheck();
  }
  view360ZoomOut(): void {
    this.view360Zoom = Math.max(0.5, this.view360Zoom - 0.25);
    this.cdr.markForCheck();
  }
  on360ZoomChange(percent: number): void {
    this.view360Zoom = Math.max(0.5, Math.min(2, percent / 100));
    this.cdr.markForCheck();
  }

  get activeDesign(): DesignLayer {
    return this.activeTab === 'front' ? this.frontDesign : this.backDesign;
  }

  /** Click on preview canvas: deselect and optionally place design at click. */
  onPreviewClick(event: MouseEvent): void {
    const canvas = event.target as HTMLCanvasElement;
    if (!canvas || canvas.tagName !== 'CANVAS') return;
    const d = this.activeDesign;
    this.deselectDesign();
    if (!d.url) return;
    const rect = canvas.getBoundingClientRect();
    const scaleX = this.canvasWidth / rect.width;
    const scaleY = this.canvasHeight / rect.height;
    const x = (event.clientX - rect.left) * scaleX;
    const y = (event.clientY - rect.top) * scaleY;
    const nx = x / this.canvasWidth;
    const ny = y / this.canvasHeight;
    d.x = Math.max(0, Math.min(1 - d.width, nx - d.width / 2));
    d.y = Math.max(0, Math.min(1 - d.height, ny - d.height / 2));
    this.drawAll();
    this.cdr.markForCheck();
  }

  private getOverlayRect(): DOMRect | null {
    const el = this.designOverlayRef?.nativeElement;
    if (!el) return null;
    return el.getBoundingClientRect();
  }

  private toNorm(x: number, y: number): { nx: number; ny: number } {
    const r = this.getOverlayRect();
    if (!r || r.width === 0 || r.height === 0) return { nx: 0, ny: 0 };
    return {
      nx: (x - r.left) / r.width,
      ny: (y - r.top) / r.height
    };
  }

  onDesignBoxMouseDown(event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    if (this.editMode) return;
    const d = this.activeDesign;
    if (!d.url) return;
    this.designBoxSelected = true;
    const { nx, ny } = this.toNorm(event.clientX, event.clientY);
    this.editMode = 'drag';
    this.startX = event.clientX;
    this.startY = event.clientY;
    this.startNormX = d.x;
    this.startNormY = d.y;
    this.cdr.markForCheck();
  }

  onHandleMouseDown(event: MouseEvent, kind: string): void {
    event.preventDefault();
    event.stopPropagation();
    if (this.editMode) return;
    const d = this.activeDesign;
    if (!d.url) return;
    this.designBoxSelected = true;
    const { nx, ny } = this.toNorm(event.clientX, event.clientY);
    this.startX = event.clientX;
    this.startY = event.clientY;
    this.startNormX = nx;
    this.startNormY = ny;
    this.startW = d.width;
    this.startH = d.height;
    this.startRotation = d.rotation ?? 0;
    const cx = d.x + d.width / 2;
    const cy = d.y + d.height / 2;
    this.startAngle = Math.atan2(ny - cy, nx - cx) * 180 / Math.PI;

    if (kind === 'rotate') {
      this.editMode = 'rotate';
      this.resizeHandle = null;
    } else {
      this.editMode = 'resize';
      this.resizeHandle = kind;
    }
  }

  @HostListener('document:mousemove', ['$event'])
  onDocumentMouseMove(event: MouseEvent): void {
    if (!this.editMode) return;
    const d = this.activeDesign;
    const r = this.getOverlayRect();
    if (!r || r.width === 0 || r.height === 0) return;
    const { nx, ny } = this.toNorm(event.clientX, event.clientY);
    const dx = (event.clientX - this.startX) / r.width;
    const dy = (event.clientY - this.startY) / r.height;

    if (this.editMode === 'drag') {
      d.x = Math.max(0, Math.min(1 - d.width, this.startNormX + dx));
      d.y = Math.max(0, Math.min(1 - d.height, this.startNormY + dy));
    } else if (this.editMode === 'resize' && this.resizeHandle) {
      const h = this.resizeHandle;
      const startR = this.startNormX + this.startW;
      const startB = this.startNormY + this.startH;
      const minSize = 0.05;
      let newX = d.x, newY = d.y, newW = d.width, newH = d.height;
      if (h === 'nw') {
        newX = Math.max(0, nx);
        newY = Math.max(0, ny);
        newW = Math.max(minSize, startR - newX);
        newH = Math.max(minSize, startB - newY);
      } else if (h === 'n') {
        newY = Math.max(0, ny);
        newH = Math.max(minSize, startB - newY);
      } else if (h === 'ne') {
        newY = Math.max(0, ny);
        newW = Math.max(minSize, Math.min(1 - d.x, nx - d.x));
        newH = Math.max(minSize, startB - newY);
      } else if (h === 'e') {
        newW = Math.max(minSize, Math.min(1 - d.x, nx - d.x));
      } else if (h === 'se') {
        newW = Math.max(minSize, Math.min(1 - d.x, nx - d.x));
        newH = Math.max(minSize, Math.min(1 - d.y, ny - d.y));
      } else if (h === 's') {
        newH = Math.max(minSize, Math.min(1 - d.y, ny - d.y));
      } else if (h === 'sw') {
        newX = Math.max(0, nx);
        newW = Math.max(minSize, startR - newX);
        newH = Math.max(minSize, Math.min(1 - newY, ny - d.y));
      } else if (h === 'w') {
        newX = Math.max(0, nx);
        newW = Math.max(minSize, startR - newX);
      }
      d.x = newX;
      d.y = newY;
      d.width = newW;
      d.height = newH;
    } else if (this.editMode === 'rotate') {
      const cx = d.x + d.width / 2;
      const cy = d.y + d.height / 2;
      const angle = Math.atan2(ny - cy, nx - cx) * 180 / Math.PI;
      d.rotation = this.startRotation + (angle - this.startAngle);
    }
    this.cdr.markForCheck();
  }

  @HostListener('document:mouseup', ['$event'])
  onDocumentMouseUp(): void {
    if (this.editMode) {
      this.editMode = null;
      this.resizeHandle = null;
      this.drawAll();
      this.cdr.markForCheck();
    }
  }

  deselectDesign(): void {
    this.designBoxSelected = false;
    this.cdr.markForCheck();
  }

  async onBaseTshirtFrontChange(event: Event): Promise<void> {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file || !this.slug) return;
    this.uploadProgress['baseFront'] = true;
    try {
      this.baseTshirtFrontUrl = await this.uploadImage(file, `tshirt_front_${uuidv4()}`);
      this.drawAll();
      this.toast.show('Front base uploaded', 'success');
    } catch (e) {
      this.toast.show('Upload failed', 'error');
    } finally {
      this.uploadProgress['baseFront'] = false;
      this.cdr.markForCheck();
    }
  }

  async onBaseTshirtBackChange(event: Event): Promise<void> {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file || !this.slug) return;
    this.uploadProgress['baseBack'] = true;
    try {
      this.baseTshirtBackUrl = await this.uploadImage(file, `tshirt_back_${uuidv4()}`);
      this.drawAll();
      this.toast.show('Back base uploaded', 'success');
    } catch (e) {
      this.toast.show('Upload failed', 'error');
    } finally {
      this.uploadProgress['baseBack'] = false;
      this.cdr.markForCheck();
    }
  }

  async onBaseTshirtSideChange(event: Event): Promise<void> {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file || !this.slug) return;
    this.uploadProgress['baseSide'] = true;
    try {
      this.baseTshirtSideUrl = await this.uploadImage(file, `tshirt_side_${uuidv4()}`);
      this.drawAll();
      this.toast.show('Side view uploaded', 'success');
    } catch (e) {
      this.toast.show('Upload failed', 'error');
    } finally {
      this.uploadProgress['baseSide'] = false;
      this.cdr.markForCheck();
    }
  }

  async onFrontDesignChange(event: Event): Promise<void> {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file || !this.slug) return;
    this.uploadProgress['front'] = true;
    try {
      const url = await this.uploadImage(file, `design_front_${uuidv4()}`);
      this.frontDesign = { ...this.frontDesign, url };
      this.drawAll();
      this.toast.show('Front design uploaded', 'success');
    } catch (e) {
      this.toast.show('Upload failed', 'error');
    } finally {
      this.uploadProgress['front'] = false;
      this.cdr.markForCheck();
    }
  }

  async onBackDesignChange(event: Event): Promise<void> {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file || !this.slug) return;
    this.uploadProgress['back'] = true;
    try {
      const url = await this.uploadImage(file, `design_back_${uuidv4()}`);
      this.backDesign = { ...this.backDesign, url };
      this.drawAll();
      this.toast.show('Back design uploaded', 'success');
    } catch (e) {
      this.toast.show('Upload failed', 'error');
    } finally {
      this.uploadProgress['back'] = false;
      this.cdr.markForCheck();
    }
  }

  removeBaseFront(): void {
    this.baseTshirtFrontUrl = '';
    this.drawAll();
  }
  removeBaseBack(): void {
    this.baseTshirtBackUrl = '';
    this.drawAll();
  }
  removeBaseSide(): void {
    this.baseTshirtSideUrl = '';
    this.drawAll();
  }

  removeFrontDesign(): void {
    this.frontDesign = { ...this.frontDesign, url: '' };
    this.drawAll();
  }

  removeBackDesign(): void {
    this.backDesign = { ...this.backDesign, url: '' };
    this.drawAll();
  }

  private compressImage(file: File, maxWidth: number, quality: number): Promise<Blob> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => {
        const img = new Image();
        img.src = reader.result as string;
        img.onload = () => {
          const canvas = document.createElement('canvas');
          const scale = Math.min(1, maxWidth / img.width);
          canvas.width = img.width * scale;
          canvas.height = img.height * scale;
          const ctx = canvas.getContext('2d');
          ctx?.drawImage(img, 0, 0, canvas.width, canvas.height);
          canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('compress failed'))), 'image/webp', quality);
        };
        img.onerror = reject;
      };
      reader.onerror = reject;
    });
  }

  private async uploadImage(file: File, name: string): Promise<string> {
    const blob = await this.compressImage(file, 1200, 0.88);
    const path = `stores/${this.slug}/customise/${name}.webp`;
    const storageRef = ref(this.storage, path);
    const snap = await uploadBytes(storageRef, blob);
    return getDownloadURL(snap.ref);
  }

  async loadSavedDesign(): Promise<void> {
    if (!this.slug) return;
    const docRef = doc(this.firestore, `stores/${this.slug}/settings/tshirtDesigner`);
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      const d = snap.data() as any;
      this.baseTshirtFrontUrl = d.baseTshirtFrontUrl ?? d.baseTshirtUrl ?? '';
      this.baseTshirtBackUrl = d.baseTshirtBackUrl ?? '';
      this.baseTshirtSideUrl = d.baseTshirtSideUrl ?? '';
      if (d.frontDesign) this.frontDesign = { ...this.frontDesign, ...d.frontDesign };
      if (d.backDesign) this.backDesign = { ...this.backDesign, ...d.backDesign };
      this.cdr.markForCheck();
      if (this.frontCtx || this.backCtx) this.drawAll();
    }
  }

  // ===== Customers (load + filter, POS-style but simplified) =====
  async loadCustomers(): Promise<void> {
    if (!this.slug) return;
    try {
      const customersRef = collection(this.firestore, `stores/${this.slug}/customers`);
      const snap = await getDocs(query(customersRef, limit(500)));
      this.customers = snap.docs.map(d => {
        const data = d.data() as any;
        const fullName = `${data.firstName || ''} ${data.lastName || ''}`.trim() || data.name || 'Customer';
        return {
          id: d.id,
          ...data,
          fullName,
        };
      });
    } catch (error) {
      console.error('Error loading customers for designer:', error);
    }
  }

  filterCustomers(): void {
    const searchTerm = this.customerSearch.trim().toLowerCase();
    if (!searchTerm) {
      this.filteredCustomers = [];
      this.showCustomerDropdown = false;
      this.selectedCustomer = null;
      this.designCustomerEmail = '';
      return;
    }
    this.filteredCustomers = this.customers.filter(c => {
      const fullName = (c.fullName || '').toLowerCase();
      const email = (c.email || '').toLowerCase();
      const phone = ((c.phone || '') + '').replace(/\s+/g, '').toLowerCase();
      const cleanTerm = searchTerm.replace(/\s+/g, '').toLowerCase();
      return (
        fullName.includes(searchTerm) ||
        email.includes(searchTerm) ||
        phone.includes(cleanTerm)
      );
    });
    this.showCustomerDropdown = this.filteredCustomers.length > 0;
  }

  selectCustomer(c: any): void {
    this.selectedCustomer = c;
    this.customerSearch = c.fullName;
    this.designCustomerEmail = c.email || '';
    this.showCustomerDropdown = false;
  }

  // ===== Products for base T-shirt selection =====
  async loadProductsForBase(): Promise<void> {
    if (!this.slug) return;
    try {
      const productsRef = collection(this.firestore, `stores/${this.slug}/products`);
      const activeQuery = query(productsRef, where('activeStatus', '==', true));
      const snap = await getDocs(activeQuery);
      this.productsForBase = snap.docs.map(d => ({
        id: d.id,
        ...(d.data() as any),
      }));
    } catch (error) {
      console.error('Error loading products for base:', error);
    }
  }

  filterProductsForBase(): void {
    const term = this.productSearchForBase.trim().toLowerCase();
    if (!term) {
      this.filteredProductsForBase = [];
      this.showProductDropdown = false;
      return;
    }
    this.filteredProductsForBase = this.productsForBase.filter(p => {
      const name = (p.name || '').toLowerCase();
      const sku = (p.sku || '').toLowerCase();
      return name.includes(term) || sku.includes(term);
    });
    this.showProductDropdown = this.filteredProductsForBase.length > 0;
  }

  selectProductForBase(p: any): void {
    this.selectedProductForBase = p;
    this.productSearchForBase = `${p.name || ''}${p.sku ? ' (' + p.sku + ')' : ''}`.trim();
    this.showProductDropdown = false;
  }

  get selectedProductPhotos(): string[] {
    if (!this.selectedProductForBase) return [];
    const data = this.selectedProductForBase;
    if (Array.isArray(data.photos) && data.photos.length) {
      return data.photos as string[];
    }
    if (data.photo) return [data.photo as string];
    return [];
  }

  usePhotoAsFront(url: string): void {
    this.baseTshirtFrontUrl = url;
    this.drawAll();
  }

  usePhotoAsBack(url: string): void {
    this.baseTshirtBackUrl = url;
    this.drawAll();
  }

  async saveDesign(): Promise<void> {
    if (!this.slug) return;
    if (!this.designName.trim() || !this.designCustomerEmail.trim()) {
      this.toast.show('Please enter design name and customer email.', 'error');
      return;
    }
    this.loading = true;
    try {
      const payload = {
        baseTshirtFrontUrl: this.baseTshirtFrontUrl,
        baseTshirtBackUrl: this.baseTshirtBackUrl,
        baseTshirtSideUrl: this.baseTshirtSideUrl,
        frontDesign: this.frontDesign,
        backDesign: this.backDesign,
        name: this.designName.trim(),
        customerEmail: this.designCustomerEmail.trim(),
        productId: this.selectedProductForBase?.id || null,
        productName: this.selectedProductForBase?.name || null,
        productSku: this.selectedProductForBase?.sku || null,
        createdAt: Timestamp.now(),
        updatedAt: new Date().toISOString(),
      };

      // Save as \"last used\" design in settings
      const settingsRef = doc(this.firestore, `stores/${this.slug}/settings/tshirtDesigner`);
      await setDoc(settingsRef, payload);

      // Also append to saved designs collection
      const listRef = collection(this.firestore, `stores/${this.slug}/tshirtDesigns`);
      await addDoc(listRef, payload);

      this.toast.show('Design saved', 'success');
      // Clear metadata so the form feels \"used\"
      this.designName = '';
      this.designCustomerEmail = '';
      this.customerSearch = '';
      this.selectedCustomer = null;
      this.filteredCustomers = [];

      // Clear linked product selection
      this.productSearchForBase = '';
      this.selectedProductForBase = null;
      this.filteredProductsForBase = [];

      // Reset base T-shirt images
      this.baseTshirtFrontUrl = '';
      this.baseTshirtBackUrl = '';
      this.baseTshirtSideUrl = '';

      // Reset designs so user can upload a fresh one
      this.frontDesign = { url: '', x: 0.35, y: 0.25, width: 0.3, height: 0.35, rotation: 0 };
      this.backDesign = { url: '', x: 0.35, y: 0.25, width: 0.3, height: 0.35, rotation: 0 };
      this.designBoxSelected = false;
      this.drawAll();
    } catch (e) {
      this.toast.show('Failed to save', 'error');
    } finally {
      this.loading = false;
      this.cdr.markForCheck();
    }
  }
}
