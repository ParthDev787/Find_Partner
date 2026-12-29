import { ErrorHandler, Injectable, Injector } from '@angular/core';
import { LoggerService } from './logger.service';
import { ToastService } from './toast.service';

@Injectable()
export class GlobalErrorHandler implements ErrorHandler {
  private lastLogAt = 0;

  constructor(private readonly injector: Injector) {}

  handleError(error: unknown): void {
    const err = error as { message?: string; stack?: string };
    const message = err?.message || String(error || 'Unexpected client error');
    const correlationId = typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `ui-${Date.now()}`;

    // Always surface locally for debugging
    console.error(`[FindRightPerson Error ${correlationId}]`, error);

    // Rate-limit backend log writes so render loops never spam the audit chain
    const now = Date.now();
    if (now - this.lastLogAt > 1500) {
      this.lastLogAt = now;
      try {
        const logger = this.injector.get(LoggerService);
        logger.logError(`UI Error: ${message}`, correlationId);
      } catch {}

      try {
        const toast = this.injector.get(ToastService);
        toast.error('Something went wrong on this screen. Our team logged the issue.');
      } catch {}
    }
  }
}
