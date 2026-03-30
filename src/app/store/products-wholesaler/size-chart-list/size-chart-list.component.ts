import { Component, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Firestore, collectionData, collection } from '@angular/fire/firestore';
import { ToastService } from '../../../services/toast.service';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { DynamicTableComponent } from '../../dynamic-table/dynamic-table.component';

@Component({
  selector: 'app-size-chart-list',
  standalone: true,
  imports: [CommonModule, FormsModule, DynamicTableComponent],
  templateUrl: './size-chart-list.component.html',
  styleUrls: ['./size-chart-list.component.css']
})
export class SizeChartListComponent implements OnInit {
  storeId: string = '';
  sizeCharts: any[] = [];
  loading: boolean = true;

  tableColumns = [
    {
      label: 'Image',
      field: 'image',
      type: 'image',
      width: '120px'
    },
    {
      label: 'Name',
      field: 'name'
    },
    {
      label: 'Sizes',
      field: 'sizes',
      type: 'array'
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
    this.loadSizeCharts();
  }

  loadSizeCharts(): void {
    this.loading = true;
    const sizeChartRef = collection(this.firestore, `stores/${this.storeId}/sizeCharts`);
    collectionData(sizeChartRef, { idField: 'id' }).subscribe({
      next: (data) => {
        // Format sizes for display
        this.sizeCharts = data.map(chart => ({
          ...chart,
          sizes: Array.isArray(chart['sizes']) ? chart['sizes'].join(', ') : ''
        }));
        this.loading = false;
      },
      error: () => {
        this.toast.show('Failed to load size charts', 'error');
        this.loading = false;
      }
    });
  }
}

