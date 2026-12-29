import { Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthStore } from '../../core/auth/auth.store';
import { ToastService } from '../../core/services/toast.service';

@Component({
  selector: 'app-server-error',
  standalone: true,
  imports: [RouterLink],
  template: `
    <div class="min-h-[75vh] flex items-center justify-center p-4">
      <div class="card max-w-lg w-full p-8 text-center space-y-4">
        <div class="w-20 h-20 mx-auto rounded-3xl bg-error text-error-content border-2 border-base-content shadow-[4px_4px_0_var(--color-base-content)] flex items-center justify-center text-3xl font-extrabold">
          !
        </div>
        <h1 class="text-2xl font-extrabold tracking-tight">Something Went Wrong</h1>
        <p class="text-sm opacity-80">
          {{ message() }}
        </p>

        @if (correlationId()) {
          <div class="flex items-center justify-center gap-2 text-xs font-mono bg-base-200/75 border border-base-content/20 rounded-xl px-3 py-2">
            <span>Ref: {{ correlationId() }}</span>
            <button type="button" class="btn btn-ghost btn-xs" (click)="copyRef()">Copy</button>
          </div>
          <p class="text-[11px] opacity-60">
            This error has been logged securely in the Admin Audit Chain for review.
          </p>
        }

        <div class="flex flex-wrap justify-center gap-2.5 pt-2">
          <button type="button" class="btn btn-outline btn-sm rounded-xl" (click)="reload()">
            ↻ Reload Page
          </button>
          <a [routerLink]="auth.isModerator() ? '/admin' : '/discover'" class="btn btn-primary btn-sm rounded-xl">
            Go to Home
          </a>
        </div>
      </div>
    </div>
  `
})
export class ServerErrorComponent {
  readonly auth = inject(AuthStore);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);

  readonly message = signal('An unexpected error occurred while processing your request. Please try again.');
  readonly correlationId = signal('');

  constructor() {
    const state = this.router.getCurrentNavigation()?.extras?.state as
      | { message?: string; correlationId?: string }
      | undefined;
    if (state?.message) this.message.set(state.message);
    if (state?.correlationId) this.correlationId.set(state.correlationId);
  }

  copyRef(): void {
    navigator.clipboard?.writeText(this.correlationId()).then(() => this.toast.info('Reference ID copied.'));
  }

  reload(): void {
    window.location.href = this.auth.isModerator() ? '/admin' : '/discover';
  }
}
