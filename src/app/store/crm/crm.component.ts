import { Component, OnInit } from '@angular/core';
import { 
  collection, 
  getDocs, 
  getFirestore, 
  query, 
  where 
} from '@angular/fire/firestore'; 
import { Router } from '@angular/router';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DynamicTableComponent } from '../dynamic-table/dynamic-table.component';
import { AuthService } from '../../services/auth.service'; 

@Component({
  selector: 'app-crm',
  standalone: true,
  imports: [FormsModule, CommonModule, DynamicTableComponent],
  templateUrl: './crm.component.html',
  styleUrl: './crm.component.css'
})
export class CrmComponent implements OnInit {
  storeId!: string;
  customers: any[] = [];
  loading = true;
  
  userRole: string | null = null; // 👈 Track user role
  currentUserId: string | null = null; // 👈 Track user ID

  customerFilters: {
    field: string;
    label: string;
    type: 'select' | 'text' | 'dateRange';
    options?: string[];
  }[] = [];

  tableColumns = [
    { field: 'fullName', label: 'Name' },
    { field: 'phone', label: 'Phone' },
    { field: 'email', label: 'Email' },
    { field: 'city', label: 'City' },
    { field: 'state', label: 'State' },
    { field: 'source', label: 'Source' }, 
    { field: 'createdAt', label: 'Joined', type: 'date' }
  ];

  constructor(
    private router: Router, 
    private authSvc: AuthService // 👈 Inject AuthService
  ) {}

  async ngOnInit(): Promise<void> {
    const pathParts = location.pathname.split('/');
    this.storeId = pathParts.includes('stores') ? pathParts[pathParts.indexOf('stores') + 1] : '';
    
    if (!this.storeId) {
      alert('Invalid store ID');
      return;
    }

    // 1. Load user role and ID before loading customers
    await this.loadUserContext();
    
    this.loadCustomers();
  }

  async loadUserContext(): Promise<void> {
    this.userRole = await this.authSvc.getCurrentUserRole();
    this.currentUserId = await this.authSvc.getCurrentUserId();

  }

  async loadCustomers() {
    this.loading = true;
    try {
      const db = getFirestore();
      const customerCollectionRef = collection(db, 'stores', this.storeId, 'customers');
      
      let customersQuery: any;

      if (this.userRole === 'sales-person' && this.currentUserId) {
        // Sales person filter: ONLY show leads assigned to them
        customersQuery = query(
          customerCollectionRef, 
          where('assignedToUserId', '==', this.currentUserId)
        );
      } else {
        // Admin, Inventory Manager, etc.: show ALL leads
        customersQuery = customerCollectionRef;
      }
      
      const snap = await getDocs(customersQuery); // 👈 Use the constructed query
      
      this.customers = snap.docs.map(doc => {
        const data: any = doc.data();
        return {
          id: doc.id,
          ...data,
          fullName: `${data.firstName || ''} ${data.lastName || ''}`.trim(),
          createdAt: data.createdAt?.toDate?.() || null
        };
      });

      this.generateFilterOptions();
    } catch (err) {
      console.error('Failed to load customers:', err);
      // NOTE: For security, if the sales-person query fails (e.g., due to Firestore index issues), 
      // you might want to show an error instead of falling back, or ensure robust indexing.
    } finally {
      this.loading = false;
    }
  }

  generateFilterOptions() {
    const getUnique = (field: string) =>
      [...new Set(this.customers.map(c => c[field]).filter(Boolean))];

    this.customerFilters = [
      {
        field: 'source',
        label: 'Source',
        type: 'select',
        options: getUnique('source')
      },
      {
        field: 'state',
        label: 'State',
        type: 'select',
        options: getUnique('state')
      },
      
      {
        field: 'city',
        label: 'City',
        type: 'select',
        options: getUnique('city')
      },
      {
        field: 'phone',
        label: 'Phone',
        type: 'text'
      },
      {
        field: 'email',
        label: 'Email',
        type: 'text'
      },
      {
        field: 'createdAt',
        label: 'Joined',
        type: 'dateRange'
      }
    ];
  }
}