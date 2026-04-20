import {
  Component, Input, OnInit, Output, EventEmitter, OnChanges, SimpleChanges, ChangeDetectorRef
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
  @Input() filters: {
    field: string;
    label: string;
    type: 'text' | 'select' | 'dateRange' | 'multiselect' | 'stockRange';
    options?: string[];
  }[] = [];
  @Input() pageSize: number = 10;
  @Input() hasActions: boolean = false;
  @Input() buttonLabel: string = '';
  @Input() buttonRoute: string = '';
  @Input() rowRouteBase: string = '';
  @Input() rowRouteSuffix: string = '';
  @Input() rowIdField: string = 'id';
  /** Optional: use different field for row navigation id. */
  @Input() rowRouteIdField: string = '';
  @Input() rememberState = false;
  @Input() defaultVisibleColumns: string[] = [];

  // Server-side props
  @Input() serverMode: boolean = false;
  @Input() totalItems: number = 0;
  @Input() pageIndex: number = 0;

  // 🔹 NEW: Opt-in features
  @Input() enableBulkStatusToggle: boolean = false;
  @Input() actionViewUrlBuilder?: (row: any) => string;
  @Input() showAddButton: boolean = true; // 👈 Add button toggle
  @Input() customBulkButton?: { label: string; icon?: string; class?: string; click: () => void; visible?: () => boolean; requireSelection?: boolean }; // 👈 Custom bulk action button
  @Input() customBulkButtonAlignRight: boolean = false;
  @Input() customActions?: Array<{ 
    label: string; 
    icon?: string; 
    route?: (row: any) => string; 
    click?: (row: any) => void; 
    class?: string; 
    visible?: (row: any) => boolean; // 👈 Visibility function
  }>; // 👈 Custom action buttons

  // Outputs
  @Output() rowClick = new EventEmitter<any>();
  @Output() customActionClick = new EventEmitter<{ action: string; row: any }>(); // 👈 Custom action click event
  @Output() bulkDelete = new EventEmitter<any[]>();
  @Output() filterChange = new EventEmitter<any>();
  @Output() pageChange = new EventEmitter<{ pageIndex: number; pageSize: number }>();
  @Output() sortChange = new EventEmitter<{ active: string; direction: 'asc'|'desc' }>();
  @Output() queryChange = new EventEmitter<{
    searchText: string;
    columnFilters: any;
    fromDate: string;
    toDate: string;
  }>();
  @Output() bulkSetActive = new EventEmitter<{ rows: any[]; active: boolean }>(); 
  @Output() selectionChange = new EventEmitter<any[]>();
  /** Draft orders: clickable "N baki hai" pending-qty cell (stops row navigation). */
  @Output() pendingBakiCellClick = new EventEmitter<any>();

  searchText: string = '';
  columnFilters: { [key: string]: any } = {};
  fromDate: string = '';
  toDate: string = '';
  stockFilterValue: number | null = null;
  stockSortOrder: 'asc' | 'desc' | null = null;

  currentPage: number = 0;
  sortField: string = '';
  sortDirection: 'asc' | 'desc' = 'asc';
  loading: boolean = false;
  filteredData: any[] = [];
  selectedRows: any[] = [];
  allSelected = false;

  // Column visibility
  visibleColumns: string[] = [];
  defaultVisible: string[] = [];
  allColumns: { field: string; label: string }[] = [];

  private STORAGE_KEY = 'dynamicTable';

  /** Row ids where product photo failed to load – show placeholder to avoid broken icon and blink */
  photoErrorRowIds = new Set<string>();

  /** Popper fixed strategy escapes scroll parents (e.g. .table-scroll-wrapper overflow:auto) so Actions menu is not clipped */
  readonly actionDropdownPopperConfig = JSON.stringify({ strategy: 'fixed' });

  constructor(private router: Router, private cdr: ChangeDetectorRef) {}

  ngOnInit(): void {
    this.initializeFilters();
    const allowedDefaults = (this.defaultVisibleColumns || []).filter((f) =>
      this.columns.some((c) => c.field === f)
    );
    this.visibleColumns = allowedDefaults.length
      ? allowedDefaults
      : this.columns.map(c => c.field).slice(0, 6);
    this.defaultVisible = [...this.visibleColumns];
    this.allColumns = [...this.columns];

    if (this.rememberState) {
      const saved = localStorage.getItem(this.STORAGE_KEY);
      if (saved) {
        const s = JSON.parse(saved);
        this.visibleColumns = s.visibleColumns ?? this.visibleColumns;
        this.searchText     = s.searchText     ?? '';
        this.columnFilters  = s.columnFilters  ?? this.columnFilters;
        this.fromDate       = s.fromDate       ?? '';
        this.toDate         = s.toDate         ?? '';
        this.pageSize       = s.pageSize       ?? this.pageSize;
        this.stockFilterValue = s.stockFilterValue ?? null;
        this.stockSortOrder = s.stockSortOrder ?? null;
      }
    }

    if (this.serverMode) this.emitQuery();
    else this.applyFilter();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['columns']) {
      const nextColumns = this.columns || [];
      this.allColumns = [...nextColumns];

      const nextKeys = new Set(nextColumns.map((c) => c.field));
      const hasAnyVisible = Array.isArray(this.visibleColumns) && this.visibleColumns.length > 0;

      if (!hasAnyVisible) {
        const defaults = (this.defaultVisibleColumns || []).filter((k) => nextKeys.has(k));
        this.visibleColumns = defaults.length
          ? defaults
          : nextColumns.map((c) => c.field).slice(0, 6);
      } else {
        const retained = (this.visibleColumns || []).filter((k) => nextKeys.has(k));
        this.visibleColumns = retained.length ? retained : nextColumns.map((c) => c.field).slice(0, 6);
      }

      // Keep default baseline aligned with latest column config
      this.defaultVisible = [...this.visibleColumns];
    }

    if (changes['filters']) {
      this.initializeFilters();
    }

    if (changes['data'] && !this.serverMode) {
      this.applyFilter();
      this.photoErrorRowIds.clear();
    }
  }

  initializeFilters() {
    this.filters.forEach(f => {
      this.columnFilters[f.field] = f.type === 'multiselect' ? [] : '';
    });
  }

  // ---------- CSV Export ----------
  exportCSV(): void {
    const rows = (this.serverMode ? this.data : this.filteredData);
    if (!rows || rows.length === 0) return;

    const orderedCols = this.columns.filter(c => this.visibleColumns.includes(c.field));
    const headers = orderedCols.map(c => c.label);

    const escapeCSV = (val: any) => {
      const s = this.getCSVString(val);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };

    const lines = [
      headers.join(','),
      ...rows.map(r =>
        orderedCols
          .map(c => {
            if (c.field === 'dispatchProgress') {
              const t = Number(r['dispatchQtyTotal'] ?? 0);
              if (t <= 0) return escapeCSV('');
              return escapeCSV(
                `${r['dispatchQtyShipped'] ?? 0}/${t} (${r['dispatchProgressPct'] ?? 0}%)`
              );
            }
            return escapeCSV(r[c.field]);
          })
          .join(',')
      )
    ];

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `export_${new Date().toISOString().slice(0,19)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  private getCSVString(val: any): string {
    if (val?.toDate) return val.toDate().toISOString();
    if (val instanceof Date) return val.toISOString();
    if (Array.isArray(val)) return val.join('; ');
    if (typeof val === 'object' && val !== null) {
      return Object.values(val)
        .filter(x => ['string','number','boolean'].includes(typeof x))
        .join(' ');
    }
    return String(val ?? '');
  }

  // ---------- Query & filter ----------
  onQueryChange(): void {
    if (this.serverMode) {
      this.emitQuery();
    } else {
      this.applyFilter();
    }
  }

  applyDateFilter(): void {
    this.onQueryChange();
  }

  resetFilters(): void {
    this.searchText = '';
    this.fromDate = '';
    this.toDate = '';
    Object.entries(this.columnFilters).forEach(([key, val]) => {
      this.columnFilters[key] = Array.isArray(val) ? [] : '';
    });
    this.onQueryChange();
  }

  private emitQuery(): void {
    const payload = {
      searchText: this.searchText,
      columnFilters: this.columnFilters,
      fromDate: this.fromDate,
      toDate: this.toDate
    };
    this.queryChange.emit(payload);
    this.filterChange.emit(payload);
    this.persistState();
  }

  applyFilter(): void {
    const globalSearch = this.searchText.toLowerCase().trim();
    const stringify = (v: any): string => {
      if (v?.toDate) return v.toDate().toISOString();
      if (v instanceof Date) return v.toISOString();
      if (Array.isArray(v)) return v.join(' ');
      if (typeof v === 'object' && v !== null) {
        return Object.values(v)
          .filter(x => ['string','number','boolean'].includes(typeof x))
          .join(' ');
      }
      return String(v ?? '');
    };

    this.filteredData = this.data.filter(row => {
      const globalMatch = !globalSearch ? true :
        Object.values(row).map(v => stringify(v).toLowerCase()).some(s => s.includes(globalSearch));

      const columnMatch = Object.entries(this.columnFilters).every(([field, filterVal]) => {
        const value = row[field];

        if (!filterVal || filterVal === '' || (Array.isArray(filterVal) && filterVal.length === 0)) return true;

        if (field === 'activeStatus') {
          const boolVal = filterVal === 'Active';
          return value === boolVal;
        }

        if (Array.isArray(filterVal)) {
          return filterVal.some((tag: string) => (value || []).includes(tag));
        }

        return String(value ?? '').toLowerCase().includes(String(filterVal).toLowerCase());
      });

      const dateFilter = this.filters.find(f => f.type === 'dateRange');
      if (dateFilter) {
        const rowDate = row[dateFilter.field]?.toDate?.() || new Date(row[dateFilter.field]);
        const from = this.fromDate ? new Date(this.fromDate) : null;
        const to = this.toDate ? new Date(this.toDate) : null;

        if (from && rowDate < from) return false;
        if (to) {
          const toEnd = new Date(to); toEnd.setHours(23,59,59,999);
          if (rowDate > toEnd) return false;
        }
      }

      // Stock filter - Apply based on sort order
      const stockFilter = this.filters.find(f => f.type === 'stockRange');
      if (stockFilter && this.stockFilterValue !== null && this.stockFilterValue !== undefined) {
        const stockValue = Number(row[stockFilter.field] || row['totalInventory'] || 0);
        // Ascending: Show products with stock >= threshold (30 se upar)
        // Descending: Show products with stock <= threshold (30 se neeche)
        if (this.stockSortOrder === 'asc') {
          if (stockValue < this.stockFilterValue) return false; // Hide products below threshold
        } else if (this.stockSortOrder === 'desc') {
          if (stockValue > this.stockFilterValue) return false; // Hide products above threshold
        } else {
          // If no sort order selected, don't filter by stock
        }
      }

      return globalMatch && columnMatch;
    });

    // Apply stock sorting if enabled
    if (this.stockSortOrder) {
      this.applyStockSorting();
    } else {
      this.sortData();
    }
    
    this.currentPage = 0;
    this.persistState();
  }

  applyStockSort(order: 'asc' | 'desc'): void {
    this.stockSortOrder = order;
    // Re-apply filter with new sort order
    this.applyFilter();
    this.currentPage = 0;
  }

  applyStockSorting(): void {
    if (!this.stockSortOrder) return;
    
    const stockFilter = this.filters.find(f => f.type === 'stockRange');
    if (!stockFilter) return;

    const dir = this.stockSortOrder === 'asc' ? 1 : -1;
    
    this.filteredData.sort((a, b) => {
      const stockA = Number(a[stockFilter.field] || a['totalInventory'] || 0);
      const stockB = Number(b[stockFilter.field] || b['totalInventory'] || 0);
      
      if (stockA < stockB) return -1 * dir;
      if (stockA > stockB) return 1 * dir;
      return 0;
    });
  }

  clearStockFilter(): void {
    this.stockFilterValue = null;
    this.stockSortOrder = null;
    this.onQueryChange();
  }

  // ---------- Sorting ----------
  toggleSort(col: { field: string }): void {
    if (this.sortField === col.field) {
      this.sortDirection = this.sortDirection === 'asc' ? 'desc' : 'asc';
    } else {
      this.sortField = col.field;
      this.sortDirection = 'asc';
    }

    if (this.serverMode) {
      this.sortChange.emit({ active: this.sortField, direction: this.sortDirection });
    } else {
      this.sortData();
    }
  }

  sortData(): void {
    if (!this.sortField) return;
    const f = this.sortField;
    const dir = this.sortDirection === 'asc' ? 1 : -1;

    const normalize = (v: any) => {
      if (v?.toDate) return v.toDate().getTime();
      if (v instanceof Date) return v.getTime();
      if (typeof v === 'number') return v;
      const num = Number(v);
      if (!isNaN(num) && v !== '' && v !== null && v !== undefined) return num;
      return String(v ?? '').toLowerCase();
    };

    this.filteredData.sort((a, b) => {
      const sortKey =
        f === 'dispatchProgress'
          ? 'dispatchProgressPct'
          : f === 'pendingBakiCell'
            ? 'pendingBakiQty'
            : f === 'readyDispatchCell'
              ? 'dispatchNowSort'
              : f;
      const A = normalize(a[sortKey]);
      const B = normalize(b[sortKey]);
      if (A < B) return -1 * dir;
      if (A > B) return  1 * dir;
      return 0;
    });
  }

  // ---------- Pagination ----------
  get paginatedData(): any[] {
    const start = this.currentPage * this.pageSize;
    return this.filteredData.slice(start, start + this.pageSize);
  }

  get totalPages(): number {
    if (this.serverMode) {
      return Math.max(1, Math.ceil(this.totalItems / this.pageSize));
    }
    return Math.max(1, Math.ceil(this.filteredData.length / this.pageSize));
  }

  onPageSizeChange(): void {
    if (this.serverMode) {
      this.pageChange.emit({ pageIndex: 0, pageSize: this.pageSize });
    } else {
      this.currentPage = 0;
      this.applyFilter();
    }
    this.persistState();
  }

  prevPage(): void {
    if (this.serverMode) {
      if (this.pageIndex > 0) this.pageChange.emit({ pageIndex: this.pageIndex - 1, pageSize: this.pageSize });
    } else if (this.currentPage > 0) {
      this.currentPage--;
    }
  }

  nextPage(): void {
    if (this.serverMode) {
      if (this.pageIndex + 1 < this.totalPages) this.pageChange.emit({ pageIndex: this.pageIndex + 1, pageSize: this.pageSize });
    } else if (this.currentPage + 1 < this.totalPages) {
      this.currentPage++;
    }
  }

  // ---------- Selection, navigation ----------
  toggleAll(): void {
    const checked = this.allSelected;
    this.selectedRows = [];
    const source = this.serverMode ? this.data : this.paginatedData;

    for (const row of source) {
      row.selected = checked;
      if (checked) this.selectedRows.push(row);
    }
    this.emitSelection();
  }

  updateSelected(row: any): void {
    if (row.selected) {
      this.selectedRows.push(row);
    } else {
      this.selectedRows = this.selectedRows.filter(r => r !== row);
    }
    const source = this.serverMode ? this.data : this.paginatedData;
    this.allSelected = source.every(r => r.selected);
    this.emitSelection();
  }

  isSelected(row: any): boolean {
    return !!row.selected;
  }

  deleteSelected(): void {
    this.bulkDelete.emit(this.selectedRows);
    this.selectedRows = [];
    this.allSelected = false;
    this.emitSelection();
  }

  onPendingBakiCellClick(event: MouseEvent, row: any): void {
    event.preventDefault();
    event.stopPropagation();
    this.pendingBakiCellClick.emit(row);
  }

  onRowClick(row: any): void {
    const routeIdField = this.rowRouteIdField || this.rowIdField;
    if (this.rowRouteBase && routeIdField && row[routeIdField]) {
      const base = this.rowRouteBase.startsWith('/') ? this.rowRouteBase : `/${this.rowRouteBase}`;
      let path = `${base}/${row[routeIdField]}`.replace(/\/+/g, '/');
      const suf = String(this.rowRouteSuffix || '').trim();
      if (suf) {
        const normalized = suf.startsWith('/') ? suf : `/${suf}`;
        path = `${path}${normalized}`.replace(/\/+/g, '/');
      }
      this.router.navigateByUrl(path);
    } else {
      this.rowClick.emit(row);
    }
  }

  // ---------- UI helpers ----------
  toggleColumn(field: string): void {
    const index = this.visibleColumns.indexOf(field);
    if (index > -1) {
      this.visibleColumns.splice(index, 1);
    } else {
      this.visibleColumns.push(field);
    }
    this.persistState();
  }

  isFirstVisible(field: string): boolean {
    const first = this.visibleColumns[0];
    return first === field;
  }

  get allColumnKeys(): string[] {
    return this.allColumns.map(c => c.field);
  }

  getStatusBadgeClass(status: string): string {
    if (!status) return 'bg-secondary';
    
    // Normalize status to handle case variations
    const normalizedStatus = status.toLowerCase();
    
    // Map statuses to Bootstrap badge classes with distinct colors
    switch (normalizedStatus) {
      case 'pending':
        return 'bg-secondary text-white'; // Gray - Waiting
      case 'accepted':
        return 'bg-info text-white'; // Light Blue - Accepted
      case 'fulfilled':
        return 'bg-primary text-white'; // Dark Blue - Fulfilled
      case 'processed':
        return 'bg-warning text-dark'; // Yellow - Processing
      case 'dispatched':
        return 'bg-warning text-dark'; // Orange/Yellow - Shipped
      case 'delivered':
        return 'bg-success text-white'; // Green - Delivered
      case 'completed':
        return 'bg-success text-white'; // Green - Completed
      case 'partially returned':
        return 'bg-warning text-dark'; // Yellow/Orange - Partial return
      case 'fully returned':
        return 'bg-danger text-white'; // Red - Full return
      case 'cancelled':
      case 'canceled':
        return 'bg-danger text-white'; // Red - Cancelled
      default:
        return 'bg-secondary text-white'; // Default gray
    }
  }

  generateBadgeColor(value: string): string {
    const palette = [
      '#e0f7fa', '#fce4ec', '#e8f5e9', '#fff3e0', '#ede7f6',
      '#f3e5f5', '#f9fbe7', '#e1f5fe', '#ffe0b2', '#c8e6c9'
    ];
    if (!value) return '#f0f0f0';
    let hash = 0;
    for (let i = 0; i < value.length; i++) {
      hash = value.charCodeAt(i) + ((hash << 5) - hash);
    }
    const index = Math.abs(hash) % palette.length;
    return palette[index];
  }

  hasPhotoError(row: any): boolean {
    const id = row?.[this.rowIdField] ?? row?.id;
    return id != null && this.photoErrorRowIds.has(String(id));
  }

  onImageError(event: Event, row: any) {
    const id = row?.[this.rowIdField] ?? row?.id;
    if (id != null) {
      this.photoErrorRowIds.add(String(id));
      this.cdr.markForCheck();
    }
  }

  getTooltipValue(value: any): string {
    if (Array.isArray(value)) return value.join(', ');
    if (typeof value === 'object' && value !== null) return JSON.stringify(value);
    return String(value ?? '');
  }

  private persistState(): void {
    localStorage.setItem(this.STORAGE_KEY, JSON.stringify({
      visibleColumns: this.visibleColumns,
      searchText: this.searchText,
      columnFilters: this.columnFilters,
      fromDate: this.fromDate,
      toDate: this.toDate,
      pageSize: this.pageSize,
      stockFilterValue: this.stockFilterValue,
      stockSortOrder: this.stockSortOrder
    }));
  }

  onTagToggle(field: string, value: string, checked: boolean): void {
    const list: string[] = this.columnFilters[field] || [];
    this.columnFilters[field] = checked
      ? Array.from(new Set([...list, value]))
      : list.filter(v => v !== value);
    this.onQueryChange();
  }

  getCheckedValue(event: Event): boolean {
    return (event.target as HTMLInputElement)?.checked ?? false;
  }

  isArray(value: any): boolean {
    return Array.isArray(value);
  }

  hasInventoryColumn(): boolean {
    return this.columns.some(c => c.field === 'totalInventory' || c.field.toLowerCase().includes('inventory'));
  }

  // 🔹 NEW: bulk status helpers
  bulkActivate(): void {
    if (this.selectedRows.length) {
      this.bulkSetActive.emit({ rows: this.selectedRows, active: true });
    }
  }

  bulkDeactivate(): void {
    if (this.selectedRows.length) {
      this.bulkSetActive.emit({ rows: this.selectedRows, active: false });
    }
  }

  private emitSelection(): void {
    this.selectionChange.emit(this.selectedRows);
  }

  onCustomActionClick(action: any, row: any): void {
    if (action.click) {
      action.click(row);
    }
    this.customActionClick.emit({ action: action.label, row });
  }
}