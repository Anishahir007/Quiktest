import { ComponentFixture, TestBed } from '@angular/core/testing';

import { WholesalerDashboardComponent } from './wholesaler-dashboard.component';

describe('WholesalerDashboardComponent', () => {
  let component: WholesalerDashboardComponent;
  let fixture: ComponentFixture<WholesalerDashboardComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [WholesalerDashboardComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(WholesalerDashboardComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
