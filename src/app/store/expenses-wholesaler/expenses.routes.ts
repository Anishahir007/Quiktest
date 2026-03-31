import { Routes } from '@angular/router';
import { ExpensesComponent } from './expenses.component';
import { AddExpenseComponent } from './add-expense/add-expense.component';
import { ViewExpenseComponent } from './view-expense/view-expense.component';
import { moduleAccessGuard } from '../guards/module-access.guard';

export const expensesRoutes: Routes = [
  {
    path: '',
    component: ExpensesComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'expenses.view',
      title: 'Expenses',
      breadcrumb: [
        { label: 'Expenses', link: '' }
      ]
    }
  },
  {
    path: 'add',
    component: AddExpenseComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'expenses.edit',
      title: 'Add Expense',
      breadcrumb: [
        { label: 'Expenses', link: '/expenses' },
        { label: 'Add', link: '' }
      ]
    }
  },
  {
    path: 'view/:id',
    component: ViewExpenseComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'expenses.view',
      title: 'View Expense',
      breadcrumb: [
        { label: 'Expenses', link: '/expenses' },
        { label: 'View', link: '' }
      ]
    }
  }
];

