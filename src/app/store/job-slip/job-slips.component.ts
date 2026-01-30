import { Component, OnInit } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { Firestore, collection, getDocs, query, where, orderBy, Timestamp } from '@angular/fire/firestore';
import { ToastService } from '../../services/toast.service';

interface JobSlip {
  id?: string;
  jobSlipNo: string;
  jobSlipDate: any;
  style?: string;
  garmentStyle?: string;
  jobType?: string;
  karigarId?: string;
  karigarName?: string;
  process?: string;
  issuedQty?: number;
  receivedQty?: number;
  pendingQty?: number;
  dueDate?: any;
  targetDueDate?: any;
  status?: string;
  createdAt?: any;
}

@Component({
  selector: 'app-job-slips',
  standalone: true,
  imports: [CommonModule, FormsModule, DatePipe, RouterModule],
  templateUrl: './job-slips.component.html',
  styleUrls: ['./job-slips.component.css']
})
export class JobSlipsComponent implements OnInit {
  storeId = '';
  jobSlips: JobSlip[] = [];
  filteredJobSlips: JobSlip[] = [];
  loading = false;
  
  // Filters
  searchQuery = '';
  statusFilter = 'All Statuses';
  processFilter = 'All Processes';
  karigarFilter = 'All Karigars';
  fromDate = '';
  toDate = '';
  
  // Filter options
  statuses: string[] = [];
  processes: string[] = [];
  karigars: string[] = [];
  
  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private firestore: Firestore,
    private toast: ToastService
  ) {}
  
  ngOnInit(): void {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    if (!slug) {
      this.toast.show('Invalid store ID', 'error');
      return;
    }
    this.storeId = slug;
    this.loadJobSlips();
  }
  
  async loadJobSlips(): Promise<void> {
    try {
      this.loading = true;
      const jobSlipsRef = collection(this.firestore, `stores/${this.storeId}/jobslips`);
      const q = query(jobSlipsRef, orderBy('jobSlipDate', 'desc'));
      const snap = await getDocs(q);
      
      this.jobSlips = snap.docs.map(doc => {
        const data = doc.data();
        const issuedQty = data['issuedQty'] || 0;
        const receivedQty = data['receivedQty'] || 0;
        return {
          id: doc.id,
          ...data,
          pendingQty: issuedQty - receivedQty
        } as JobSlip;
      });
      
      this.extractFilterOptions();
      this.applyFilters();
    } catch (error: any) {
      console.error('Error loading job slips:', error);
      this.toast.show('Failed to load job slips', 'error');
    } finally {
      this.loading = false;
    }
  }
  
  extractFilterOptions(): void {
    const statusSet = new Set<string>();
    const processSet = new Set<string>();
    const karigarSet = new Set<string>();
    
    this.jobSlips.forEach(js => {
      if (js.status) statusSet.add(js.status);
      if (js.process) processSet.add(js.process);
      if (js.karigarName) karigarSet.add(js.karigarName);
    });
    
    this.statuses = ['All Statuses', ...Array.from(statusSet)];
    this.processes = ['All Processes', ...Array.from(processSet)];
    this.karigars = ['All Karigars', ...Array.from(karigarSet)];
  }
  
  applyFilters(): void {
    this.filteredJobSlips = this.jobSlips.filter(js => {
      // Search filter
      if (this.searchQuery) {
        const query = this.searchQuery.toLowerCase();
        const matchesSearch = 
          js.jobSlipNo?.toLowerCase().includes(query) ||
          js.style?.toLowerCase().includes(query) ||
          js.karigarName?.toLowerCase().includes(query);
        if (!matchesSearch) return false;
      }
      
      // Status filter
      if (this.statusFilter !== 'All Statuses' && js.status !== this.statusFilter) {
        return false;
      }
      
      // Process filter
      if (this.processFilter !== 'All Processes' && js.process !== this.processFilter) {
        return false;
      }
      
      // Karigar filter
      if (this.karigarFilter !== 'All Karigars' && js.karigarName !== this.karigarFilter) {
        return false;
      }
      
      // Date filter
      if (this.fromDate || this.toDate) {
        const jobDate = js.jobSlipDate?.toDate?.() || new Date(js.jobSlipDate);
        if (this.fromDate && jobDate < new Date(this.fromDate)) return false;
        if (this.toDate) {
          const toDateEnd = new Date(this.toDate);
          toDateEnd.setHours(23, 59, 59, 999);
          if (jobDate > toDateEnd) return false;
        }
      }
      
      return true;
    });
  }
  
  resetFilters(): void {
    this.searchQuery = '';
    this.statusFilter = 'All Statuses';
    this.processFilter = 'All Processes';
    this.karigarFilter = 'All Karigars';
    this.fromDate = '';
    this.toDate = '';
    this.applyFilters();
  }
  
  getStatusClass(status?: string): string {
    const statusMap: Record<string, string> = {
      'Completed': 'badge-success',
      'In Progress': 'badge-warning',
      'Issued': 'badge-info',
      'Delayed': 'badge-danger'
    };
    return statusMap[status || ''] || 'badge-secondary';
  }
  
  navigateToCreate(): void {
    this.router.navigate([`/stores/${this.storeId}/job-slips/create`]);
  }
  
  getFormattedDueDate(jobSlip: JobSlip): string {
    const dueDate = jobSlip.targetDueDate || jobSlip.dueDate;
    if (!dueDate) return '—';
    
    try {
      if (dueDate.toDate && typeof dueDate.toDate === 'function') {
        return new Date(dueDate.toDate()).toISOString().split('T')[0];
      }
      if (dueDate.seconds) {
        return new Date(dueDate.seconds * 1000).toISOString().split('T')[0];
      }
      if (dueDate instanceof Date) {
        return dueDate.toISOString().split('T')[0];
      }
    } catch (error) {
      console.error('Error formatting due date:', error);
    }
    
    return '—';
  }
  
  navigateToView(id: string): void {
    this.router.navigate([`/stores/${this.storeId}/job-slips/view/${id}`]);
  }
  
  navigateToEdit(id: string): void {
    this.router.navigate([`/stores/${this.storeId}/job-slips/edit/${id}`]);
  }
}

