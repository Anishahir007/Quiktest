import { Component, OnInit, ViewEncapsulation, inject } from '@angular/core';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { CommonModule } from '@angular/common';
import { RoleService } from '../../../services/role.service';
import { ToastService } from '../../../services/toast.service';
import type { RoleModuleDef } from '../../../services/role-modules.config';

@Component({
  selector: 'app-role-detail',
  standalone: true,
  imports: [CommonModule, RouterModule],
  templateUrl: './role-detail.component.html',
  styleUrls: ['./role-detail.component.css'],
  encapsulation: ViewEncapsulation.None
})
export class RoleDetailComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private roleService = inject(RoleService);
  private toast = inject(ToastService);

  storeSlug = '';
  roleId = '';
  roleName = '';
  moduleKeys: string[] = [];
  moduleLabels: { key: string; label: string }[] = [];
  loading = true;

  ngOnInit(): void {
    this.storeSlug =
      this.route.parent?.parent?.parent?.snapshot.paramMap.get('slug') ??
      this.route.parent?.parent?.snapshot.paramMap.get('slug') ??
      this.route.parent?.snapshot.paramMap.get('slug') ??
      '';
    this.roleId = this.route.snapshot.paramMap.get('id') ?? '';
    if (!this.storeSlug || !this.roleId) {
      this.toast.show('Invalid route', 'error');
      this.router.navigate(['/not-found']);
      return;
    }
    void this.loadRole();
  }

  private async loadRole(): Promise<void> {
    try {
      const [role, defs] = await Promise.all([
        this.roleService.getRole(this.storeSlug, this.roleId),
        this.roleService.getModuleDefsForStore(this.storeSlug)
      ]);
      if (!role) {
        this.toast.show('Role not found', 'error');
        this.router.navigate(['../../'], { relativeTo: this.route });
        return;
      }
      this.roleName = role.name || '';
      this.moduleKeys = role.modules || [];
      const keyToLabel = new Map(defs.map((d) => [d.key, d.label]));
      this.moduleLabels = this.moduleKeys.map((key) => ({ key, label: keyToLabel.get(key) || key }));
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to load role', 'error');
    } finally {
      this.loading = false;
    }
  }
}
