import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CrmOverviewComponent } from './crm-overview.component';

describe('CrmOverviewComponent', () => {
  let component: CrmOverviewComponent;
  let fixture: ComponentFixture<CrmOverviewComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CrmOverviewComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(CrmOverviewComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});

