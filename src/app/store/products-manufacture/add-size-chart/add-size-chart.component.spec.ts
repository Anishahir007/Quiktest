import { ComponentFixture, TestBed } from '@angular/core/testing';

import { AddSizeChartComponent } from './add-size-chart.component';

describe('AddSizeChartComponent', () => {
  let component: AddSizeChartComponent;
  let fixture: ComponentFixture<AddSizeChartComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AddSizeChartComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(AddSizeChartComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});


