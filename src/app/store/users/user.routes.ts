import { Routes } from '@angular/router';
import { UserListComponent } from './user-list/user-list.component';
import { AddUserComponent } from './add-user/add-user.component';
import { CouponListComponent } from './coupon-list/coupon-list.component';
import { AddCouponComponent } from './add-coupon/add-coupon.component';



export const userRoute: Routes = [
  {
    path: '',
    component: UserListComponent,
    data: {
      title: 'Users',
      breadcrumb: [
        { label: 'Users', link: '' }
      ]
    }
  },
  {
    path: 'add',
    component: AddUserComponent,
    data: {
      title: 'Add User',
      breadcrumb: [
        { label: 'Users', link: '/users' },
        { label: 'Add', link: '' }
      ]
    }
  },
  {
    path: 'add/:id',
    component: AddUserComponent,
    data: {
      title: 'Edit User',
      breadcrumb: [
        { label: 'Users', link: '/users' },
        { label: 'Edit', link: '' }
      ]
    }
  },
  {
    path: 'coupons',
    component: CouponListComponent,
    data: {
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
    data: {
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
    data: {
      title: 'Edit Coupon',
      breadcrumb: [
        { label: 'Users', link: '/users' },
        { label: 'Coupons', link: '/users/coupons' },
        { label: 'Edit', link: '' }
      ]
    }
  },

 
];
