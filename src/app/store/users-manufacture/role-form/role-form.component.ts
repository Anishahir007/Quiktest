import { Component, OnInit, ViewEncapsulation, inject, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, NgForm } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { RoleService } from '../../../services/role.service';
import { ToastService } from '../../../services/toast.service';
import {
  ACCOUNTS_WORKSPACE_KEY,
  LEGACY_ACCOUNTS_MODULE_KEYS,
  type RoleModuleDef
} from '../../../services/role-modules.config';

interface RolePreset {
  name: string;
  mainAccess: string[];
  modules: string[];
}

@Component({
  selector: 'app-role-form',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './role-form.component.html',
  styleUrls: ['./role-form.component.css'],
  encapsulation: ViewEncapsulation.None
})
export class RoleFormComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private roleService = inject(RoleService);
  private toast = inject(ToastService);

  storeSlug = '';
  roleId: string | null = null;
  isEdit = computed(() => !!this.roleId);

  loading = true;
  saving = false;

  name = '';
  selectedRolePresetName = '';
  selectedModules: Set<string> = new Set();
  groupedModules: { group: string; modules: RoleModuleDef[] }[] = [];
  rolePresets: RolePreset[] = [
    {
      name: 'Sales Manager',
      mainAccess: ['Team sales operations', 'Lead and order supervision', 'Sales reports'],
      modules: ['dashboard', 'pos', 'crm.view', 'crm.create', 'crm.edit', 'crm.bulkAssign', 'crm.bulkUpload', 'crm.reports', 'orders.view', 'orders.create', 'orders.modify', 'orders.return', 'orders.draft', 'reports', 'sales-person-report']
    },
    {
      name: 'Sales Person',
      mainAccess: ['Lead handling', 'Order creation', 'Counter billing (POS)'],
      modules: [
        'dashboard',
        'pos',
        'crm.view',
        'crm.create',
        'crm.edit',
        'orders.view',
        'orders.create',
        'orders.modify',
        'orders.return',
        'manufacture-purchase.agents.create'
      ]
    },
    {
      name: 'Account Manager',
      mainAccess: ['Payment approvals', 'Returns and credit notes', 'Finance reports'],
      modules: ['dashboard', 'orders.view', 'orders.creditNotes', 'orders.paymentApprovals', 'reports', 'gst-report', 'credit-management']
    },
    {
      name: 'Account Executive',
      mainAccess: ['Payment approvals', 'Billing support', 'Returns and credit notes'],
      modules: ['dashboard', 'orders.view', 'orders.creditNotes', 'orders.paymentApprovals', 'reports', 'gst-report', 'credit-management']
    },
    {
      name: 'Inventory Clerk',
      mainAccess: ['Stock and catalog upkeep', 'Purchase entries', 'Inventory support'],
      modules: [
        'dashboard',
        'products.view',
        'products.create',
        'products.edit',
        'products.categories.view',
        'products.categories.create',
        'products.categories.edit',
        'products.collections.view',
        'products.collections.create',
        'products.collections.edit',
        'products.sizeCharts',
        'products.rackRow',
        'purchase.view',
        'purchase.create',
        'purchase.edit',
        'purchase.returns',
        'purchase.vendors',
        'purchase.agents',
        'manufacture-inventory'
      ]
    },
    {
      name: 'Designer Master',
      mainAccess: ['Process stage review', 'Sampling approval queue', 'Forward to production master'],
      modules: [
        'dashboard',
        'manufacture-sampling',
        'manufacture-sampling-approvals'
      ]
    },
    {
      name: 'Production Master',
      mainAccess: ['Final sample approval', 'Production-ready validation', 'End-to-end sampling updates'],
      modules: [
        'dashboard',
        'manufacture-sampling',
        'manufacture-sampling-approvals',
        'manufacture-job-cards'
      ]
    }
  ];

  ngOnInit(): void {
    this.storeSlug =
      this.route.parent?.parent?.parent?.snapshot.paramMap.get('slug') ??
      this.route.parent?.parent?.snapshot.paramMap.get('slug') ??
      this.route.parent?.snapshot.paramMap.get('slug') ??
      '';
    if (!this.storeSlug) {
      this.toast.show('Invalid store', 'error');
      this.router.navigate(['/not-found']);
      return;
    }
    this.roleId = this.route.snapshot.paramMap.get('id');
    void this.loadFormData();
  }

  private async loadFormData(): Promise<void> {
    try {
      this.groupedModules = await this.roleService.getModulesForRoleForm(this.storeSlug);
      if (this.roleId) {
        const role = await this.roleService.getRole(this.storeSlug, this.roleId);
        if (!role) {
          this.toast.show('Role not found', 'error');
          this.router.navigate(['../../'], { relativeTo: this.route });
          return;
        }
        this.name = role.name || '';
        this.selectedModules = new Set(role.modules || []);
        this.normalizeAccountsWorkspaceSelection();
      }
      this.syncPresetByName();
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to load form', 'error');
    } finally {
      this.loading = false;
    }
  }

  private normalizeRoleName(value: string): string {
    return String(value || '')
      .toLowerCase()
      .replace(/[_-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  private syncPresetByName(): void {
    const match = this.rolePresets.find(
      (p) => this.normalizeRoleName(p.name) === this.normalizeRoleName(this.name)
    );
    this.selectedRolePresetName = match?.name || '';
  }

  onRolePresetPick(name: string): void {
    this.selectedRolePresetName = name || '';
    if (!name) return;
    this.name = name;
  }

  onRoleNameInput(): void {
    this.syncPresetByName();
  }

  get matchedRolePreset(): RolePreset | null {
    if (this.selectedRolePresetName) {
      return this.rolePresets.find((p) => p.name === this.selectedRolePresetName) || null;
    }
    return this.rolePresets.find(
      (p) => this.normalizeRoleName(p.name) === this.normalizeRoleName(this.name)
    ) || null;
  }

  private get availableModuleKeys(): Set<string> {
    return new Set(this.groupedModules.flatMap((g) => g.modules.map((m) => m.key)));
  }

  /**
   * Collapse former per-ledger account modules into the single Accounts workspace tick in the UI.
   */
  private normalizeAccountsWorkspaceSelection(): void {
    const s = new Set(this.selectedModules);
    const hasWorkspace = s.has(ACCOUNTS_WORKSPACE_KEY);
    const hasLegacy = LEGACY_ACCOUNTS_MODULE_KEYS.some((k) => s.has(k));
    if (!hasWorkspace && !hasLegacy) return;
    for (const k of LEGACY_ACCOUNTS_MODULE_KEYS) s.delete(k);
    s.add(ACCOUNTS_WORKSPACE_KEY);
    this.selectedModules = s;
  }

  private modulesForSave(): string[] {
    const s = new Set(this.selectedModules);
    if (s.has(ACCOUNTS_WORKSPACE_KEY)) {
      LEGACY_ACCOUNTS_MODULE_KEYS.forEach((k) => s.delete(k));
    }
    return Array.from(s);
  }

  get recommendedModuleLabels(): string[] {
    const preset = this.matchedRolePreset;
    if (!preset) return [];
    const moduleLabelMap = new Map(
      this.groupedModules.flatMap((g) => g.modules.map((m) => [m.key, m.label] as [string, string]))
    );
    const available = this.availableModuleKeys;
    return preset.modules
      .filter((k) => available.has(k))
      .map((k) => moduleLabelMap.get(k) || k);
  }

  applyRecommendedAccess(): void {
    const preset = this.matchedRolePreset;
    if (!preset) return;
    const available = this.availableModuleKeys;
    const next = preset.modules.filter((m) => available.has(m));
    this.selectedModules = new Set(next);
    this.toast.show('Recommended module access applied', 'success');
  }

  toggleModule(key: string): void {
    if (this.selectedModules.has(key)) {
      this.selectedModules.delete(key);
    } else {
      this.selectedModules.add(key);
    }
    this.selectedModules = new Set(this.selectedModules);
  }

  isChecked(key: string): boolean {
    return this.selectedModules.has(key);
  }

  async onSubmit(f: NgForm): Promise<void> {
    if (this.saving || !this.name.trim()) {
      if (!this.name.trim()) this.toast.show('Enter role name', 'error');
      return;
    }
    this.saving = true;
    try {
      const modules = this.modulesForSave();
      await this.roleService.saveRole(this.storeSlug, { name: this.name.trim(), modules }, this.roleId ?? undefined);
      this.toast.show(this.isEdit() ? 'Role updated' : 'Role created', 'success');
      this.router.navigate(['../'], { relativeTo: this.route });
    } catch (e) {
      console.error(e);
      const message = (e as any)?.message || 'Failed to save role';
      this.toast.show(message, 'error');
    } finally {
      this.saving = false;
    }
  }

  trackGroup(_index: number, g: { group: string }): string {
    return g.group;
  }

  trackModuleKey(_index: number, m: RoleModuleDef): string {
    return m.key;
  }
}
