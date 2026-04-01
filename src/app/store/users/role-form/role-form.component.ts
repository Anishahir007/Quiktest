import { Component, OnInit, OnDestroy, ViewEncapsulation, inject, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, NgForm } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { RoleService } from '../../../services/role.service';
import { ToastService } from '../../../services/toast.service';
import type { RoleModuleDef } from '../../../services/role-modules.config';
import type { RoleWithId } from '../../../services/role.service';
import { Subscription } from 'rxjs';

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
export class RoleFormComponent implements OnInit, OnDestroy {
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
  private rolesSub?: Subscription;
  private dynamicRolePresets: RolePreset[] = [];
  private readonly baseRolePresets: RolePreset[] = [
    {
      name: 'Sales Manager',
      mainAccess: ['Team sales operations', 'Lead and order supervision', 'Sales reports'],
      modules: ['dashboard', 'pos', 'crm.view', 'crm.create', 'crm.edit', 'crm.bulkAssign', 'crm.bulkUpload', 'crm.reports', 'orders.view', 'orders.create', 'orders.modify', 'orders.return', 'orders.draft', 'reports', 'sales-person-report']
    },
    {
      name: 'Sales Person',
      mainAccess: ['Lead handling', 'Order creation', 'Counter billing (POS)'],
      modules: ['dashboard', 'pos', 'crm.view', 'crm.create', 'crm.edit', 'orders.view', 'orders.create', 'orders.modify', 'orders.return']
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
        'manufacture-inventory',
        'expenses.view',
        'expenses.edit'
      ]
    }
  ];

  get rolePresets(): RolePreset[] {
    const byName = new Map<string, RolePreset>();
    for (const p of this.baseRolePresets) byName.set(this.normalizeRoleName(p.name), p);
    for (const p of this.dynamicRolePresets) {
      const k = this.normalizeRoleName(p.name);
      if (!byName.has(k)) byName.set(k, p);
    }
    return Array.from(byName.values()).sort((a, b) => a.name.localeCompare(b.name));
  }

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

  ngOnDestroy(): void {
    this.rolesSub?.unsubscribe();
  }

  private async loadFormData(): Promise<void> {
    try {
      this.groupedModules = await this.roleService.getModulesForRoleForm(this.storeSlug);
      this.bindDynamicRolePresets();
      if (this.roleId) {
        const role = await this.roleService.getRole(this.storeSlug, this.roleId);
        if (!role) {
          this.toast.show('Role not found', 'error');
          this.router.navigate(['../../'], { relativeTo: this.route });
          return;
        }
        this.name = role.name || '';
        this.selectedModules = new Set(role.modules || []);
      }
      this.syncPresetByName();
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to load form', 'error');
    } finally {
      this.loading = false;
    }
  }

  private bindDynamicRolePresets(): void {
    this.rolesSub?.unsubscribe();
    this.rolesSub = this.roleService.getRoles$(this.storeSlug).subscribe({
      next: (roles) => {
        this.dynamicRolePresets = (roles || [])
          .filter((r: RoleWithId) => !!String(r?.name || '').trim())
          .map((r: RoleWithId) => this.roleToPreset(r));
        this.syncPresetByName();
      },
      error: () => {
        this.dynamicRolePresets = [];
      }
    });
  }

  private roleToPreset(role: RoleWithId): RolePreset {
    const available = new Set(this.groupedModules.flatMap((g) => g.modules.map((m) => m.key)));
    const moduleLabelMap = new Map(
      this.groupedModules.flatMap((g) => g.modules.map((m) => [m.key, m.label] as [string, string]))
    );
    const modules = (role.modules || []).filter((m) => available.has(m));
    const mainAccess = modules.slice(0, 3).map((m) => moduleLabelMap.get(m) || m);
    return {
      name: role.name,
      mainAccess: mainAccess.length ? mainAccess : ['Custom access from saved role'],
      modules
    };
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
      const modules = Array.from(this.selectedModules);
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
