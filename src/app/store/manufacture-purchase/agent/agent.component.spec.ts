import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ManufactureAgentComponent } from './agent.component';

describe('ManufactureAgentComponent', () => {
  let component: ManufactureAgentComponent;
  let fixture: ComponentFixture<ManufactureAgentComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ManufactureAgentComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(ManufactureAgentComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});

