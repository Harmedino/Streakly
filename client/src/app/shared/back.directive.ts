import { Directive, HostListener, inject, input } from '@angular/core';
import { Location } from '@angular/common';
import { Router } from '@angular/router';

@Directive({ selector: '[appBack]' })
export class Back {
  fallback = input.required<string>({ alias: 'appBack' });
  private readonly location = inject(Location);
  private readonly router = inject(Router);

  @HostListener('click', ['$event']) go(event: MouseEvent) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey)
      return;
    event.preventDefault();
    const previous = this.router
      .lastSuccessfulNavigation()
      ?.previousNavigation?.finalUrl?.toString()
      .split('?')[0];
    if (previous === this.fallback() && history.length > 1) this.location.back();
    else void this.router.navigateByUrl(this.fallback());
  }
}
