import { Component, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Firestore, collection, getDocs } from '@angular/fire/firestore';
import { CommonModule } from '@angular/common';
import { DynamicTableComponent } from '../../dynamic-table/dynamic-table.component';
import { RouterLink } from '@angular/router';

type ProductRow = {
  id: string;
  name?: string;
  sku?: string;
  category?: string;
  locationName?: string;
  floorName?: string;
  roomName?: string;
  rack?: string;
  row?: string;
  photos?: string[];
  inventoryStatusText?: string;
  totalInventory?: number;
};

@Component({
  selector: 'app-rack-row-position',
  standalone: true,
  imports: [CommonModule, DynamicTableComponent, RouterLink],
  templateUrl: './rack-row-position.component.html',
  styleUrls: ['./rack-row-position.component.css']
})
export class RackRowPositionComponent implements OnInit {
  storeId = '';
  products: ProductRow[] = [];
  allProducts: ProductRow[] = [];
  loading = true;
  readonly LOW_STOCK_THRESHOLD = 10;

  locationsMap: Map<string, { name: string }> = new Map();

  tableColumns = [
    { field: 'photos', label: 'Image' },
    { field: 'name', label: 'Name' },
    { field: 'sku', label: 'SKU' },
    { field: 'category', label: 'Category' },
    { field: 'locationName', label: 'Location' },
    { field: 'floorName', label: 'Floor' },
    { field: 'roomName', label: 'Room' },
    { field: 'rack', label: 'Rack' },
    { field: 'row', label: 'Row' },
    { field: 'inventoryStatusText', label: 'Stock Status' }
  ];

  productFilters: {
    field: string;
    label: string;
    type: 'select' | 'text';
    options?: string[];
  }[] = [];

  rowRouteBase = '';
  addProductRoute = '';

  constructor(
    private route: ActivatedRoute,
    private firestore: Firestore
  ) {}

  ngOnInit(): void {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    if (!slug) {
      return;
    }
    this.storeId = slug;
    this.rowRouteBase = `/stores/${this.storeId}/products/edit`;
    this.addProductRoute = `/stores/${this.storeId}/products/add`;
    this.loadLocations().then(() => this.loadProducts());
  }

  async loadLocations(): Promise<void> {
    try {
      const snap = await getDocs(collection(this.firestore, 'stores', this.storeId, 'locations'));
      const map = new Map<string, { name: string }>();
      snap.docs.forEach((d) => {
        const data = d.data() as { name?: string };
        map.set(d.id, { name: (data.name || '').trim() || d.id });
      });
      this.locationsMap = map;
    } catch (e) {
      console.error('Failed to load locations', e);
      this.locationsMap = new Map();
    }
  }

  async loadProducts(): Promise<void> {
    try {
      this.loading = true;
      const productSnap = await getDocs(
        collection(this.firestore, 'stores', this.storeId, 'products')
      );
      this.allProducts = productSnap.docs.map((docSnap) => {
        const data: any = docSnap.data();
        const totalInventory = Number(data.totalInventory) || 0;
        let inventoryStatusText: string;
        if (totalInventory === 0) {
          inventoryStatusText = `CRITICAL (${totalInventory})`;
        } else if (totalInventory < this.LOW_STOCK_THRESHOLD) {
          inventoryStatusText = `LOW (${totalInventory})`;
        } else {
          inventoryStatusText = `OK (${totalInventory})`;
        }
        const loc = data.locationId ? this.locationsMap.get(data.locationId) : undefined;
        return {
          id: docSnap.id,
          name: data.name,
          sku: data.sku,
          category: data.category,
          locationName: loc?.name ?? (data.locationId || ''),
          floorName: data.floorName || '',
          roomName: data.roomName || '',
          rack: data.rack || '',
          row: data.row || '',
          photos: Array.isArray(data.photos) ? data.photos : [],
          inventoryStatusText,
          totalInventory
        } as ProductRow;
      });
      this.products = [...this.allProducts];
      this.buildFilters();
    } catch (err) {
      console.error('Failed to load products for rack/row', err);
    } finally {
      this.loading = false;
    }
  }

  private buildFilters(): void {
    const racks = [...new Set(this.allProducts.map((p) => p.rack).filter(Boolean))] as string[];
    const rows = [...new Set(this.allProducts.map((p) => p.row).filter(Boolean))] as string[];
    racks.sort();
    rows.sort();
    this.productFilters = [
      { field: 'rack', label: 'Rack', type: 'select', options: racks },
      { field: 'row', label: 'Row', type: 'select', options: rows }
    ];
  }
}
