import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Firestore, collection, doc, getDoc, getDocs } from '@angular/fire/firestore';
import { ToastService } from '../../services/toast.service';

interface WorkflowTimelineEntry {
  action?: string;
  byLabel?: string;
  note?: string;
  at?: any;
  createdAt?: any;
}

interface StyleStatusRow {
  id: string;
  styleNo: string;
  sampleName: string;
  buyer: string;
  orderQty: number;
  samplingStatus: string;
  procurementStatus: string;
  productionStatus: string;
  qcStatus: string;
  timelineStatus: 'ON TRACK' | 'AT RISK' | 'DELAYED';
  updatedAtMs: number;
}

interface TimelineStageCard {
  id: string;
  title: string;
  subtitle: string;
  status: 'completed' | 'in_progress' | 'pending';
  atLabel: string;
}

@Component({
  selector: 'app-sampling-timeline',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './sampling-timeline.component.html',
  styleUrls: ['./sampling-timeline.component.css'],
})
export class SamplingTimelineComponent implements OnInit {
  storeId = '';
  sampleId = '';
  loading = false;
  mode: 'status' | 'details' = 'status';

  styleNo = '';
  sampleName = '';
  workflowStage = '';
  workflowStatus = '';
  timelineEntries: WorkflowTimelineEntry[] = [];
  statusRows: StyleStatusRow[] = [];

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private firestore: Firestore,
    private toast: ToastService
  ) {}

  ngOnInit(): void {
    const slug = this.resolveStoreSlug();
    const id = this.route.snapshot.paramMap.get('id') || '';
    if (!slug) {
      this.toast.show('Invalid sample timeline route', 'error');
      return;
    }
    this.storeId = slug;
    this.sampleId = id;
    this.mode = this.sampleId ? 'details' : 'status';
    if (this.mode === 'details') {
      void this.loadSampleTimeline();
      return;
    }
    void this.loadStyleStatusRows();
  }

  async loadSampleTimeline(): Promise<void> {
    if (!this.storeId || !this.sampleId) return;
    this.loading = true;
    try {
      const snap = await getDoc(doc(this.firestore, `stores/${this.storeId}/manufactureSamples/${this.sampleId}`));
      if (!snap.exists()) {
        this.toast.show('Sample not found', 'error');
        this.loading = false;
        return;
      }
      const d = snap.data() as any;
      this.styleNo = String(d?.styleNo || '');
      this.sampleName = String(d?.sampleName || '');
      this.workflowStage = String(d?.workflowStage || '');
      this.workflowStatus = String(d?.workflowStatus || '');
      const rows = Array.isArray(d?.workflowTimeline) ? [...d.workflowTimeline] : [];
      rows.sort((a: any, b: any) => this.timelineAtMs(b) - this.timelineAtMs(a));
      this.timelineEntries = rows;
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to load sample timeline', 'error');
    } finally {
      this.loading = false;
    }
  }

  goBack(): void {
    if (!this.storeId) return;
    if (this.mode === 'details') {
      this.router.navigate(['/stores', this.storeId, 'manufacture-sampling', 'timeline']);
      return;
    }
    this.router.navigate(['/stores', this.storeId, 'manufacture-sampling']);
  }

  openSampleDetails(sampleId: string): void {
    if (!this.storeId || !sampleId) return;
    this.router.navigate(['/stores', this.storeId, 'manufacture-sampling', 'timeline', sampleId]);
  }

  private async loadStyleStatusRows(): Promise<void> {
    if (!this.storeId) return;
    this.loading = true;
    try {
      const snap = await getDocs(collection(this.firestore, `stores/${this.storeId}/manufactureSamples`));
      const rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }));
      this.statusRows = rows
        .map((r) => this.mapSampleToStatusRow(r))
        .filter((r) => !!r.styleNo || !!r.sampleName)
        .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to load style-wise timeline status', 'error');
    } finally {
      this.loading = false;
    }
  }

  formatTimelineAt(entry: WorkflowTimelineEntry): string {
    const raw = entry?.at ?? entry?.createdAt ?? null;
    if (!raw) return '—';
    if (raw?.toDate && typeof raw.toDate === 'function') {
      return this.formatDateTime(raw.toDate());
    }
    if (typeof raw === 'number') return this.formatDateTime(new Date(raw));
    if (typeof raw === 'string') {
      const d = new Date(raw);
      if (!Number.isNaN(d.getTime())) return this.formatDateTime(d);
      return raw;
    }
    if (typeof raw === 'object' && typeof (raw as any).seconds === 'number') {
      return this.formatDateTime(new Date((raw as any).seconds * 1000));
    }
    return '—';
  }

  formatTimelineAction(action: string | null | undefined): string {
    const normalized = String(action || '').trim().toLowerCase();
    if (!normalized) return 'Updated';
    const map: Record<string, string> = {
      created: 'Sample Created',
      updated: 'Sample Updated',
      submitted_for_designer_master: 'Sent To Designer Master',
      submitted_for_production_master: 'Sent To Production Manager',
      submitted_for_founder: 'Sent To Founder',
      sent_back_for_color_update: 'Send For Updation',
      color_update_requested: 'Color Update Requested',
      color_updated: 'Color Updated',
      final_approved: 'Final Approved',
      final_rejected: 'Final Rejected',
      converted_design_to_style: 'Design Converted To Style',
      draft_saved: 'Draft Saved',
    };
    if (map[normalized]) return map[normalized];
    return normalized
      .split('_')
      .filter(Boolean)
      .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
      .join(' ');
  }

  get detailTabs(): { label: string; active?: boolean }[] {
    return [
      { label: 'Sampling' },
      { label: 'Requirement Sheets' },
      { label: 'BOM Requirement' },
      { label: 'Job Cards' },
      { label: 'Stock Movement' },
      { label: 'QC' },
      { label: 'Timeline', active: true },
      { label: 'Costing' },
      { label: 'Activity' },
    ];
  }

  get timelineStageCards(): TimelineStageCard[] {
    const stage = String(this.workflowStage || '').toLowerCase();
    const status = String(this.workflowStatus || '').toLowerCase();
    const actions = new Set(
      (this.timelineEntries || []).map((x) => String(x.action || '').trim().toLowerCase())
    );

    const card = (
      id: string,
      title: string,
      subtitle: string,
      state: 'completed' | 'in_progress' | 'pending',
      actionKey?: string
    ): TimelineStageCard => ({
      id,
      title,
      subtitle,
      status: state,
      atLabel: this.getActionTimeLabel(actionKey || ''),
    });

    const createdDone = actions.has('created');
    const sentToPm =
      actions.has('submitted_for_production_master') || status.includes('pending_production_master');
    const colorLoop = stage.includes('color_update') || actions.has('sent_back_for_color_update');
    const finalDone = actions.has('final_approved') || status === 'approved' || stage === 'completed';

    const cards: TimelineStageCard[] = [
      card('techpack', 'Tech-Pack Receipt', 'Initial sample entry raised.', createdDone ? 'completed' : 'pending', 'created'),
      card(
        'sampling-approved',
        'Sampling Approved',
        'Designer master completed and sent to production manager.',
        sentToPm ? 'completed' : createdDone ? 'in_progress' : 'pending',
        'submitted_for_production_master'
      ),
      card(
        'fabric-proc',
        'Fabric Procurement',
        'Sample fabric requirement sent and tracked.',
        actions.has('sample_requirements_sent') ? 'completed' : sentToPm ? 'in_progress' : 'pending',
        'sample_requirements_sent'
      ),
      card(
        'stitching',
        'Stitching Phase',
        colorLoop
          ? 'Color update loop in progress between PM and Designer Master.'
          : 'Process update running under production manager.',
        colorLoop ? 'in_progress' : sentToPm ? 'in_progress' : 'pending',
        colorLoop ? 'sent_back_for_color_update' : 'updated'
      ),
      card(
        'final-qc',
        'Final QC & Dispatch',
        finalDone ? 'Final approval completed.' : 'Awaiting final approval.',
        finalDone ? 'completed' : sentToPm ? 'in_progress' : 'pending',
        'final_approved'
      ),
    ];

    return cards;
  }

  get detailProgressPercent(): number {
    const cards = this.timelineStageCards;
    if (!cards.length) return 0;
    const done = cards.filter((c) => c.status === 'completed').length;
    return Math.round((done / cards.length) * 100);
  }

  private formatDateTime(d: Date): string {
    return d.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  }

  private timelineAtMs(entry: any): number {
    const raw = entry?.at ?? entry?.createdAt ?? null;
    if (!raw) return 0;
    if (raw?.toDate && typeof raw.toDate === 'function') return raw.toDate().getTime() || 0;
    if (typeof raw === 'number') return raw;
    if (typeof raw === 'string') {
      const dt = new Date(raw);
      return Number.isNaN(dt.getTime()) ? 0 : dt.getTime();
    }
    if (typeof raw === 'object' && typeof raw.seconds === 'number') return raw.seconds * 1000;
    return 0;
  }

  getStatusClass(value: string): string {
    const normalized = String(value || '').toLowerCase();
    if (normalized.includes('approved') || normalized.includes('completed') || normalized.includes('on track') || normalized === 'pass') {
      return 'ok';
    }
    if (normalized.includes('rework') || normalized.includes('in progress') || normalized.includes('pending') || normalized.includes('review')) {
      return 'warn';
    }
    return 'risk';
  }

  private mapSampleToStatusRow(d: any): StyleStatusRow {
    const stage = String(d?.workflowStage || '').toLowerCase();
    const status = String(d?.workflowStatus || '').toLowerCase();
    const updatedAtMs = this.anyToMs(d?.updatedAt) || this.anyToMs(d?.createdAt);
    const totalQty = Number(d?.totalQty || 0);
    const internalQc = String(d?.internalQC || 'Pending');
    const sampleReq = Array.isArray(d?.sampleFabricRequirements) ? d.sampleFabricRequirements : [];

    const samplingStatus =
      status === 'approved' || stage === 'completed'
        ? 'Approved'
        : status.includes('pending')
          ? 'In-Progress'
          : 'In-Progress';

    const procurementStatus = sampleReq.length ? 'In Progress' : 'Pending';
    const productionStatus =
      stage === 'completed'
        ? 'Completed'
        : stage.includes('production') || stage.includes('color_update')
          ? 'In Progress'
          : 'Not Started';
    const qcStatus =
      internalQc.toLowerCase() === 'pass'
        ? 'Pass'
        : internalQc.toLowerCase() === 'fail'
          ? 'Failed'
          : 'Pending';

    let timelineStatus: 'ON TRACK' | 'AT RISK' | 'DELAYED' = 'ON TRACK';
    const ageMs = Date.now() - (updatedAtMs || Date.now());
    if (stage !== 'completed' && ageMs > 5 * 24 * 60 * 60 * 1000) timelineStatus = 'AT RISK';
    if (stage !== 'completed' && ageMs > 10 * 24 * 60 * 60 * 1000) timelineStatus = 'DELAYED';

    return {
      id: String(d.id || ''),
      styleNo: String(d?.styleNo || ''),
      sampleName: String(d?.sampleName || ''),
      buyer: String(d?.buyer || ''),
      orderQty: totalQty,
      samplingStatus,
      procurementStatus,
      productionStatus,
      qcStatus,
      timelineStatus,
      updatedAtMs,
    };
  }

  private anyToMs(raw: any): number {
    if (!raw) return 0;
    if (raw?.toDate && typeof raw.toDate === 'function') return raw.toDate().getTime() || 0;
    if (typeof raw === 'number') return raw;
    if (raw instanceof Date) return raw.getTime();
    if (typeof raw === 'object' && typeof raw.seconds === 'number') return raw.seconds * 1000;
    const parsed = Date.parse(String(raw));
    return Number.isNaN(parsed) ? 0 : parsed;
  }

  private getActionTimeLabel(actionKey: string): string {
    if (!actionKey) return '—';
    const hit = (this.timelineEntries || []).find(
      (x) => String(x.action || '').trim().toLowerCase() === String(actionKey).trim().toLowerCase()
    );
    if (!hit) return '—';
    return this.formatTimelineAt(hit);
  }

  private resolveStoreSlug(): string {
    let r: ActivatedRoute | null = this.route;
    while (r) {
      const slug = r.snapshot.paramMap.get('slug');
      if (slug) return slug;
      r = r.parent;
    }
    return '';
  }
}
