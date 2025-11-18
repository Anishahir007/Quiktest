import { ComponentFixture, TestBed } from '@angular/core/testing';

import { AbandonedOrdersComponent } from './abandoned-orders.component';

describe('AbandonedOrdersComponent', () => {
  let component: AbandonedOrdersComponent;
  let fixture: ComponentFixture<AbandonedOrdersComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AbandonedOrdersComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(AbandonedOrdersComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
