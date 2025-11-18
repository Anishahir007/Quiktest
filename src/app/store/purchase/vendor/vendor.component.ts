import { Component, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Firestore, collection, collectionData } from '@angular/fire/firestore';
import { ToastService } from '../../../services/toast.service';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { DynamicTableComponent } from '../../dynamic-table/dynamic-table.component';

@Component({
  selector: 'app-vendor',
  standalone: true,
  imports: [CommonModule, FormsModule, DynamicTableComponent],
  templateUrl: './vendor.component.html',
  styleUrl: './vendor.component.css'
})
export class VendorComponent implements OnInit {
  storeId: string = '';
  vendors: any[] = [];
  loading: boolean = true;

  // Keep columns simple to match your DynamicTable API (uses built-in 'image' type like Category list)
  tableColumns = [
    {
      label: 'Logo',
      field: 'photos',
      type: 'image',
      width: '80px'
    },
    {
      label: 'Vendor',
      field: 'name'
    },
    {
      label: 'Contact',
      // show primary phone/email in one col if your table supports only a single field:
      // we'll prefer phone, fallback email (pre-flattened before passing to table)
      field: 'contact' // we will compute this in load
    },
    {
      label: 'City',
      field: 'city'
    },
    {
      label: 'State',
      field: 'state'
    },
    {
      label: 'GSTIN',
      field: 'gstin'
    },
    {
      label: 'Status',
      field: 'status'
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
    this.loadVendors();
  }

  loadVendors(): void {
    this.loading = true;
    const vendorRef = collection(this.firestore, `stores/${this.storeId}/vendors`);
    collectionData(vendorRef, { idField: 'id' }).subscribe({
      next: (data: any[]) => {
        // Pre-shape a 'contact' field for the table (phone first, else email)
        this.vendors = (data || []).map(v => ({
          ...v,
          contact: v.phone ? v.phone : (v.email || '')
        }));
        this.loading = false;
      },
      error: () => {
        this.toast.show('Failed to load vendors', 'error');
        this.loading = false;
      }
    });
  }
}
