import { Directive, ElementRef, OnDestroy } from '@angular/core';

/** Stops wheel / touchpad scroll from changing number input values (browser default). */
@Directive({
  standalone: true,
  selector: 'input[type=number][appSuppressNumberWheel]'
})
export class SuppressNumberWheelDirective implements OnDestroy {
  private readonly el: HTMLInputElement;

  private readonly onWheel: (event: WheelEvent) => void = (event) => {
    event.preventDefault();
  };

  constructor(elRef: ElementRef<HTMLInputElement>) {
    this.el = elRef.nativeElement;
    this.el.addEventListener('wheel', this.onWheel, { passive: false });
  }

  ngOnDestroy(): void {
    this.el.removeEventListener('wheel', this.onWheel);
  }
}
