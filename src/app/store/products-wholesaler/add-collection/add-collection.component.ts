import { Component, OnInit, ViewEncapsulation } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Firestore, doc, getDoc, setDoc, updateDoc, collection, collectionData } from '@angular/fire/firestore';
import { Storage, ref, uploadBytes, getDownloadURL } from '@angular/fire/storage';
import { v4 as uuidv4 } from 'uuid';
import { ToastService } from '../../../services/toast.service';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

interface ProductRow {
  id: string;
  name?: string;
  sku?: string;
  photos?: string[];
}


@Component({
  selector: 'app-add-collection',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './add-collection.component.html',
  styleUrl: './add-collection.component.css',
  encapsulation: ViewEncapsulation.None,
})
export class AddCollectionComponent implements OnInit {
  storeId = '';
  collectionId: string | null = null;
  loading = false;
  isDragOver = false;
  previewUrls: string[] = [];

  collection = {
    title: '',
    description: '',
    matchType: 'any' as 'any' | 'all',
    excluded: false,
    locked: false,
    lockReason: '',
    conditions: [] as { field: string; operator: string; value: any }[],
    photos: [] as string[],
  };

  // --- UPDATED: ALL SIX ATTRIBUTES ADDED ---
  conditionFields = [
    { label: 'Tags', value: 'tags' },
    { label: 'Price', value: 'price' },
    { label: 'Category', value: 'category' },
    { label: 'Color', value: 'color' },             // ADDED
    { label: 'Fabric', value: 'fabric' },           // ADDED
    { label: 'Fit Type', value: 'fit' },            // ADDED
    { label: 'Neckline', value: 'neckline' },       // ADDED
    { label: 'Sleeve Type', value: 'sleeveType' },  // ADDED
    { label: 'Pattern', value: 'pattern' },         // ADDED
  ];

  // --- UPDATED: ALL SIX ATTRIBUTES OPERATORS ADDED ---
  operatorsMap: Record<string, string[]> = {
    tags: ['includes', 'not-includes'],
    price: ['>', '<', '='],
    category: ['equals', 'not-equals'], 
    color: ['equals', 'not-equals'],        // ADDED
    fabric: ['equals', 'not-equals'],       // ADDED
    fit: ['equals', 'not-equals'],          // ADDED
    neckline: ['equals', 'not-equals'],     // ADDED
    sleeveType: ['equals', 'not-equals'],   // ADDED
    pattern: ['equals', 'not-equals'],      // ADDED
  };

  allProducts: any[] = [];
  matchedProducts: any[] = [];

  

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private firestore: Firestore,
    private storage: Storage,
    private toast: ToastService
  ) {}

  ngOnInit(): void {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    if (!slug) return alert('Invalid store ID');
    this.storeId = slug;

    this.collectionId = this.route.snapshot.paramMap.get('id');
    if (this.collectionId) this.loadCollection(this.collectionId);

    this.loadProducts();
  }

  async loadCollection(id: string) {
    this.loading = true;
    const docRef = doc(this.firestore, `stores/${this.storeId}/collections/${id}`);
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      const data = snap.data() as any;
      this.collection = {
        title: data.title || '',
        description: data.description || '',
        matchType: data.matchType || 'any',
        excluded: !!data.excluded, // Ensure boolean for excluded
        locked: !!data.locked,     // Ensure boolean for locked
        lockReason: data.lockReason || '',
        conditions: data.conditions || [],
        photos: data.photos || []
      };
      this.previewUrls = [...(this.collection.photos || [])];
      this.updateMatchedProducts();
    }
    this.loading = false;
  }

  loadProducts() {
    const productRef = collection(this.firestore, `stores/${this.storeId}/products`);
    // Note: Using collectionData to get real-time updates.
    const sub = collectionData(productRef, { idField: 'id' }).subscribe((products: any[]) => {
      this.allProducts = products;
      this.updateMatchedProducts();
    });
    // In a production app, you'd want to unsubscribe in ngOnDestroy.
    // (A complete implementation would add this.subs.push(sub) and manage it in ngOnDestroy.)
  }

  addCondition() {
    // Default to the first condition field
    this.collection.conditions.push({ field: this.conditionFields[0].value, operator: this.operatorsMap[this.conditionFields[0].value][0], value: '' });
    this.updateMatchedProducts();
  }

  removeCondition(index: number) {
    this.collection.conditions.splice(index, 1);
    this.updateMatchedProducts();
  }

  onConditionChange(condition: { field: string; operator: string; value: any }) {
    // Reset operator when field changes, setting it to the first available operator
    if (!this.operatorsMap[condition.field].includes(condition.operator)) {
      condition.operator = this.operatorsMap[condition.field][0];
    }
    this.updateMatchedProducts();
  }

  updateMatchedProducts() {
    const { conditions, matchType } = this.collection;

    if (conditions.length === 0) {
      this.matchedProducts = [];
      return;
    }

    // List of fields that require simple string comparison (equals/not-equals)
    const simpleStringFields = ['color', 'fabric', 'category', 'fit', 'neckline', 'sleeveType', 'pattern'];

    this.matchedProducts = this.allProducts.filter((prod) => {
      const checks = conditions.map((cond) => {
        // Use prod[cond.field] to safely access nested properties if needed, but here product attributes are usually root level
        const val = prod[cond.field]; 
        const condValue = cond.value;

        // 1. Tags (Array includes)
        if (cond.field === 'tags') {
          // Assuming tags are stored as an array of strings
          const condValueLower = String(condValue || '').trim().toLowerCase();
          // Ensure 'val' is treated as an array of strings
          const productTagsLower = (Array.isArray(val) ? val : []).map((t: string) => t.toLowerCase());

          return cond.operator === 'includes'
            ? productTagsLower.includes(condValueLower)
            : !productTagsLower.includes(condValueLower);
        }

        // 2. Price (Numeric comparison)
        if (cond.field === 'price') {
          // Use 'price' or 'sellingPrice' depending on which field holds the selling price
          const prodPrice = parseFloat(prod.price || prod.sellingPrice); 
          const num = parseFloat(condValue);
          if (isNaN(num) || isNaN(prodPrice)) return false;
          
          if (cond.operator === '>') return prodPrice > num;
          if (cond.operator === '<') return prodPrice < num;
          if (cond.operator === '=') return prodPrice === num;
        }

        // 3. Simple String Match (Attributes)
        if (simpleStringFields.includes(cond.field)) {
          const prodVal = String(val || '').trim().toLowerCase();
          const checkVal = String(condValue || '').trim().toLowerCase();
          
          return cond.operator === 'equals' 
            ? prodVal === checkVal 
            : prodVal !== checkVal;
        }

        return false;
      });

      return matchType === 'all' ? checks.every(Boolean) : checks.some(Boolean);
    });
  }

  async handleImageUpload(event: any) {
    const file = event.target.files?.[0];
    if (!file) return;
    const url = await this.uploadImage(file);
    this.collection.photos = [url];
    this.previewUrls = [url];
  }

  async onDrop(event: DragEvent) {
    event.preventDefault();
    this.isDragOver = false;

    const file = event.dataTransfer?.files?.[0];
    if (!file || !file.type.startsWith('image/')) return;

    const url = await this.uploadImage(file);
    this.collection.photos = [url];
    this.previewUrls = [url];
  }

  onDragOver(event: DragEvent) {
    event.preventDefault();
    this.isDragOver = true;
  }

  onDragLeave(event: DragEvent) {
    event.preventDefault();
    this.isDragOver = false;
  }

  removePreview() {
    this.previewUrls = [];
    this.collection.photos = [];
  }

  async uploadImage(file: File): Promise<string> {
    const compressed = await this.compressImage(file, 800, 0.7);
    const filePath = `stores/${this.storeId}/collections/${uuidv4()}/image.webp`;
    const storageRef = ref(this.storage, filePath);
    const snapshot = await uploadBytes(storageRef, compressed);
    return await getDownloadURL(snapshot.ref);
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
          const scale = Math.min(1, maxWidth / img.width);
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);

          const ctx = canvas.getContext('2d');
          ctx?.drawImage(img, 0, 0, canvas.width, canvas.height);

          canvas.toBlob(
            (blob) => (blob ? resolve(blob) : reject('Compression failed')),
            'image/webp',
            quality
          );
        };

        img.onerror = reject;
      };

      reader.onerror = reject;
    });
  }

  async saveCollection() {
    if (!this.collection.title.trim()) {
      this.toast.show('Collection title is required', 'error');
      return;
    }

    this.loading = true;
    const id = this.collectionId || uuidv4();
    const docRef = doc(this.firestore, `stores/${this.storeId}/collections/${id}`);

    try {
      
      const payload = { 
          ...this.collection,
          // Ensure explicit booleans are saved correctly from the form inputs
          excluded: !!this.collection.excluded, 
          locked: !!this.collection.locked
      };
      
      await (this.collectionId ? updateDoc(docRef, payload) : setDoc(docRef, payload));

      this.toast.show(this.collectionId ? 'Collection updated' : 'Collection added', 'success');
      this.router.navigate([`/stores/${this.storeId}/products/collections`]);
    } catch (err) {
      console.error(err);
      this.toast.show('Error saving collection', 'error');
    } finally {
      this.loading = false;
    }
  }

  onResultClick(r: ProductRow) {
    if (!r?.id) return;
    const url = `/stores/${this.storeId}/products/edit/${r.id}`
    this.router.navigateByUrl(url);
  }
}