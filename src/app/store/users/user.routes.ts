import { Routes } from '@angular/router';
import { UserListComponent } from './user-list/user-list.component';
import { AddUserComponent } from './add-user/add-user.component';
import { CouponListComponent } from './coupon-list/coupon-list.component';
import { AddCouponComponent } from './add-coupon/add-coupon.component';
import { RolesListComponent } from './roles-list/roles-list.component';
import { RoleFormComponent } from './role-form/role-form.component';
import { RoleDetailComponent } from './role-detail/role-detail.component';
import { moduleAccessGuard } from '../guards/module-access.guard';



export const userRoute: Routes = [
  {
    path: '',
    component: UserListComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'users.view',
      title: 'Users',
      breadcrumb: [
        { label: 'Users', link: '' }
      ]
    }
  },
  {
    path: 'add',
    component: AddUserComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'users.edit',
      title: 'Add User',
      breadcrumb: [
        { label: 'Users', link: '/users' },
        { label: 'Add', link: '' }
      ]
    }
  },
  {
    path: 'edit/:id',
    component: AddUserComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'users.edit',
      title: 'Edit User',
      breadcrumb: [
        { label: 'Users', link: '/users' },
        { label: 'Edit', link: '' }
      ]
    }
  },
  {
    path: 'roles',
    component: RolesListComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'users.edit',
      title: 'Roles',
      breadcrumb: [
        { label: 'Users', link: '/users' },
        { label: 'Roles', link: '' }
      ]
    }
  },
  {
    path: 'roles/add',
    component: RoleFormComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'users.edit',
      title: 'Create Role',
      breadcrumb: [
        { label: 'Users', link: '/users' },
        { label: 'Roles', link: '/users/roles' },
        { label: 'Create', link: '' }
      ]
    }
  },
  {
    path: 'roles/edit/:id',
    component: RoleFormComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'users.edit',
      title: 'Edit Role',
      breadcrumb: [
        { label: 'Users', link: '/users' },
        { label: 'Roles', link: '/users/roles' },
        { label: 'Edit', link: '' }
      ]
    }
  },
  {
    path: 'roles/:id',
    component: RoleDetailComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'users.edit',
      title: 'View Role',
      breadcrumb: [
        { label: 'Users', link: '/users' },
        { label: 'Roles', link: '/users/roles' },
        { label: 'View', link: '' }
      ]
    }
  },
  {
    path: 'coupons',
    component: CouponListComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'users.coupons',
      title: 'Coupons',
      breadcrumb: [
        { label: 'Users', link: '/users' },
        { label: 'Coupons', link: '' }
      ]
    }
  },
  {
    path: 'coupons/add',
    component: AddCouponComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'users.coupons',
      title: 'Add Coupon',
      breadcrumb: [
        { label: 'Users', link: '/users' },
        { label: 'Coupons', link: '/users/coupons' },
        { label: 'Add', link: '' }
      ]
    }
  },
  {
    path: 'coupons/add/:id',
    component: AddCouponComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'users.coupons',
      title: 'Edit Coupon',
      breadcrumb: [
        { label: 'Users', link: '/users' },
        { label: 'Coupons', link: '/users/coupons' },
        { label: 'Edit', link: '' }
      ]
    }
  },

 
];
