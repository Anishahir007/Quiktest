import { Component, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Firestore, collectionData, collection } from '@angular/fire/firestore';
import { ToastService } from '../../../services/toast.service';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { DynamicTableComponent } from '../../dynamic-table/dynamic-table.component';
@Component({
  selector: 'app-category-list',
  standalone: true,
  imports: [CommonModule,FormsModule, DynamicTableComponent],
  templateUrl: './category-list.component.html',
  styleUrl: './category-list.component.css'
})
export class CategoryListComponent {

  storeId: string = '';
  categories: any[] = [];
  loading: boolean = true;

  tableColumns = [
    {
      label: 'Image',
      field: 'photos',
      type: 'image',
      width: '80px'
    },
    {
      label: 'Name',
      field: 'name'
    },
    {
      label: 'Description',
      field: 'description'
    }
  ];

  constructor(
    private route: ActivatedRoute,
    private firestore: Firestore,
    private toast: ToastService
  ) {}

  ngOnInit(): void {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    if (!slug) {
      alert('Invalid store ID');
      return;
    }
    this.storeId = slug;
    this.loadCategories();
  }

  loadCategories(): void {
    this.loading = true;
    const categoryRef = collection(this.firestore, `stores/${this.storeId}/category`);
    collectionData(categoryRef, { idField: 'id' }).subscribe({
      next: (data) => {
        this.categories = data;
        this.loading = false;
      },
      error: () => {
        this.toast.show('Failed to load categories', 'error');
        this.loading = false;
      }
    });
  }

}
