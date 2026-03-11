import { Component, ViewEncapsulation } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterModule } from '@angular/router';

@Component({
  selector: 'app-no-access',
  standalone: true,
  imports: [CommonModule, RouterModule],
  templateUrl: './no-access.component.html',
  styleUrls: ['./no-access.component.css'],
  encapsulation: ViewEncapsulation.None,
})
export class NoAccessComponent {
  constructor(public route: ActivatedRoute) {}
}

