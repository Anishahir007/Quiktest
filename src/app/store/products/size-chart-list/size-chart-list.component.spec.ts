import { ComponentFixture, TestBed } from '@angular/core/testing';

import { SizeChartListComponent } from './size-chart-list.component';

describe('SizeChartListComponent', () => {
  let component: SizeChartListComponent;
  let fixture: ComponentFixture<SizeChartListComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SizeChartListComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(SizeChartListComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});


