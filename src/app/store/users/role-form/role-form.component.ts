import { Component, OnInit, ViewEncapsulation, inject, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, NgForm } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { RoleService } from '../../../services/role.service';
import { ToastService } from '../../../services/toast.service';
import type { RoleModuleDef } from '../../../services/role-modules.config';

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
  selectedModules: Set<string> = new Set();
  groupedModules: { group: string; modules: RoleModuleDef[] }[] = [];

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
      }
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to load form', 'error');
    } finally {
      this.loading = false;
    }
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
      this.toast.show('Failed to save role', 'error');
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
