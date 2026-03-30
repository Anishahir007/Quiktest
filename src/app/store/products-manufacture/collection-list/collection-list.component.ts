import { Component, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Firestore, collection, collectionData, getDocs, doc, getDoc, collection as fsCollection } from '@angular/fire/firestore';
import { ToastService } from '../../../services/toast.service';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { DynamicTableComponent } from '../../dynamic-table/dynamic-table.component';


@Component({
  selector: 'app-collection-list',
  standalone: true,
  imports: [CommonModule, FormsModule, DynamicTableComponent],
  templateUrl: './collection-list.component.html',
  styleUrl: './collection-list.component.css'
})
export class CollectionListComponent implements OnInit {
  storeId: string = '';
  collections: any[] = [];
  loading = true;
  collectionSummary = {
    locked: { count: 0, delta: 0 },
    hidden: { count: 0, delta: 0 },
    featured: { count: 0, delta: 0 },
    topPerformer: { title: '—', productCount: 0, estimatedValue: 0 }
  };

  // 🔑 UPDATED: Columns defined to use status-chip for both visibility and lock status
  tableColumns = [
    {
      label: 'Image',
      field: 'photos',
      type: 'image',
      width: '80px'
    },
    {
      label: 'Title',
      field: 'title'
    },
    {
      label: 'Product Count',
      field: 'productCount'
    },
    { // UPDATED COLUMN: Locked Status
      label: 'Locked',
      field: 'lockedStatus', // Field name changed to hold mapped value
      type: 'status-chip', 
      options: [
        { value: 'Locked', label: 'Locked', class: 'warning' }, // Use 'warning' or a custom class
        { value: 'Unlocked', label: 'Unlocked', class: 'info' } // Use 'info' or a custom class
      ],
      width: '90px'
    },
    { // UPDATED COLUMN: Excluded Status (Visibility)
      label: 'Visibility',
      field: 'visibilityStatus', // Field name changed to hold mapped value
      type: 'status-chip', 
      options: [
        { value: 'Hidden', label: 'Hidden', class: 'danger' },
        { value: 'Visible', label: 'Visible', class: 'success' }
      ],
      width: '100px'
    }
  ];

  constructor(
    private route: ActivatedRoute,
    private firestore: Firestore,
    private toast: ToastService
  ) {}

  ngOnInit(): void {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    if (!slug) {
      alert('Invalid store ID');
      return;
    }

    this.storeId = slug;
    this.loadCollections();
  }

  async loadCollections(): Promise<void> {
    try {
      const productRef = fsCollection(this.firestore, `stores/${this.storeId}/products`);
      const productSnap = await getDocs(productRef);
      // Retrieve product data, ensuring price is accessible (using the common 'price' field)
      const allProducts = productSnap.docs.map(doc => ({ id: doc.id, ...doc.data() }));

      const collectionRef = collection(this.firestore, `stores/${this.storeId}/collections`);
      collectionData(collectionRef, { idField: 'id' }).subscribe({
        next: (collections: any[]) => {
          this.collections = collections.map(col => {
            const conditions = col.conditions || [];
            const matchType = col.matchType || 'any';
            const matchedProducts = this.filterProductsByConditions(allProducts, conditions, matchType);
            const productCount = matchedProducts.length;
            const estimatedValue = matchedProducts.reduce((sum, prod) => {
              const price = Number(prod.price ?? prod.sellingPrice ?? 0);
              return sum + (isNaN(price) ? 0 : price);
            }, 0);

            const isLocked = !!col.locked;
            const isExcluded = !!col.excluded;
            const isFeatured = this.isFeaturedCollection(col);

            return {
              ...col,
              productCount,
              estimatedValue,
              lockedStatus: isLocked ? 'Locked' : 'Unlocked',
              visibilityStatus: isExcluded ? 'Hidden' : 'Visible',
              locked: isLocked,
              excluded: isExcluded,
              isFeatured,
              lockReason: col.lockReason || ''
            };
          });

          this.computeCollectionSummary();

          this.loading = false;
        },
        error: () => {
          this.toast.show('Failed to load collections', 'error');
          this.loading = false;
        }
      });
    } catch (err) {
      this.toast.show('Error fetching products', 'error');
      this.loading = false;
    }
  }

  private computeCollectionSummary() {
    const weekAgo = this.daysAgo(7);
    let lockedCount = 0;
    let hiddenCount = 0;
    let featuredCount = 0;
    let lockedDelta = 0;
    let hiddenDelta = 0;
    let featuredDelta = 0;

    let topPerformer = { title: '—', productCount: 0, estimatedValue: 0 };

    this.collections.forEach(col => {
      const createdAt = col.createdAt?.toDate?.() || (col.createdAt ? new Date(col.createdAt) : null);
      const isRecent = !!createdAt && createdAt >= weekAgo;

      if (col.locked) {
        lockedCount++;
        if (isRecent) lockedDelta++;
      }

      if (col.excluded) {
        hiddenCount++;
        if (isRecent) hiddenDelta++;
      }

      if (col.isFeatured) {
        featuredCount++;
        if (isRecent) featuredDelta++;
      }

      if (col.estimatedValue > topPerformer.estimatedValue) {
        topPerformer = {
          title: col.title || 'Untitled collection',
          productCount: col.productCount,
          estimatedValue: col.estimatedValue
        };
      }
    });

    this.collectionSummary = {
      locked: { count: lockedCount, delta: lockedDelta },
      hidden: { count: hiddenCount, delta: hiddenDelta },
      featured: { count: featuredCount, delta: featuredDelta },
      topPerformer
    };
  }

  private isFeaturedCollection(col: any): boolean {
    const featureFlags = [
      col?.featured,
      col?.isFeatured,
      col?.highlighted,
      col?.isHighlighted,
      col?.pinned,
      col?.spotlight
    ];

    if (featureFlags.some(Boolean)) return true;

    const tags = Array.isArray(col?.tags) ? col.tags : col?.labels;
    if (Array.isArray(tags)) {
      return tags.some((tag: string) => {
        const normalized = String(tag || '').toLowerCase();
        return ['featured', 'highlighted', 'hero', 'spotlight'].includes(normalized);
      });
    }

    return false;
  }

  private daysAgo(days: number): Date {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - days);
    return d;
  }
  
  // List of fields that require simple string comparison (equals/not-equals)
  private readonly simpleStringFields = ['category', 'color', 'fabric', 'fit', 'neckline', 'sleeveType', 'pattern'];


  filterProductsByConditions(products: any[], conditions: any[], matchType: 'all' | 'any'): any[] {
    if (!conditions || conditions.length === 0) return [];

    return products.filter(prod => {
      const checks = conditions.map(cond => {
        // Use prod[cond.field] to safely access product attribute value
        const val = prod[cond.field]; 
        const condValue = cond.value;

        // 1. Tags (Array includes, case insensitive)
        if (cond.field === 'tags') {
          const condValueLower = String(condValue || '').trim().toLowerCase();
          const productTagsLower = (Array.isArray(val) ? val : []).map((t: string) => t.toLowerCase());

          return cond.operator === 'includes'
            ? productTagsLower.includes(condValueLower)
            : !productTagsLower.includes(condValueLower);
        }

        // 2. Price (Numeric comparison)
        if (cond.field === 'price') {
          // IMPORTANT: Use price/sellingPrice field as in AddCollectionComponent
          const prodPrice = parseFloat(prod.price || prod.sellingPrice); 
          const num = parseFloat(condValue);
          if (isNaN(num) || isNaN(prodPrice)) return false;
          
          if (cond.operator === '>') return prodPrice > num;
          if (cond.operator === '<') return prodPrice < num;
          if (cond.operator === '=') return prodPrice === num;
        }

        // 3. Simple String Match (Attributes)
        if (this.simpleStringFields.includes(cond.field)) {
          const prodVal = String(val || '').trim().toLowerCase();
          const checkVal = String(condValue || '').trim().toLowerCase();
          
          return cond.operator === 'equals' 
            ? prodVal === checkVal 
            : prodVal !== checkVal;
        }
        
        return false; // Condition field not recognized or value/operator mismatch
      });

      return matchType === 'all' ? checks.every(Boolean) : checks.some(Boolean);
    });
  }
}