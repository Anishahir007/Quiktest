import { Component, OnInit, ViewChild, ElementRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import {
  Firestore,
  doc,
  getDoc,
  Timestamp,
} from '@angular/fire/firestore';
import { Functions, httpsCallable } from '@angular/fire/functions';
import jsPDF from 'jspdf';

interface SavedDesignDoc {
  id: string;
  baseTshirtFrontUrl?: string;
  baseTshirtBackUrl?: string;
  baseTshirtSideUrl?: string;
  frontDesign?: any;
  backDesign?: any;
  createdAt?: Timestamp | Date;
  name?: string;
  customerEmail?: string;
  productId?: string | null;
  productName?: string | null;
  productSku?: string | null;
}

@Component({
  selector: 'app-saved-design-detail',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './saved-design-detail.component.html',
  styleUrl: './saved-design-detail.component.css',
})
export class SavedDesignDetailComponent implements OnInit {
  @ViewChild('frontCanvas') frontCanvasRef!: ElementRef<HTMLCanvasElement>;
  @ViewChild('backCanvas') backCanvasRef!: ElementRef<HTMLCanvasElement>;

  storeId: string = '';
  designId: string = '';
  loading = false;
  sending = false;
  downloading = false;

  design: SavedDesignDoc | null = null;
  activeSide: 'front' | 'back' = 'front';
  customerEmail: string = '';

  readonly canvasWidth = 400;
  readonly canvasHeight = 480;

  constructor(
    private route: ActivatedRoute,
    private firestore: Firestore,
    private functions: Functions
  ) {}

  async ngOnInit(): Promise<void> {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    const id = this.route.snapshot.paramMap.get('id');
    if (!slug || !id) return;
    this.storeId = slug;
    this.designId = id;
    await this.loadDesign();
  }

  async loadDesign(): Promise<void> {
    this.loading = true;
    try {
      const ref = doc(this.firestore, `stores/${this.storeId}/tshirtDesigns/${this.designId}`);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        this.design = null;
        return;
      }
      const data = snap.data() as any;
      this.design = {
        id: snap.id,
        baseTshirtFrontUrl: data.baseTshirtFrontUrl,
        baseTshirtBackUrl: data.baseTshirtBackUrl,
        baseTshirtSideUrl: data.baseTshirtSideUrl,
        frontDesign: data.frontDesign,
        backDesign: data.backDesign,
        createdAt: data.createdAt,
        name: data.name,
        productId: data.productId ?? null,
        productName: data.productName ?? null,
        productSku: data.productSku ?? null,
      };
      if (data.customerEmail) {
        this.customerEmail = data.customerEmail;
      }
      setTimeout(() => this.renderBothSides(), 0);
    } finally {
      this.loading = false;
    }
  }

  getCreatedAt(): string {
    if (!this.design) return '';
    const v = this.design.createdAt;
    let date: Date | null = null;
    if (v instanceof Timestamp) {
      date = v.toDate();
    } else if (v instanceof Date) {
      date = v;
    }
    if (!date) return '';
    return date.toLocaleString();
  }

  private getBaseForSide(side: 'front' | 'back'): string {
    if (!this.design) return '';
    if (side === 'front') {
      return (
        this.design.baseTshirtFrontUrl ||
        this.design.baseTshirtBackUrl ||
        this.design.baseTshirtSideUrl ||
        ''
      );
    }
    return (
      this.design.baseTshirtBackUrl ||
      this.design.baseTshirtFrontUrl ||
      this.design.baseTshirtSideUrl ||
      ''
    );
  }

  private getLayerForSide(side: 'front' | 'back'): any {
    if (!this.design) return null;
    return side === 'front' ? this.design.frontDesign : this.design.backDesign;
  }

  async renderBothSides(): Promise<void> {
    if (!this.design) return;
    await this.renderSide('front');
    await this.renderSide('back');
  }

  async renderSide(side: 'front' | 'back'): Promise<void> {
    const canvasRef = side === 'front' ? this.frontCanvasRef : this.backCanvasRef;
    const canvas = canvasRef?.nativeElement;
    if (!canvas) return;
    canvas.width = this.canvasWidth;
    canvas.height = this.canvasHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const baseUrl = this.getBaseForSide(side);
    const layer = this.getLayerForSide(side);
    if (!baseUrl) {
      ctx.clearRect(0, 0, this.canvasWidth, this.canvasHeight);
      return;
    }

    const baseImg = new Image();
    baseImg.crossOrigin = 'anonymous';
    baseImg.onload = () => {
      ctx.clearRect(0, 0, this.canvasWidth, this.canvasHeight);
      ctx.drawImage(baseImg, 0, 0, this.canvasWidth, this.canvasHeight);
      if (!layer || !layer.url) return;
      const dImg = new Image();
      dImg.crossOrigin = 'anonymous';
      dImg.onload = () => {
        const dx = (layer.x || 0) * this.canvasWidth;
        const dy = (layer.y || 0) * this.canvasHeight;
        const dw = (layer.width || 0.3) * this.canvasWidth;
        const dh = (layer.height || 0.35) * this.canvasHeight;
        const rot = ((layer.rotation || 0) * Math.PI) / 180;
        const cx = dx + dw / 2;
        const cy = dy + dh / 2;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(rot);
        ctx.translate(-cx, -cy);
        ctx.drawImage(dImg, dx, dy, dw, dh);
        ctx.restore();
      };
      dImg.src = layer.url;
    };
    baseImg.src = baseUrl;
  }

  async downloadPdf(): Promise<void> {
    if (!this.design) return;
    this.downloading = true;
    try {
      const pdf = await this.buildPdf();
      pdf.save(`tshirt-design-${this.design.id}.pdf`);
    } finally {
      this.downloading = false;
    }
  }

  async sendByEmail(): Promise<void> {
    if (!this.design || !this.storeId) return;
    const email = this.customerEmail.trim();
    if (!email) {
      alert('Please enter customer email.');
      return;
    }
    this.sending = true;
    try {
      const pdf = await this.buildPdf();
      const blob = pdf.output('blob');
      const pdfBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => {
          const base64String = (reader.result as string).split(',')[1];
          resolve(base64String);
        };
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });

      const sendEmailFunction = httpsCallable(this.functions, 'sendInvoiceEmail');
      const result = await sendEmailFunction({
        storeId: this.storeId,
        customerEmail: email,
        subject: 'T-Shirt Design',
        body: 'Please find attached your customised T-Shirt design (front and back).',
        pdfBase64,
        fileName: `tshirt-design-${this.design.id}.pdf`,
      });

      if ((result.data as any)?.success) {
        alert(`✅ Design sent to ${email}`);
      } else {
        alert('Failed to send email. Please try again.');
      }
    } catch (e: any) {
      console.error('Error sending design email', e);
      alert(e?.message || 'Failed to send design email.');
    } finally {
      this.sending = false;
    }
  }

  private async buildPdf(): Promise<jsPDF> {
    const pdf = new jsPDF({
      orientation: 'p',
      unit: 'pt',
      format: 'a4',
    });

    const frontCanvas = await this.renderToOffscreenCanvas('front');
    const backCanvas = await this.renderToOffscreenCanvas('back');

    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const margin = 40;
    const availableWidth = pageWidth - margin * 2;
    const scale = availableWidth / this.canvasWidth;
    const imgWidth = availableWidth;
    const imgHeight = this.canvasHeight * scale;
    const x = margin;
    const y = (pageHeight - imgHeight) / 2;

    if (frontCanvas) {
      const imgData = frontCanvas.toDataURL('image/png');
      pdf.text('Front', margin, 30);
      pdf.addImage(imgData, 'PNG', x, y, imgWidth, imgHeight);
    }

    if (backCanvas) {
      if (frontCanvas) {
        pdf.addPage();
      }
      const imgDataBack = backCanvas.toDataURL('image/png');
      pdf.text('Back', margin, 30);
      pdf.addImage(imgDataBack, 'PNG', x, y, imgWidth, imgHeight);
    }

    return pdf;
  }

  private async renderToOffscreenCanvas(
    side: 'front' | 'back'
  ): Promise<HTMLCanvasElement | null> {
    const baseUrl = this.getBaseForSide(side);
    const layer = this.getLayerForSide(side);
    if (!baseUrl) return null;

    const canvas = document.createElement('canvas');
    canvas.width = this.canvasWidth;
    canvas.height = this.canvasHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    return new Promise<HTMLCanvasElement | null>((resolve) => {
      const baseImg = new Image();
      baseImg.crossOrigin = 'anonymous';
      baseImg.onload = () => {
        ctx.drawImage(baseImg, 0, 0, this.canvasWidth, this.canvasHeight);
        if (!layer || !layer.url) {
          resolve(canvas);
          return;
        }
        const dImg = new Image();
        dImg.crossOrigin = 'anonymous';
        dImg.onload = () => {
          const dx = (layer.x || 0) * this.canvasWidth;
          const dy = (layer.y || 0) * this.canvasHeight;
          const dw = (layer.width || 0.3) * this.canvasWidth;
          const dh = (layer.height || 0.35) * this.canvasHeight;
          const rot = ((layer.rotation || 0) * Math.PI) / 180;
          const cx = dx + dw / 2;
          const cy = dy + dh / 2;
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(rot);
          ctx.translate(-cx, -cy);
          ctx.drawImage(dImg, dx, dy, dw, dh);
          ctx.restore();
          resolve(canvas);
        };
        dImg.onerror = () => resolve(canvas);
        dImg.src = layer.url;
      };
      baseImg.onerror = () => resolve(null);
      baseImg.src = baseUrl;
    });
  }
}

