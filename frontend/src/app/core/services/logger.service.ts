import { HttpBackend, HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { environment } from '../../../environments/environment';
import { ApiEndpoints } from '../api-client/api-endpoints';
import { AuthStore } from '../auth/auth.store';

@Injectable({ providedIn: 'root' })
export class LoggerService {
  private readonly bareHttp = new HttpClient(inject(HttpBackend));
  private readonly authStore = inject(AuthStore);

  logInfo(message: string, correlationId?: string): void {
    this.send('info', message, correlationId);
  }

  logWarn(message: string, correlationId?: string): void {
    this.send('warning', message, correlationId);
  }

  logError(message: string, correlationId?: string): void {
    this.send('error', message, correlationId);
  }

  private send(level: string, message: string, correlationId?: string): void {
    const url = typeof window !== 'undefined' ? window.location.pathname : '';
    const headers: Record<string, string> = { 'X-FinalDating-Portal': 'Website' };
    const token = this.authStore.token();
    if (token) headers['Authorization'] = `Bearer ${token}`;

    this.bareHttp.post(
      `${environment.websiteApiBaseUrl}/${ApiEndpoints.logs}`,
      { level, message, correlationId, url },
      { headers }
    ).subscribe({ error: () => {} });
  }
}
