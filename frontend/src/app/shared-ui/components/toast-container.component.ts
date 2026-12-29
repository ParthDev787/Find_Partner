import { Component, inject } from '@angular/core';
import { ToastService } from '../../core/services/toast.service';

@Component({
  selector: 'app-toast-container',
  standalone: true,
  template: `
    <div class="toast toast-end toast-top z-50 gap-2">
      @for (t of toast.toasts(); track t.id) {
        <div class="alert shadow-lg max-w-sm"
             [class.alert-success]="t.kind === 'success'"
             [class.alert-error]="t.kind === 'error'"
             [class.alert-warning]="t.kind === 'warning'"
             [class.alert-info]="t.kind === 'info'">
          <span class="text-sm font-medium">{{ t.text }}</span>
          <button type="button" class="btn btn-xs btn-ghost" (click)="toast.dismiss(t.id)">✕</button>
        </div>
      }
    </div>
  `
})
export class ToastContainerComponent {
  readonly toast = inject(ToastService);
}
