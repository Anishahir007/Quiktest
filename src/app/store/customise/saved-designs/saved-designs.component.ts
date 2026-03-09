import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import {
  Firestore,
  collection,
  getDocs,
  query,
  orderBy,
  Timestamp,
  doc,
  getDoc,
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
   productId?: string | null;
   productName?: string | null;
   productSku?: string | null;
  // UI-only field for email entry
  customerEmail?: string;
}

@Component({
  selector: 'app-saved-designs',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './saved-designs.component.html',
  styleUrl: './saved-designs.component.css',
})
export class SavedDesignsComponent implements OnInit {
  storeId: string = '';
  loading = false;
  sendingId: string | null = null;
  designs: SavedDesignDoc[] = [];

  readonly canvasWidth = 400;
  readonly canvasHeight = 480;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private firestore: Firestore,
    private functions: Functions
  ) {}

  async ngOnInit(): Promise<void> {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    if (!slug) {
      return;
    }
    this.storeId = slug;
    await this.loadDesigns();
  }

  async loadDesigns(): Promise<void> {
    this.loading = true;
    try {
      const colRef = collection(this.firestore, `stores/${this.storeId}/tshirtDesigns`);
      const q = query(colRef, orderBy('createdAt', 'desc'));
      const snap = await getDocs(q);
      const list: SavedDesignDoc[] = [];
      snap.forEach((d) => {
        const data = d.data() as any;
        list.push({
          id: d.id,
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
          customerEmail: data.customerEmail,
        });
      });
      this.designs = list;
    } finally {
      this.loading = false;
    }
  }

  getCreatedAt(d: SavedDesignDoc): string {
    const v = d.createdAt;
    let date: Date | null = null;
    if (v instanceof Timestamp) {
      date = v.toDate();
    } else if (v instanceof Date) {
      date = v;
    }
    if (!date) return '';
    return date.toLocaleString();
  }

  getBaseForSide(d: SavedDesignDoc, side: 'front' | 'back'): string {
    if (side === 'front') {
      return d.baseTshirtFrontUrl || d.baseTshirtBackUrl || d.baseTshirtSideUrl || '';
    }
    return d.baseTshirtBackUrl || d.baseTshirtFrontUrl || d.baseTshirtSideUrl || '';
  }

  openDesign(d: SavedDesignDoc): void {
    this.router.navigate(['../saved-designs', d.id], { relativeTo: this.route });
  }

  private getDesignForSide(d: SavedDesignDoc, side: 'front' | 'back'): any {
    return side === 'front' ? d.frontDesign : d.backDesign;
  }

  async downloadPng(design: SavedDesignDoc, side: 'front' | 'back'): Promise<void> {
    const canvas = await this.renderDesignToCanvas(design, side);
    if (!canvas) return;
    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `tshirt-${side}-${design.id}.png`;
      a.click();
      URL.revokeObjectURL(url);
    }, 'image/png');
  }

  async sendDesignByEmail(design: SavedDesignDoc, side: 'front' | 'back'): Promise<void> {
    if (!this.storeId) return;
    const email = (design.customerEmail || '').trim();
    if (!email) {
      alert('Please enter customer email.');
      return;
    }
    this.sendingId = design.id + '-' + side;
    try {
      const canvas = await this.renderDesignToCanvas(design, side);
      if (!canvas) throw new Error('Failed to render design');

      const pdf = new jsPDF({
        orientation: 'p',
        unit: 'pt',
        format: 'a4',
      });

      const imgData = canvas.toDataURL('image/png');
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const margin = 40;
      const availableWidth = pageWidth - margin * 2;
      const scale = availableWidth / this.canvasWidth;
      const imgWidth = availableWidth;
      const imgHeight = this.canvasHeight * scale;
      const x = margin;
      const y = (pageHeight - imgHeight) / 2;

      pdf.text('T-Shirt Design', margin, 40);
      pdf.addImage(imgData, 'PNG', x, y, imgWidth, imgHeight);

      const pdfBlob = pdf.output('blob');
      const pdfBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => {
          const base64String = (reader.result as string).split(',')[1];
          resolve(base64String);
        };
        reader.onerror = reject;
        reader.readAsDataURL(pdfBlob);
      });

      const sendEmailFunction = httpsCallable(this.functions, 'sendInvoiceEmail');
      const result = await sendEmailFunction({
        storeId: this.storeId,
        customerEmail: email,
        subject: 'T-Shirt Design',
        body: 'Please find attached your customised T-Shirt design.',
        pdfBase64,
        fileName: `tshirt-design-${side}.pdf`,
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
      this.sendingId = null;
    }
  }

  private async renderDesignToCanvas(
    design: SavedDesignDoc,
    side: 'front' | 'back'
  ): Promise<HTMLCanvasElement | null> {
    const baseUrl = this.getBaseForSide(design, side);
    const layer = this.getDesignForSide(design, side);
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

