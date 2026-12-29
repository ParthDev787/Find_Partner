import { Component, inject } from '@angular/core';
import { ConfirmDialogService } from '../../core/services/confirm-dialog.service';

@Component({
  selector: 'app-confirm-dialog',
  standalone: true,
  template: `
    @if (dialog.activePrompt(); as prompt) {
      <div class="modal modal-open z-50">
        <div class="modal-box">
          <h3 class="font-bold text-lg">{{ prompt.title }}</h3>
          <p class="py-3 text-sm opacity-80">{{ prompt.message }}</p>
          <div class="modal-action">
            <button type="button" class="btn btn-ghost btn-sm" (click)="dialog.answer(false)">Cancel</button>
            <button type="button" class="btn btn-primary btn-sm" (click)="dialog.answer(true)">
              {{ prompt.confirmLabel || 'Confirm' }}
            </button>
          </div>
        </div>
      </div>
    }
  `
})
export class ConfirmDialogComponent {
  readonly dialog = inject(ConfirmDialogService);
}
