import {
  Component,
  Input,
  OnInit,
  Output,
  EventEmitter,
  OnChanges,
  SimpleChanges
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';

@Component({
  selector: 'app-dynamic-table',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './dynamic-table.component.html',
  styleUrls: ['./dynamic-table.component.css']
})
export class DynamicTableComponent implements OnInit, OnChanges {
  @Input() data: any[] = [];
  @Input() columns: { field: string; label: string; sortable?: boolean; searchable?: boolean }[] = [];
  @Input() filters: { field: string; label: string; type: 'text' | 'select' | 'dateRange'; options?: string[] }[] = [];
  @Input() pageSize: number = 10;
  @Input() hasActions: boolean = false;
  @Input() buttonLabel: string = '';
  @Input() buttonRoute: string = '';
  @Output() rowClick = new EventEmitter<any>();
  @Output() bulkDelete = new EventEmitter<any[]>();
  @Output() filterChange = new EventEmitter<any>();

  @Input() rowRouteBase: string = ''; // e.g., "stores"
@Input() rowIdField: string = 'id'; // default key to use from row object


  // 🔽 Required State for Filtering
  searchText: string = '';
  columnFilters: { [key: string]: string } = {};
  fromDate: string = '';
  toDate: string = '';

  // 🔽 Table Display State
  currentPage: number = 0;
  sortField: string = '';
  sortDirection: 'asc' | 'desc' = 'asc';
  loading: boolean = false;
  filteredData: any[] = [];

  // 🔽 Row Selection
  selectedRows: any[] = [];
  allSelected = false;

  constructor(private router: Router) {}
  

  ngOnInit(): void {
    this.initializeFilters();
    this.applyFilter();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['data']) {
      this.applyFilter();
    }
  }

  initializeFilters() {
    this.filters.forEach(f => {
      if (f.type === 'text' || f.type === 'select') {
        this.columnFilters[f.field] = '';
      }
    });
  }

  applyFilter(): void {
    const globalSearch = this.searchText.toLowerCase().trim();

    this.filteredData = this.data.filter(row => {
      // 🔍 Global search
      const globalMatch = Object.values(row).some(val =>
        String(val).toLowerCase().includes(globalSearch)
      );

      // 🧠 Column-based filters
      const columnMatch = Object.entries(this.columnFilters).every(([field, filterVal]) =>
        String(row[field] ?? '').toLowerCase().includes(filterVal.toLowerCase())
      );

      // 📆 Date range filter (if configured)
      const dateFilter = this.filters.find(f => f.type === 'dateRange');
      if (dateFilter) {
        const rowDate = row[dateFilter.field]?.toDate?.() || new Date(row[dateFilter.field]);
        const from = this.fromDate ? new Date(this.fromDate) : null;
        const to = this.toDate ? new Date(this.toDate) : null;
        if (from && rowDate < from) return false;
        if (to && rowDate > to) return false;
      }

      return globalMatch && columnMatch;
    });

    this.sortData();
    this.currentPage = 0;
  }

  applyDateFilter(): void {
    this.applyFilter();
  }

  resetFilters(): void {
    this.searchText = '';
    this.fromDate = '';
    this.toDate = '';
    Object.keys(this.columnFilters).forEach(k => (this.columnFilters[k] = ''));
    this.applyFilter();
  }

  toggleSort(col: { field: string }): void {
    if (this.sortField === col.field) {
      this.sortDirection = this.sortDirection === 'asc' ? 'desc' : 'asc';
    } else {
      this.sortField = col.field;
      this.sortDirection = 'asc';
    }
    this.sortData();
  }

  sortData(): void {
    if (!this.sortField) return;
    this.filteredData.sort((a, b) => {
      const valA = a[this.sortField];
      const valB = b[this.sortField];
      if (valA < valB) return this.sortDirection === 'asc' ? -1 : 1;
      if (valA > valB) return this.sortDirection === 'asc' ? 1 : -1;
      return 0;
    });
  }

  get paginatedData(): any[] {
    const start = this.currentPage * this.pageSize;
    return this.filteredData.slice(start, start + this.pageSize);
  }

  get totalPages(): number {
    return Math.ceil(this.filteredData.length / this.pageSize);
  }

  prevPage(): void {
    if (this.currentPage > 0) this.currentPage--;
  }

  nextPage(): void {
    if (this.currentPage + 1 < this.totalPages) this.currentPage++;
  }

  toggleAll(): void {
    this.allSelected = !this.allSelected;
    this.selectedRows = [];
    for (const row of this.paginatedData) {
      row.selected = this.allSelected;
      if (this.allSelected) this.selectedRows.push(row);
    }
  }

  updateSelected(row: any): void {
    if (row.selected) {
      this.selectedRows.push(row);
    } else {
      this.selectedRows = this.selectedRows.filter(r => r !== row);
    }
    this.allSelected = this.paginatedData.every(r => r.selected);
  }

  isSelected(row: any): boolean {
    return !!row.selected;
  }

  deleteSelected(): void {
    this.bulkDelete.emit(this.selectedRows);
    this.selectedRows = [];
    this.allSelected = false;
  }

  onRowClick(row: any): void {
    if (this.rowRouteBase && row[this.rowIdField]) {
      const route = `/${this.rowRouteBase}/${row[this.rowIdField]}`;
      this.router.navigate([route]);
    } else {
      this.rowClick.emit(row); // fallback emit for parent to handle
    }
  }

}
