import { Directive, TemplateRef, ViewContainerRef, effect, inject, input } from '@angular/core';
import { AuthStore } from '../auth/auth.store';

@Directive({ selector: '[appHasPermission]', standalone: true })
export class HasPermissionDirective {
  private readonly template = inject(TemplateRef<unknown>);
  private readonly viewContainer = inject(ViewContainerRef);
  private readonly authStore = inject(AuthStore);

  readonly appHasPermission = input.required<string>();
  private rendered = false;

  constructor() {
    effect(() => {
      const code = this.appHasPermission();
      const allowed = this.authStore.hasPermission(code);
      if (allowed && !this.rendered) {
        this.viewContainer.createEmbeddedView(this.template);
        this.rendered = true;
      } else if (!allowed && this.rendered) {
        this.viewContainer.clear();
        this.rendered = false;
      }
    });
  }
}

@Directive({ selector: '[appHasRole]', standalone: true })
export class HasRoleDirective {
  private readonly template = inject(TemplateRef<unknown>);
  private readonly viewContainer = inject(ViewContainerRef);
  private readonly authStore = inject(AuthStore);

  readonly appHasRole = input.required<string | string[]>();
  private rendered = false;

  constructor() {
    effect(() => {
      const req = this.appHasRole();
      const list = Array.isArray(req) ? req : [req];
      const allowed = list.some((r) => this.authStore.hasRole(r));
      if (allowed && !this.rendered) {
        this.viewContainer.createEmbeddedView(this.template);
        this.rendered = true;
      } else if (!allowed && this.rendered) {
        this.viewContainer.clear();
        this.rendered = false;
      }
    });
  }
}
