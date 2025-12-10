import { Component, OnInit } from '@angular/core';
import { Firestore, collectionData, collection } from '@angular/fire/firestore';
import { Observable } from 'rxjs';
import { DynamicTableComponent } from '../dynamic-table/dynamic-table.component';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';

@Component({
  selector: 'app-store-list',
  standalone: true,
  imports: [CommonModule, DynamicTableComponent, RouterModule],
  templateUrl: './store-list.component.html',
})
export class StoreListComponent implements OnInit {
  storeData: any[] = [];
  columns = [
    { field: 'name', label: 'Store Name', sortable: true, searchable: true },
    { field: 'type', label: 'Store Type', sortable: true, searchable: true },
    { field: 'email', label: 'Email', sortable: true, searchable: true },
    { field: 'subscriptionPlan', label: 'Plan', sortable: true, searchable: true },
    { field: 'createdAt', label: 'Created Date', sortable: true, searchable: false, format: 'date' },
    { field: 'status', label: 'Status', sortable: true, searchable: true }
  ];

  filters = [
    {
      field: 'status',
      label: 'Status',
      type: 'select' as const,
      options: ['active', 'inactive']
    },
    {
      field: 'type',
      label: 'Store Type',
      type: 'select' as const,
      options: ['Manufacturer', 'Wholesaler', 'Retailer']
    },
    {
      field: 'createdAt',
      label: 'Created Date',
      type: 'dateRange' as const
    }
  ];

  constructor(private firestore: Firestore) {}

  ngOnInit(): void {
    const storeRef = collection(this.firestore, 'stores');
    collectionData(storeRef, { idField: 'id' }).subscribe((stores) => {
      this.storeData = stores.map((store: any) => {
        return {
          ...store,
          createdAt: store.createdAt?.toDate().toLocaleDateString('en-IN', {
            year: 'numeric',
            month: 'short',
            day: 'numeric'
          }) || '-'
        };
      });
    });
  }


  handleBulkDelete(selectedStores: any[]) {
    console.log('Bulk delete:', selectedStores);
    // Implement delete logic or confirmation dialog
  }

  onRowClick(row: any) {
    console.log('Clicked row:', row);
    // Navigate or open modal if needed
  }
}
