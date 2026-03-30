import { Component, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Firestore, collectionData, collection, getDocs, doc, getDoc } from '@angular/fire/firestore';
import { ToastService } from '../../../services/toast.service';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { DynamicTableComponent } from '../../dynamic-table/dynamic-table.component';
@Component({
  selector: 'app-category-list',
  standalone: true,
  imports: [CommonModule,FormsModule, DynamicTableComponent],
  templateUrl: './category-list.component.html',
  styleUrls: ['./category-list.component.css']
})
export class CategoryListComponent implements OnInit {

  storeId: string = '';
  categories: any[] = [];
  loading: boolean = true;
  categorySummary = {
    total: { count: 0, delta: 0 },
    active: { count: 0, delta: 0 },
    inactive: { count: 0, delta: 0 },
    topCategory: { name: '—', orders: 0 }
  };

  tableColumns = [
    {
      label: 'Image',
      field: 'photos',
      type: 'image',
      width: '80px'
    },
    {
      label: 'Name',
      field: 'name'
    },
    {
      label: 'Description',
      field: 'description'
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
    this.loadCategories();
  }

  loadCategories(): void {
    this.loading = true;
    const categoryRef = collection(this.firestore, `stores/${this.storeId}/category`);
    collectionData(categoryRef, { idField: 'id' }).subscribe({
      next: (data) => {
        this.categories = data;
        this.computeCategorySummary();
        this.loading = false;
      },
      error: () => {
        this.toast.show('Failed to load categories', 'error');
        this.loading = false;
      }
    });
  }

  private async computeCategorySummary() {
    const total = this.categories.length;
    const weekAgo = this.daysAgo(7);
    let totalDelta = 0;
    let active = 0;
    let inactive = 0;
    let activeDelta = 0;
    let inactiveDelta = 0;

    this.categories.forEach(cat => {
      const status = (cat.status || 'active').toLowerCase();
      const isActive = status !== 'inactive';
      const createdAt = cat.createdAt?.toDate?.() || (cat.createdAt ? new Date(cat.createdAt) : null);
      const isRecent = !!createdAt && createdAt >= weekAgo;

      if (isActive) {
        active++;
        if (isRecent) activeDelta++;
      } else {
        inactive++;
        if (isRecent) inactiveDelta++;
      }

      if (isRecent) totalDelta++;
    });

    const topCategory = await this.fetchTopSellingCategory();

    this.categorySummary = {
      total: { count: total, delta: totalDelta },
      active: { count: active, delta: activeDelta },
      inactive: { count: inactive, delta: inactiveDelta },
      topCategory
    };
  }

  private async fetchTopSellingCategory(): Promise<{ name: string; orders: number }> {
    try {
      const ordersSnap = await getDocs(collection(this.firestore, `stores/${this.storeId}/orders`));
      const categoryCount: Record<string, number> = {};
      const missingCategoryItems: { productId?: string }[] = [];
      const categoryMapFromProducts = new Map<string, string>();

      ordersSnap.forEach((docSnap) => {
        const order = docSnap.data() as Record<string, any>;
        const items = order?.['items'] as any[];
        if (!Array.isArray(items)) return;

        items.forEach((item: any) => {
          const category = (item?.category || '').trim();
          if (category) {
            categoryCount[category] = (categoryCount[category] || 0) + 1;
          } else if (item?.productId) {
            missingCategoryItems.push({ productId: item.productId });
          } else {
            categoryCount['Uncategorized'] = (categoryCount['Uncategorized'] || 0) + 1;
          }
        });
      });

      if (missingCategoryItems.length) {
        for (const { productId } of missingCategoryItems) {
          if (!productId || categoryMapFromProducts.has(productId)) continue;
          try {
            const productRef = doc(this.firestore, `stores/${this.storeId}/products/${productId}`);
            const productSnap = await getDoc(productRef);
            const catName = productSnap.exists()
              ? (productSnap.data()?.['category'] || '').trim()
              : '';
            categoryMapFromProducts.set(productId, catName || 'Uncategorized');
          } catch (error) {
            console.warn('Failed to fetch product for category summary', error);
            categoryMapFromProducts.set(productId, 'Uncategorized');
          }
        }

        missingCategoryItems.forEach(({ productId }) => {
          const resolved = (productId && categoryMapFromProducts.get(productId)) || 'Uncategorized';
          categoryCount[resolved] = (categoryCount[resolved] || 0) + 1;
        });
      }

      const topEntry = Object.entries(categoryCount)
        .sort((a, b) => b[1] - a[1])[0];

      if (!topEntry) {
        return { name: 'No orders yet', orders: 0 };
      }
      return { name: topEntry[0], orders: topEntry[1] };
    } catch (error) {
      console.error('Failed to compute top selling category', error);
      return { name: 'Not available', orders: 0 };
    }
  }

  private daysAgo(days: number): Date {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - days);
    return d;
  }

}
