import { Component, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Firestore, collection, collectionData, getDocs, collection as fsCollection } from '@angular/fire/firestore';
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
            
            // Calculate Product Count
            const productCount = this.filterProductsByConditions(allProducts, conditions, matchType).length;

            // 🔑 CORE MODIFICATION: Map booleans to descriptive string values
            const isLocked = !!col.locked;
            const isExcluded = !!col.excluded;

            return {
              ...col,
              productCount,
              // Data for the Dynamic Table:
              lockedStatus: isLocked ? 'Locked' : 'Unlocked',
              visibilityStatus: isExcluded ? 'Hidden' : 'Visible',
              // Original booleans maintained if needed elsewhere
              locked: isLocked,
              excluded: isExcluded,
              lockReason: col.lockReason || ''
            };
          });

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