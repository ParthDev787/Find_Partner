import { Injectable, signal } from '@angular/core';

export interface ConfirmPrompt {
  title: string;
  message: string;
  confirmLabel?: string;
  resolve: (accepted: boolean) => void;
}

@Injectable({ providedIn: 'root' })
export class ConfirmDialogService {
  readonly activePrompt = signal<ConfirmPrompt | null>(null);

  confirm(title: string, message: string, confirmLabel = 'Confirm'): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
      this.activePrompt.set({ title, message, confirmLabel, resolve });
    });
  }

  answer(accepted: boolean): void {
    const current = this.activePrompt();
    this.activePrompt.set(null);
    current?.resolve(accepted);
  }
}
