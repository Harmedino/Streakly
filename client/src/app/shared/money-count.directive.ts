import { Directive, ElementRef, Renderer2, effect, inject, input } from '@angular/core';
import { naira } from '../core/utils/finance';

@Directive({ selector: '[appMoneyCount]' })
export class MoneyCount {
  readonly amount = input.required<number>({ alias: 'appMoneyCount' });
  readonly currency = input<string>();
  private readonly host = inject(ElementRef<HTMLElement>).nativeElement;
  private readonly renderer = inject(Renderer2);
  private displayed = 0;

  constructor() {
    effect((onCleanup) => {
      const target = this.amount();
      const currency = this.currency();
      this.renderer.setAttribute(this.host, 'aria-label', naira(target, currency));
      const render = (value: number) => {
        this.displayed = value;
        this.renderer.setProperty(this.host, 'textContent', naira(Math.round(value), currency));
      };
      if (
        typeof window === 'undefined' ||
        window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
        this.displayed === target
      ) {
        render(target);
        return;
      }
      const start = this.displayed;
      const beginning = performance.now();
      let frame: number;
      const tick = (time: number) => {
        const elapsed = Math.min(1, (time - beginning) / 430);
        render(elapsed === 1 ? target : start + (target - start) * (1 - (1 - elapsed) ** 3));
        if (elapsed < 1) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
      onCleanup(() => cancelAnimationFrame(frame));
    });
  }
}
