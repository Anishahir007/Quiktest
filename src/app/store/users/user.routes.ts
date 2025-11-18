import { Routes } from '@angular/router';
import { UserListComponent } from './user-list/user-list.component';
import { AddUserComponent } from './add-user/add-user.component';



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

 
];
