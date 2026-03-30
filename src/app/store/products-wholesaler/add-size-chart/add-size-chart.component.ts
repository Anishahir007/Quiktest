import { Component, OnInit, ViewEncapsulation } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Firestore, doc, setDoc, updateDoc, getDoc } from '@angular/fire/firestore';
import { Storage, ref, uploadBytes, getDownloadURL } from '@angular/fire/storage';
import { v4 as uuidv4 } from 'uuid';
import { ToastService } from '../../../services/toast.service';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-add-size-chart',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './add-size-chart.component.html',
  styleUrl: './add-size-chart.component.css',
  encapsulation: ViewEncapsulation.None
})
export class AddSizeChartComponent implements OnInit {
  storeId: string = '';
  sizeChartId: string | null = null;
  loading: boolean = false;

  sizeChart = {
    name: '',
    sizes: [] as string[],
    image: '',
    hideNeckline: false,
    hideSleeveType: false,
    hideFitType: false
  };

  previewUrl: string = '';
  imageFile: File | null = null;
  isDragOver = false;

  // Common size options for quick selection
  commonSizes = ['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', '4XL', '5XL', '6XL'];
  customSizeInput = '';

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private firestore: Firestore,
    private storage: Storage,
    private toast: ToastService
  ) {}

  ngOnInit(): void {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    if (!slug) {
      alert('Invalid store ID');
      return;
    }
    this.storeId = slug;

    this.route.paramMap.subscribe(params => {
      const id = params.get('id');
      if (id) {
        this.sizeChartId = id;
        this.loadSizeChart(id);
      }
    });
  }

  async loadSizeChart(id: string) {
    this.loading = true;
    const docRef = doc(this.firestore, `stores/${this.storeId}/sizeCharts/${id}`);
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      const data = snap.data() as any;
      this.sizeChart = {
        name: data.name || '',
        sizes: Array.isArray(data.sizes) ? data.sizes : [],
        image: data.image || '',
        hideNeckline: data.hideNeckline ?? false,
        hideSleeveType: data.hideSleeveType ?? false,
        hideFitType: data.hideFitType ?? false
      };
      this.previewUrl = this.sizeChart.image;
    }
    this.loading = false;
  }

  async handleImageUpload(event: any) {
    const file = event.target.files?.[0];
    if (!file) return;
  
    this.imageFile = file;
    const compressedBlob = await this.compressImage(file, 1200, 0.8);
    const filePath = `stores/${this.storeId}/sizeCharts/${uuidv4()}.webp`;
    const storageRef = ref(this.storage, filePath);
  
    const snapshot = await uploadBytes(storageRef, compressedBlob);
    const url = await getDownloadURL(snapshot.ref);
  
    this.sizeChart.image = url;
    this.previewUrl = url;
  }
  
  async onDrop(event: DragEvent) {
    event.preventDefault();
    this.isDragOver = false;
  
    const file = event.dataTransfer?.files?.[0];
    if (!file || !file.type.startsWith('image/')) return;
  
    this.imageFile = file;
    const compressedBlob = await this.compressImage(file, 1200, 0.8);
    const filePath = `stores/${this.storeId}/sizeCharts/${uuidv4()}.webp`;
    const storageRef = ref(this.storage, filePath);
  
    const snapshot = await uploadBytes(storageRef, compressedBlob);
    const url = await getDownloadURL(snapshot.ref);
  
    this.sizeChart.image = url;
    this.previewUrl = url;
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
          const scaleFactor = maxWidth / img.width;
          canvas.width = maxWidth;
          canvas.height = img.height * scaleFactor;

          const ctx = canvas.getContext('2d');
          ctx?.drawImage(img, 0, 0, canvas.width, canvas.height);

          canvas.toBlob((blob) => {
            if (blob) {
              resolve(blob);
            } else {
              reject(new Error('Compression failed.'));
            }
          }, 'image/webp', quality);
        };

        img.onerror = reject;
      };

      reader.onerror = reject;
    });
  }

  removePreview() {
    this.sizeChart.image = '';
    this.previewUrl = '';
    this.imageFile = null;
  }

  onDragOver(event: DragEvent) {
    event.preventDefault();
    this.isDragOver = true;
  }

  onDragLeave(event: DragEvent) {
    event.preventDefault();
    this.isDragOver = false;
  }

  toggleSize(size: string) {
    const index = this.sizeChart.sizes.indexOf(size);
    if (index >= 0) {
      this.sizeChart.sizes.splice(index, 1);
    } else {
      this.sizeChart.sizes.push(size);
    }
    // Sort sizes
    this.sizeChart.sizes.sort();
  }

  addCustomSize() {
    const size = this.customSizeInput.trim().toUpperCase();
    if (size && !this.sizeChart.sizes.includes(size)) {
      this.sizeChart.sizes.push(size);
      this.sizeChart.sizes.sort();
      this.customSizeInput = '';
    }
  }

  removeSize(size: string) {
    const index = this.sizeChart.sizes.indexOf(size);
    if (index >= 0) {
      this.sizeChart.sizes.splice(index, 1);
    }
  }

  async saveSizeChart() {
    if (!this.sizeChart.name.trim()) {
      this.toast.show('Size chart name is required', 'error');
      return;
    }

    if (this.sizeChart.sizes.length === 0) {
      this.toast.show('Please add at least one size', 'error');
      return;
    }

    this.loading = true;

    try {
      const refPath = `stores/${this.storeId}/sizeCharts`;
      const id = this.sizeChartId || uuidv4();
      const docRef = doc(this.firestore, `${refPath}/${id}`);

      const payload = {
        name: this.sizeChart.name.trim(),
        sizes: this.sizeChart.sizes,
        image: this.sizeChart.image || '',
        hideNeckline: this.sizeChart.hideNeckline,
        hideSleeveType: this.sizeChart.hideSleeveType,
        hideFitType: this.sizeChart.hideFitType,
        updatedAt: new Date()
      };

      if (this.sizeChartId) {
        await updateDoc(docRef, payload);
        this.toast.show('Size chart updated successfully', 'success');
      } else {
        await setDoc(docRef, {
          ...payload,
          createdAt: new Date()
        });
        this.toast.show('Size chart added successfully', 'success');
      }

      this.router.navigate([`/stores/${this.storeId}/products/size-charts`]);
    } catch (error) {
      console.error('Error saving size chart:', error);
      this.toast.show('Error saving size chart', 'error');
    }

    this.loading = false;
  }
}


