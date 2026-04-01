import { Routes } from '@angular/router';
import { AddProductComponent } from './add-product/add-product.component';
import { CollectionListComponent } from './collection-list/collection-list.component';
import { AddCollectionComponent } from './add-collection/add-collection.component';
import { CategoryListComponent } from './category-list/category-list.component';
import { AddCategoryComponent } from './add-category/add-category.component';
import { ProductsComponent } from './products.component';
import { SizeChartListComponent } from './size-chart-list/size-chart-list.component';
import { AddSizeChartComponent } from './add-size-chart/add-size-chart.component';
import { RackRowPositionComponent } from './rack-row-position/rack-row-position.component';
import { RackRowPlanGuard } from '../guards/rackrow-plan.guard';
import { moduleAccessGuard } from '../guards/module-access.guard';

export const productRoutes: Routes = [
  {
    path: '',
    component: ProductsComponent,
    data: {
      title: 'Products',
      breadcrumb: [
        { label: 'Products', link: '' }
      ]
    }
  },
  {
    path: 'add',
    component: AddProductComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'products.create',
      title: 'Add Product',
      breadcrumb: [
        { label: 'Products', link: '/products' },
        { label: 'Add', link: '' }
      ]
    }
  },
  {
    path: 'edit/:id',
    component: AddProductComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'products.edit',
      title: 'Edit Product',
      breadcrumb: [
        { label: 'Products', link: '/products' },
        { label: 'Edit', link: '' }
      ]
    }
  },
  {
    path: 'collections',
    component: CollectionListComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'products.collections.view',
      title: 'Collections',
      breadcrumb: [
        { label: 'Collections', link: '' }
      ]
    }
  },
  {
    path: 'collections/add',
    component: AddCollectionComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'products.collections.create',
      title: 'Add Collection',
      breadcrumb: [
        { label: 'Collections', link: '/products/collections' },
        { label: 'Add', link: '' }
      ]
    }
  },
  {
    path: 'collections/edit/:id',
    component: AddCollectionComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'products.collections.edit',
      title: 'Edit Collection',
      breadcrumb: [
        { label: 'Collections', link: '/products/collections' },
        { label: 'Edit', link: '' }
      ]
    }
  },
  {
    path: 'categories',
    component: CategoryListComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'products.categories.view',
      title: 'Categories',
      breadcrumb: [
        { label: 'Categories', link: '' }
      ]
    }
  },
  {
    path: 'categories/add',
    component: AddCategoryComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'products.categories.create',
      title: 'Add Category',
      breadcrumb: [
        { label: 'Categories', link: '/products/categories' },
        { label: 'Add', link: '' }
      ]
    }
  },
  {
    path: 'categories/edit/:id',
    component: AddCategoryComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'products.categories.edit',
      title: 'Edit Category',
      breadcrumb: [
        { label: 'Categories', link: '/products/categories' },
        { label: 'Edit', link: '' }
      ]
    }
  },
  {
    path: 'size-charts',
    component: SizeChartListComponent,
    data: {
      title: 'Size Charts',
      breadcrumb: [
        { label: 'Size Charts', link: '' }
      ]
    }
  },
  {
    path: 'size-charts/add',
    component: AddSizeChartComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'products.create',
      title: 'Add Size Chart',
      breadcrumb: [
        { label: 'Size Charts', link: '/products/size-charts' },
        { label: 'Add', link: '' }
      ]
    }
  },
  {
    path: 'size-charts/edit/:id',
    component: AddSizeChartComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'products.edit',
      title: 'Edit Size Chart',
      breadcrumb: [
        { label: 'Size Charts', link: '/products/size-charts' },
        { label: 'Edit', link: '' }
      ]
    }
  },
  {
    path: 'rack-row-position',
    component: RackRowPositionComponent,
    canActivate: [RackRowPlanGuard],
    data: {
      title: 'Rack & Row Position',
      breadcrumb: [
        { label: 'Rack & Row Position', link: '' }
      ]
    }
  }
];
