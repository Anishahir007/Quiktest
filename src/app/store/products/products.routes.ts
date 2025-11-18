import { Routes } from '@angular/router';
import { AddProductComponent } from './add-product/add-product.component';
import { CollectionListComponent } from './collection-list/collection-list.component';
import { AddCollectionComponent } from './add-collection/add-collection.component';
import { CategoryListComponent } from './category-list/category-list.component';
import { AddCategoryComponent } from './add-category/add-category.component';
import { ProductsComponent } from './products.component';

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
    data: {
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
    data: {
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
    data: {
      title: 'Collections',
      breadcrumb: [
        { label: 'Collections', link: '' }
      ]
    }
  },
  {
    path: 'collections/add',
    component: AddCollectionComponent,
    data: {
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
    data: {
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
    data: {
      title: 'Categories',
      breadcrumb: [
        { label: 'Categories', link: '' }
      ]
    }
  },
  {
    path: 'categories/add',
    component: AddCategoryComponent,
    data: {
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
    data: {
      title: 'Edit Category',
      breadcrumb: [
        { label: 'Categories', link: '/products/categories' },
        { label: 'Edit', link: '' }
      ]
    }
  }
];
