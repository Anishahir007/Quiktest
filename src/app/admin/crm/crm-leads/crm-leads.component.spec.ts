import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CrmLeadsComponent } from './crm-leads.component';

describe('CrmLeadsComponent', () => {
  let component: CrmLeadsComponent;
  let fixture: ComponentFixture<CrmLeadsComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CrmLeadsComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(CrmLeadsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});

