import { ComponentFixture, TestBed } from '@angular/core/testing';

import { AddManufactureVendorComponent } from './add-vendor.component';

describe('AddManufactureVendorComponent', () => {
  let component: AddManufactureVendorComponent;
  let fixture: ComponentFixture<AddManufactureVendorComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AddManufactureVendorComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(AddManufactureVendorComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
