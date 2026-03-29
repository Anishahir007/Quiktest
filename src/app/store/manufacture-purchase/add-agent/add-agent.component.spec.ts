import { ComponentFixture, TestBed } from '@angular/core/testing';

import { AddManufactureAgentComponent } from './add-agent.component';

describe('AddManufactureAgentComponent', () => {
  let component: AddManufactureAgentComponent;
  let fixture: ComponentFixture<AddManufactureAgentComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AddManufactureAgentComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(AddManufactureAgentComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});

