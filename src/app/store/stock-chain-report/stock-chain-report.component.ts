import {
  AfterViewInit,
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  ViewChild,
  ViewEncapsulation
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import gsap from 'gsap';
import * as XLSX from 'xlsx';
import { ToastService } from '../../services/toast.service';
import type { StockChainSourceRow, StockMetric } from './stock-chain.models';
import { StockChainDataService } from './stock-chain-data.service';

export interface StockChainDisplayRow {
  kind: 'department' | 'subtotal';
  division: string;
  department: string;
  /** First row of a division block only */
  showDivisionCell: boolean;
  divisionRowSpan: number;
  opening: StockMetric;
  sales: StockMetric;
  salesReturn: StockMetric;
  netSales: StockMetric;
  purchaseReceipt: StockMetric;
  purchaseReturn: StockMetric;
  transferIn: StockMetric;
  transferOut: StockMetric;
  stockAdj: StockMetric;
}

@Component({
  selector: 'app-stock-chain-report',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './stock-chain-report.component.html',
  styleUrls: ['./stock-chain-report.component.css'],
  encapsulation: ViewEncapsulation.None
})
export class StockChainReportComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('rootEl', { read: ElementRef }) rootEl?: ElementRef<HTMLElement>;

  storeId = '';
  loading = false;
  title = 'Activity Summary (All)';

  startStr = this.toYmd(this.addDays(new Date(), -30));
  endStr = this.toYmd(new Date());
  tableQuery = '';

  displayRows: StockChainDisplayRow[] = [];
  private sourceRows: StockChainSourceRow[] = [];

  grandTotals: StockChainDisplayRow | null = null;

  private viewReady = false;

  constructor(
    private route: ActivatedRoute,
    private stockChainData: StockChainDataService,
    private toast: ToastService
  ) {}

  ngOnInit(): void {
    const slug =
      this.route.parent?.parent?.snapshot.paramMap.get('slug') ||
      this.route.parent?.snapshot.paramMap.get('slug') ||
      this.route.snapshot.paramMap.get('slug') ||
      '';
    this.storeId = slug;
    this.loadReport();
  }

  ngAfterViewInit(): void {
    this.viewReady = true;
    this.runRowAnimation();
  }

  ngOnDestroy(): void {
    const root = this.rootEl?.nativeElement;
    if (root) {
      gsap.killTweensOf(Array.from(root.querySelectorAll('.scr-animate-head, .scr-animate-row')));
    }
  }

  onDateChange(): void {
    this.loadReport();
  }

  setPresetDays(n: number): void {
    const end = new Date();
    const start = this.addDays(end, -n);
    this.endStr = this.toYmd(end);
    this.startStr = this.toYmd(start);
    this.loadReport();
  }

  refresh(): void {
    this.loadReport();
  }

  async loadReport(): Promise<void> {
    if (!this.storeId) {
      this.toast.show('Invalid store', 'error');
      return;
    }
    this.loading = true;
    try {
      this.sourceRows = await this.stockChainData.loadRows(this.storeId, this.startStr, this.endStr);
      this.rebuildDisplay();
      requestAnimationFrame(() => this.runRowAnimation());
    } catch (e: any) {
      console.error('Stock chain load failed', e);
      this.sourceRows = [];
      this.rebuildDisplay();
      this.toast.show(e?.message || 'Failed to load stock data', 'error');
    } finally {
      this.loading = false;
    }
  }

  /** With search, flatten division cells (rowspan breaks if rows are hidden). */
  viewRows(): StockChainDisplayRow[] {
    const q = this.tableQuery.trim().toLowerCase();
    if (!q) return this.displayRows;
    const rows = this.displayRows.filter(
      (r) =>
        r.division.toLowerCase().includes(q) ||
        r.department.toLowerCase().includes(q)
    );
    return rows.map((r) => ({ ...r, showDivisionCell: true, divisionRowSpan: 1 }));
  }

  showGrandTotal(): boolean {
    return !this.tableQuery.trim() && !!this.grandTotals;
  }

  formatQty(n: number): string {
    if (n == null || !Number.isFinite(n)) return '—';
    return Math.abs(n - Math.round(n)) < 1e-9 ? String(Math.round(n)) : n.toFixed(2);
  }

  formatValue(n: number): string {
    if (n == null || !Number.isFinite(n)) return '—';
    return n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  exportExcel(): void {
    const flatHeader = [
      'Division',
      'Department',
      'Opening Qty',
      'Opening Value',
      'Sales Qty',
      'Sales Value',
      'Sales Return Qty',
      'Sales Return Value',
      'Net Sales Qty',
      'Net Sales Value',
      'Purchase Receipt Qty',
      'Purchase Receipt Value',
      'Purchase Return Qty',
      'Purchase Return Value',
      'Transfer In Qty',
      'Transfer In Value',
      'Transfer Out Qty',
      'Transfer Out Value',
      'Stock Adj. Qty',
      'Stock Adj. Value'
    ];

    const titleRow = [`${this.title} — ${this.storeId} (${this.startStr} → ${this.endStr})`];
    const wsData: (string | number)[][] = [titleRow, [], flatHeader];

    for (const r of this.displayRows) {
      wsData.push([
        r.kind === 'subtotal' ? '' : r.division,
        r.department,
        r.opening.qty,
        r.opening.value,
        r.sales.qty,
        r.sales.value,
        r.salesReturn.qty,
        r.salesReturn.value,
        r.netSales.qty,
        r.netSales.value,
        r.purchaseReceipt.qty,
        r.purchaseReceipt.value,
        r.purchaseReturn.qty,
        r.purchaseReturn.value,
        r.transferIn.qty,
        r.transferIn.value,
        r.transferOut.qty,
        r.transferOut.value,
        r.stockAdj.qty,
        r.stockAdj.value
      ]);
    }

    if (this.grandTotals) {
      const g = this.grandTotals;
      wsData.push([
        'Grand Total',
        '',
        g.opening.qty,
        g.opening.value,
        g.sales.qty,
        g.sales.value,
        g.salesReturn.qty,
        g.salesReturn.value,
        g.netSales.qty,
        g.netSales.value,
        g.purchaseReceipt.qty,
        g.purchaseReceipt.value,
        g.purchaseReturn.qty,
        g.purchaseReturn.value,
        g.transferIn.qty,
        g.transferIn.value,
        g.transferOut.qty,
        g.transferOut.value,
        g.stockAdj.qty,
        g.stockAdj.value
      ]);
    }

    const ws = XLSX.utils.aoa_to_sheet(wsData);
    ws['!cols'] = flatHeader.map(() => ({ wch: 14 }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Stock Chain');
    XLSX.writeFile(wb, `stock-chain-report_${this.storeId}_${this.startStr}_${this.endStr}.xlsx`);
  }

  private runRowAnimation(): void {
    if (!this.viewReady) return;
    const root = this.rootEl?.nativeElement;
    if (!root) return;
    const heads = Array.from(root.querySelectorAll('.scr-animate-head'));
    const rows = Array.from(root.querySelectorAll('.scr-animate-row'));
    gsap.killTweensOf(heads.concat(rows));
    gsap.set(heads, { opacity: 0, y: -10 });
    gsap.set(rows, { opacity: 0, x: -6 });
    gsap.to(heads, {
      opacity: 1,
      y: 0,
      duration: 0.45,
      ease: 'power3.out'
    });
    gsap.to(rows, {
      opacity: 1,
      x: 0,
      duration: 0.32,
      stagger: 0.022,
      ease: 'power2.out',
      delay: 0.06
    });
  }

  private rebuildDisplay(): void {
    const byDiv = new Map<string, StockChainSourceRow[]>();
    for (const r of this.sourceRows) {
      if (!byDiv.has(r.division)) byDiv.set(r.division, []);
      byDiv.get(r.division)!.push(r);
    }

    const out: StockChainDisplayRow[] = [];
    const divOrder = [...byDiv.keys()];

    for (const div of divOrder) {
      const rows = byDiv.get(div)!;
      const span = rows.length + 1;
      for (let i = 0; i < rows.length; i++) {
        out.push(this.toDisplayRow('department', div, rows[i].department, i === 0, span, rows[i]));
      }
      const sub = this.sumSources(rows);
      out.push({
        kind: 'subtotal',
        division: div,
        department: `Sub Total (${div})`,
        showDivisionCell: false,
        divisionRowSpan: 1,
        ...sub
      });
    }

    this.displayRows = out;
    this.grandTotals = this.sumDisplayDepts(out);
  }

  private toDisplayRow(
    kind: 'department',
    division: string,
    department: string,
    showDivisionCell: boolean,
    divisionRowSpan: number,
    s: StockChainSourceRow
  ): StockChainDisplayRow {
    const netSales = this.netMetrics(s.sales, s.salesReturn);
    return {
      kind,
      division,
      department,
      showDivisionCell,
      divisionRowSpan,
      opening: { ...s.opening },
      sales: { ...s.sales },
      salesReturn: { ...s.salesReturn },
      netSales,
      purchaseReceipt: { ...s.purchaseReceipt },
      purchaseReturn: { ...s.purchaseReturn },
      transferIn: { ...s.transferIn },
      transferOut: { ...s.transferOut },
      stockAdj: { ...s.stockAdj }
    };
  }

  private netMetrics(a: StockMetric, b: StockMetric): StockMetric {
    return { qty: a.qty - b.qty, value: a.value - b.value };
  }

  private sumSources(rows: StockChainSourceRow[]): Omit<
    StockChainDisplayRow,
    'kind' | 'division' | 'department' | 'showDivisionCell' | 'divisionRowSpan'
  > {
    const z = (): StockMetric => ({ qty: 0, value: 0 });
    const acc = {
      opening: z(),
      sales: z(),
      salesReturn: z(),
      netSales: z(),
      purchaseReceipt: z(),
      purchaseReturn: z(),
      transferIn: z(),
      transferOut: z(),
      stockAdj: z()
    };
    for (const r of rows) {
      acc.opening.qty += r.opening.qty;
      acc.opening.value += r.opening.value;
      acc.sales.qty += r.sales.qty;
      acc.sales.value += r.sales.value;
      acc.salesReturn.qty += r.salesReturn.qty;
      acc.salesReturn.value += r.salesReturn.value;
      const n = this.netMetrics(r.sales, r.salesReturn);
      acc.netSales.qty += n.qty;
      acc.netSales.value += n.value;
      acc.purchaseReceipt.qty += r.purchaseReceipt.qty;
      acc.purchaseReceipt.value += r.purchaseReceipt.value;
      acc.purchaseReturn.qty += r.purchaseReturn.qty;
      acc.purchaseReturn.value += r.purchaseReturn.value;
      acc.transferIn.qty += r.transferIn.qty;
      acc.transferIn.value += r.transferIn.value;
      acc.transferOut.qty += r.transferOut.qty;
      acc.transferOut.value += r.transferOut.value;
      acc.stockAdj.qty += r.stockAdj.qty;
      acc.stockAdj.value += r.stockAdj.value;
    }
    return acc;
  }

  private sumDisplayDepts(rows: StockChainDisplayRow[]): StockChainDisplayRow | null {
    const depts = rows.filter((r) => r.kind === 'department');
    if (!depts.length) return null;
    const z = (): StockMetric => ({ qty: 0, value: 0 });
    const acc = {
      opening: z(),
      sales: z(),
      salesReturn: z(),
      netSales: z(),
      purchaseReceipt: z(),
      purchaseReturn: z(),
      transferIn: z(),
      transferOut: z(),
      stockAdj: z()
    };
    for (const r of depts) {
      acc.opening.qty += r.opening.qty;
      acc.opening.value += r.opening.value;
      acc.sales.qty += r.sales.qty;
      acc.sales.value += r.sales.value;
      acc.salesReturn.qty += r.salesReturn.qty;
      acc.salesReturn.value += r.salesReturn.value;
      acc.netSales.qty += r.netSales.qty;
      acc.netSales.value += r.netSales.value;
      acc.purchaseReceipt.qty += r.purchaseReceipt.qty;
      acc.purchaseReceipt.value += r.purchaseReceipt.value;
      acc.purchaseReturn.qty += r.purchaseReturn.qty;
      acc.purchaseReturn.value += r.purchaseReturn.value;
      acc.transferIn.qty += r.transferIn.qty;
      acc.transferIn.value += r.transferIn.value;
      acc.transferOut.qty += r.transferOut.qty;
      acc.transferOut.value += r.transferOut.value;
      acc.stockAdj.qty += r.stockAdj.qty;
      acc.stockAdj.value += r.stockAdj.value;
    }
    return {
      kind: 'subtotal',
      division: '',
      department: 'Grand Total (All Divisions)',
      showDivisionCell: false,
      divisionRowSpan: 1,
      ...acc
    };
  }

  private toYmd(d: Date): string {
    const y = d.getFullYear();
    const m = `${d.getMonth() + 1}`.padStart(2, '0');
    const day = `${d.getDate()}`.padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  private addDays(d: Date, n: number): Date {
    const x = new Date(d);
    x.setDate(x.getDate() + n);
    return x;
  }
}
