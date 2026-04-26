import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import {
  Firestore,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
  Timestamp,
  updateDoc,
} from '@angular/fire/firestore';
import { AuthService } from '../../services/auth.service';
import { ToastService } from '../../services/toast.service';
import { SamplingWorkflowRole, getStepTitle } from './sampling-workflow.config';

interface WorkflowTimelineEntry {
  at: any;
  byRole: SamplingWorkflowRole;
  byLabel: string;
  action: string;
  fromStage: string;
  toStage: string;
  workflowStepNo: number;
  workflowStepTitle: string;
  note?: string;
}

interface ApprovalSampleRow {
  id: string;
  styleNo: string;
  sampleName: string;
  initiatedBy: string;
  workflowStage: string;
  workflowStatus: string;
  workflowStepNo: number;
  workflowStepTitle: string;
  workflowTimeline: WorkflowTimelineEntry[];
  updatedAt?: Date | null;
}

@Component({
  selector: 'app-sampling-approvals',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './sampling-approvals.component.html',
  styleUrls: ['./sampling-approvals.component.css'],
})
export class SamplingApprovalsComponent implements OnInit {
  storeId = '';
  loading = false;
  actionLoadingId = '';
  currentWorkflowRole: SamplingWorkflowRole = 'designer_master';
  rows: ApprovalSampleRow[] = [];
  highlightedSampleId = '';

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private firestore: Firestore,
    private authService: AuthService,
    private toast: ToastService
  ) {}

  ngOnInit(): void {
    this.storeId = this.resolveStoreSlug();
    if (!this.storeId) {
      this.toast.show('Invalid store', 'error');
      return;
    }
    this.highlightedSampleId = String(this.route.snapshot.queryParamMap.get('sampleId') || '');
    void this.bootstrap();
  }

  private async bootstrap(): Promise<void> {
    this.loading = true;
    try {
      await this.resolveWorkflowRole();
      await this.loadRows();
    } finally {
      this.loading = false;
    }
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

  private normalizeRoleValue(role: string | null): string {
    return String(role || '').toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  }

  private mapRoleToSamplingWorkflowRole(role: string): SamplingWorkflowRole {
    if (role.includes('founder') || role.includes('admin') || role.includes('administrator')) return 'founder';
    if (role.includes('production master') || role.includes('production-master')) return 'production_master';
    if (
      role.includes('designer') ||
      role.includes('desinger') ||
      role.includes('designer master') ||
      role.includes('designer-master') ||
      role.includes('desinger master') ||
      role.includes('desinger-master')
    ) {
      return 'designer_master';
    }
    return 'designer_master';
  }

  private async resolveWorkflowRole(): Promise<void> {
    try {
      const uid = await this.authService.getCurrentUserId();
      let rootRole = this.normalizeRoleValue(await this.authService.getCurrentUserRole());
      let storeRole = '';
      if (uid) {
        const rootUserSnap = await getDoc(doc(this.firestore, `Users/${uid}`));
        if (rootUserSnap.exists()) {
          const rootData = rootUserSnap.data() as any;
          const roleFromRootUser = this.normalizeRoleValue(
            String(rootData?.['roleProfileName'] || rootData?.['role'] || rootData?.['userRole'] || '')
          );
          if (roleFromRootUser) {
            rootRole = roleFromRootUser;
          }

          const roleProfileId = String(rootData?.['roleProfileId'] || '').trim();
          if (roleProfileId) {
            const roleSnap = await getDoc(doc(this.firestore, `stores/${this.storeId}/roles/${roleProfileId}`));
            if (roleSnap.exists()) {
              const roleData = roleSnap.data() as any;
              const roleFromProfile = this.normalizeRoleValue(
                String(roleData?.['name'] || roleData?.['title'] || roleData?.['roleName'] || '')
              );
              if (roleFromProfile) {
                rootRole = roleFromProfile;
              }
            }
          }
        }

        const storeUserSnap = await getDoc(doc(this.firestore, `stores/${this.storeId}/users/${uid}`));
        if (storeUserSnap.exists()) {
          const data = storeUserSnap.data() as any;
          storeRole = this.normalizeRoleValue(String(data?.['roleProfileName'] || data?.['role'] || data?.['userRole'] || ''));
        }
      }
      this.currentWorkflowRole = this.mapRoleToSamplingWorkflowRole(storeRole || rootRole);
    } catch {
      this.currentWorkflowRole = 'designer_master';
    }
  }

  private async loadRows(): Promise<void> {
    const ref = collection(this.firestore, `stores/${this.storeId}/manufactureSamples`);
    const snap = await getDocs(query(ref, limit(500)));
    const rows = snap.docs.map((d) => {
      const data = d.data() as any;
      const updatedAtRaw = data?.['updatedAt']?.toDate?.() ?? data?.['updatedAt'] ?? null;
      const normalizedStage = this.normalizeStageValue(
        String(data?.['workflowStage'] ?? 'designer_master_draft'),
        Number(data?.['workflowStepNo'] || 1)
      );
      return {
        id: d.id,
        styleNo: String(data?.['styleNo'] ?? ''),
        sampleName: String(data?.['sampleName'] ?? ''),
        initiatedBy: String(data?.['initiatedBy'] ?? ''),
        workflowStage: normalizedStage,
        workflowStatus: String(data?.['workflowStatus'] ?? 'draft'),
        workflowStepNo: Number(data?.['workflowStepNo'] || 1),
        workflowStepTitle: String(data?.['workflowStepTitle'] || getStepTitle(Number(data?.['workflowStepNo'] || 1))),
        workflowTimeline: Array.isArray(data?.['workflowTimeline']) ? data['workflowTimeline'] : [],
        updatedAt: updatedAtRaw ? new Date(updatedAtRaw) : null,
      } as ApprovalSampleRow;
    });

    this.rows = rows
      .filter((r) => this.isVisibleForRole(r) || this.highlightedSampleId === r.id)
      .sort((a, b) => (b.updatedAt?.getTime() || 0) - (a.updatedAt?.getTime() || 0));
  }

  private normalizeStageValue(stageRaw: string, stepNoRaw: number): string {
    const stage = String(stageRaw || '').toLowerCase().trim();
    const stepNo = Number(stepNoRaw || 0);
    // Legacy designer stage values now map to designer master draft flow.
    if (!stage || stage === 'designer_draft') {
      if (stepNo >= 14) return 'ready_for_production_master';
      return 'designer_master_draft';
    }
    return stage;
  }

  private isVisibleForRole(row: ApprovalSampleRow): boolean {
    const stage = String(row.workflowStage || '').toLowerCase();
    const status = String(row.workflowStatus || '').toLowerCase();
    const stepNo = Number(row.workflowStepNo || 0);
    const isCompleted = stage === 'completed' || status === 'approved' || stepNo >= 20;

    if (this.currentWorkflowRole === 'designer_master') {
      return (
        stage === 'designer_master_draft' ||
        stage === 'designer_draft' ||
        stage === 'ready_for_designer_master' ||
        stage === 'designer_master_review' ||
        stage === 'color_update_requested' ||
        status === 'draft' ||
        status === 'pending_designer_master' ||
        status === 'pending_designer_master_color_update' ||
        // legacy / migrated docs without strict stage key
        (stepNo >= 6 && stepNo <= 13) ||
        (!stage && !status)
      );
    }
    if (this.currentWorkflowRole === 'production_master') {
      return (
        stage === 'ready_for_production_master' ||
        stage === 'production_review' ||
        stage === 'ready_for_founder' ||
        stage === 'completed' ||
        status === 'pending_production_master' ||
        status === 'pending_founder' ||
        status === 'approved' ||
        // legacy / migrated docs where production work is already started
        stepNo >= 14 ||
        isCompleted
      );
    }
    if (this.currentWorkflowRole === 'founder') {
      return (
        stage === 'ready_for_founder' ||
        stage === 'completed' ||
        status === 'pending_founder' ||
        status === 'approved' ||
        stepNo >= 19
      );
    }
    return false;
  }

  private canDirectApprove(row: ApprovalSampleRow): boolean {
    if (this.currentWorkflowRole !== 'designer_master') return false;
    const stage = String(row.workflowStage || '').toLowerCase();
    return stage === 'ready_for_designer_master' || stage === 'designer_master_review';
  }

  getActionLabel(row: ApprovalSampleRow): string {
    if (this.currentWorkflowRole === 'designer_master' && this.canDirectApprove(row)) {
      return 'Approve & Send To Production Manager';
    }
    if (this.currentWorkflowRole === 'production_master') {
      return 'Open For Founder Submission';
    }
    if (this.currentWorkflowRole === 'founder') {
      return 'Open For Final Decision';
    }
    return 'Open For Update';
  }

  getWorkflowStatusLabel(row: ApprovalSampleRow): string {
    const s = String(row.workflowStatus || '').trim();
    if (!s) return 'Draft';
    if (s.toLowerCase() === 'approved') return 'Approved';
    return s
      .replace(/[_-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/\b\w/g, (c) => c.toUpperCase());
  }

  getStageIndicatorLabel(row: ApprovalSampleRow): string {
    const stage = String(row.workflowStage || '').toLowerCase();
    const status = String(row.workflowStatus || '').toLowerCase();
    if (stage === 'color_update_requested' || status === 'pending_designer_master_color_update') {
      return 'Color Update Required';
    }
    if (stage === 'completed' || status === 'approved' || Number(row.workflowStepNo || 0) >= 20) {
      return 'Final Approved';
    }
    return '';
  }

  getStageIndicatorClass(row: ApprovalSampleRow): string {
    const stage = String(row.workflowStage || '').toLowerCase();
    const status = String(row.workflowStatus || '').toLowerCase();
    if (stage === 'color_update_requested' || status === 'pending_designer_master_color_update') {
      return 'is-color-update';
    }
    if (stage === 'completed' || status === 'approved' || Number(row.workflowStepNo || 0) >= 20) {
      return 'is-final-approved';
    }
    return '';
  }

  private roleDisplay(role: SamplingWorkflowRole): string {
    if (role === 'designer_master') return 'Designer Master';
    if (role === 'production_master') return 'Production Manager';
    return 'Founder';
  }

  private buildTimelineEntry(
    action: string,
    fromStage: string,
    toStage: string,
    stepNo: number,
    note: string
  ): WorkflowTimelineEntry {
    return {
      at: Timestamp.now(),
      byRole: this.currentWorkflowRole,
      byLabel: this.roleDisplay(this.currentWorkflowRole),
      action,
      fromStage,
      toStage,
      workflowStepNo: stepNo,
      workflowStepTitle: getStepTitle(stepNo),
      note,
    };
  }

  openSample(row: ApprovalSampleRow): void {
    this.router.navigate(['/stores', this.storeId, 'manufacture-sampling', 'update', row.id]);
  }

  goBackToSampling(): void {
    this.router.navigate(['/stores', this.storeId, 'manufacture-sampling']);
  }

  private async pushWorkflowNotification(
    sampleId: string,
    targetRole: 'production master',
    title: string,
    message: string
  ): Promise<void> {
    const notifId = `sampling_${sampleId}_${targetRole.replace(/\s+/g, '_')}_${Date.now()}`;
    await setDoc(
      doc(this.firestore, `stores/${this.storeId}/notifications/${notifId}`),
      {
        type: 'sampling_workflow',
        title,
        message,
        sampleId,
        targetRole,
        isRead: false,
        createdAt: new Date(),
      },
      { merge: true }
    );
  }

  async approve(row: ApprovalSampleRow): Promise<void> {
    if (!this.storeId || !row?.id) return;
    if (!this.canDirectApprove(row)) {
      this.openSample(row);
      return;
    }
    this.actionLoadingId = row.id;
    try {
      const ref = doc(this.firestore, `stores/${this.storeId}/manufactureSamples/${row.id}`);
      const timelineEntry = this.buildTimelineEntry(
        'approved_by_designer_master',
        row.workflowStage,
        'ready_for_production_master',
        13,
        'Approved and moved to production manager.'
      );
      await updateDoc(ref, {
        workflowStage: 'ready_for_production_master',
        workflowStatus: 'pending_production_master',
        workflowStepNo: 13,
        workflowStepTitle: getStepTitle(13),
        workflowTimeline: [...(row.workflowTimeline || []), timelineEntry],
        submittedByDesignerMasterAt: Timestamp.now(),
        updatedAt: Timestamp.now(),
      });
      await this.pushWorkflowNotification(
        row.id,
        'production master',
        'Sampling ready for production manager',
        `${row.sampleName || row.styleNo} approved by designer master.`
      );
      this.toast.show('Sent to Production Manager', 'success');
      await this.loadRows();
    } catch (e) {
      console.error(e);
      this.toast.show('Approval failed', 'error');
    } finally {
      this.actionLoadingId = '';
    }
  }
}
