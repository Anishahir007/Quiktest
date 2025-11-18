import { ComponentFixture, TestBed } from '@angular/core/testing';

import { DomainManagementComponent } from './domain-management.component';

describe('DomainManagementComponent', () => {
  let component: DomainManagementComponent;
  let fixture: ComponentFixture<DomainManagementComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DomainManagementComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(DomainManagementComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
