import { Component, OnInit, ViewEncapsulation } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Firestore, doc, setDoc, updateDoc, getDoc, collection, getDocs } from '@angular/fire/firestore';
import { Storage, ref, uploadBytes, getDownloadURL } from '@angular/fire/storage';
import { v4 as uuidv4 } from 'uuid';
import { ToastService } from '../../../services/toast.service';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-add-category',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './add-category.component.html',
  styleUrl: './add-category.component.css',
  encapsulation: ViewEncapsulation.None
})
export class AddCategoryComponent implements OnInit {
  storeId: string = '';
  categoryId: string | null = null;
  loading: boolean = false;

  category = {
    name: '',
    description: '',
    photos: [] as string[],
    priority: 0,
    activeStatus: true,
    /** Business locations where this category is visible. Default: main only. */
    businessLocationIds: [] as string[],
  };

  locations: { id: string; name: string; isDefault?: boolean }[] = [];

  previewUrls: string[] = [];
  imageFiles: File[] = [];

  isDragOver = false;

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
        this.categoryId = id;
        this.loadCategory(id);
      }
    });
    this.loadLocations();
  }

  private async loadLocations(): Promise<void> {
    try {
      const snap = await getDocs(collection(this.firestore, `stores/${this.storeId}/locations`));
      this.locations = snap.docs.map(d => {
        const data = d.data() as { name?: string; isDefault?: boolean };
        return { id: d.id, name: (data.name || '').trim() || d.id, isDefault: !!data.isDefault };
      });
      // Branch-only; main store is always included implicitly. Default: no branches.
      if (!Array.isArray(this.category.businessLocationIds)) this.category.businessLocationIds = [];
    } catch (e) {
      console.error('Failed to load locations', e);
      this.locations = [];
    }
  }

  async loadCategory(id: string) {
    this.loading = true;
    const docRef = doc(this.firestore, `stores/${this.storeId}/category/${id}`);
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      const data = snap.data() as any;
      this.category = {
        name: data.name || '',
        description: data.description || '',
        photos: data.photos || [],
        priority: Number(data.priority) || 0,
        activeStatus: data.activeStatus ?? true,
        // Branch-only. If old data had main/default location stored, drop it.
        businessLocationIds: Array.isArray(data.businessLocationIds)
          ? data.businessLocationIds.filter((id: string) => !this.locations.some(l => l.isDefault && l.id === id))
          : [],
      };
      this.previewUrls = [...(this.category.photos || [])];
    }
    this.loading = false;
  }

  async handleImageUpload(event: any) {
    const file = event.target.files?.[0];
    if (!file) return;
  
    const compressedBlob = await this.compressImage(file, 800, 0.7);
    const filePath = `stores/${this.storeId}/categories/${uuidv4()}/image_0.webp`;
    const storageRef = ref(this.storage, filePath);
  
    const snapshot = await uploadBytes(storageRef, compressedBlob);
    const url = await getDownloadURL(snapshot.ref);
  
    this.category.photos = [url];
    this.previewUrls = [url];
  }
  
  async onDrop(event: DragEvent) {
    event.preventDefault();
    this.isDragOver = false;
  
    const file = event.dataTransfer?.files?.[0];
    if (!file || !file.type.startsWith('image/')) return;
  
    const compressedBlob = await this.compressImage(file, 800, 0.7);
    const filePath = `stores/${this.storeId}/categories/${uuidv4()}/image_0.webp`;
    const storageRef = ref(this.storage, filePath);
  
    const snapshot = await uploadBytes(storageRef, compressedBlob);
    const url = await getDownloadURL(snapshot.ref);
  
    this.category.photos = [url];
    this.previewUrls = [url];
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
    this.category.photos = [];
    this.previewUrls = [];
  }

  isCategoryLocationSelected(locId: string): boolean {
    const ids = this.category.businessLocationIds;
    return Array.isArray(ids) && ids.includes(locId);
  }

  toggleCategoryLocation(locId: string, checked: boolean): void {
    const ids = Array.isArray(this.category.businessLocationIds) ? [...this.category.businessLocationIds] : [];
    if (checked) {
      if (!ids.includes(locId)) ids.push(locId);
    } else {
      this.category.businessLocationIds = ids.filter(id => id !== locId);
      return;
    }
    this.category.businessLocationIds = ids;
  }

  onDragOver(event: DragEvent) {
    event.preventDefault();
    this.isDragOver = true;
  }

  onDragLeave(event: DragEvent) {
    event.preventDefault();
    this.isDragOver = false;
  }

  async saveCategory() {
    if (!this.category.name.trim()) {
      this.toast.show('Category name is required', 'error');
      return;
    }
    // Ensure priority is a valid number, default to 0
    this.category.priority = Number(this.category.priority) || 0;

    this.loading = true;

    try {
      const refPath = `stores/${this.storeId}/category`;
      const id = this.categoryId || uuidv4();
      const docRef = doc(this.firestore, `${refPath}/${id}`);

      const payload = {
        name: this.category.name,
        description: this.category.description,
        photos: this.category.photos || [],
        priority: this.category.priority,
        activeStatus: this.category.activeStatus,
        businessLocationIds: Array.isArray(this.category.businessLocationIds) ? this.category.businessLocationIds : [],
      };

      if (this.categoryId) {
        await updateDoc(docRef, payload);
        this.toast.show('Category updated successfully', 'success');
      } else {
        await setDoc(docRef, payload);
        this.toast.show('Category added successfully', 'success');
      }

      this.router.navigate([`/stores/${this.storeId}/products/categories`]);
    } catch (error) {
      this.toast.show('Error saving category', 'error');
    }

    this.loading = false;
  }
}