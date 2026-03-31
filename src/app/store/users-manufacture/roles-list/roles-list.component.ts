import { Component, OnInit, ViewEncapsulation } from '@angular/core';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { CommonModule } from '@angular/common';
import { RoleService, RoleWithId } from '../../../services/role.service';
import { ToastService } from '../../../services/toast.service';

@Component({
  selector: 'app-roles-list',
  standalone: true,
  imports: [CommonModule, RouterModule],
  templateUrl: './roles-list.component.html',
  styleUrls: ['./roles-list.component.css'],
  encapsulation: ViewEncapsulation.None
})
export class RolesListComponent implements OnInit {
  storeSlug = '';
  roles: RoleWithId[] = [];
  loading = true;
  deletingId: string | null = null;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private roleService: RoleService,
    private toast: ToastService
  ) {}

  ngOnInit(): void {
    this.storeSlug =
      this.route.parent?.parent?.snapshot.paramMap.get('slug') ??
      this.route.parent?.snapshot.paramMap.get('slug') ??
      '';
    if (!this.storeSlug) {
      this.toast.show('Invalid store', 'error');
      this.router.navigate(['/not-found']);
      return;
    }
    this.roleService.getRoles$(this.storeSlug).subscribe({
      next: (list) => {
        this.roles = list || [];
        this.loading = false;
      },
      error: () => {
        this.toast.show('Failed to load roles', 'error');
        this.loading = false;
      }
    });
  }

  async deleteRole(role: RoleWithId): Promise<void> {
    if (!confirm(`Delete role "${role.name}"? This may affect users assigned to this role.`)) return;
    this.deletingId = role.id;
    try {
      await this.roleService.deleteRole(this.storeSlug, role.id);
      this.toast.show('Role deleted', 'success');
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to delete role', 'error');
    } finally {
      this.deletingId = null;
    }
  }

  trackById(_index: number, r: RoleWithId): string {
    return r.id;
  }
}
