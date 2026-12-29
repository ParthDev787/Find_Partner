import { Component, inject } from '@angular/core';
import { Location } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AuthStore } from '../../core/auth/auth.store';

@Component({
  selector: 'app-not-found',
  standalone: true,
  imports: [RouterLink],
  template: `
    <div class="min-h-[75vh] flex items-center justify-center p-4">
      <div class="card max-w-md w-full p-8 text-center space-y-4">
        <div class="w-20 h-20 mx-auto rounded-3xl bg-accent text-accent-content border-2 border-base-content shadow-[4px_4px_0_var(--color-base-content)] flex items-center justify-center text-3xl font-extrabold">
          404
        </div>
        <h1 class="text-2xl font-extrabold tracking-tight">Page Not Found</h1>
        <p class="text-sm opacity-75">
          The page you tried to open doesn’t exist or may have been moved.
        </p>
        <div class="flex flex-wrap justify-center gap-2.5 pt-2">
          <button type="button" class="btn btn-outline btn-sm rounded-xl" (click)="goBack()">
            ← Go Back
          </button>
          <a [routerLink]="auth.isModerator() ? '/admin' : '/discover'" class="btn btn-primary btn-sm rounded-xl">
            Go to Home
          </a>
        </div>
      </div>
    </div>
  `
})
export class NotFoundComponent {
  readonly auth = inject(AuthStore);
  private readonly location = inject(Location);

  goBack(): void {
    this.location.back();
  }
}
