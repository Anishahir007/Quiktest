import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ManufactureVendorComponent } from './vendor.component';

describe('ManufactureVendorComponent', () => {
  let component: ManufactureVendorComponent;
  let fixture: ComponentFixture<ManufactureVendorComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ManufactureVendorComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(ManufactureVendorComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
