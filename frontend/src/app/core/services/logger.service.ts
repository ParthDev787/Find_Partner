import { HttpBackend, HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { environment } from '../../../environments/environment';
import { ApiEndpoints } from '../api-client/api-endpoints';

@Injectable({ providedIn: 'root' })
export class LoggerService {
  private readonly bareHttp = new HttpClient(inject(HttpBackend));

  logInfo(message: string, correlationId?: string): void {
    this.send('info', message, correlationId);
  }

  logError(message: string, correlationId?: string): void {
    this.send('error', message, correlationId);
  }

  private send(level: string, message: string, correlationId?: string): void {
    const url = typeof window !== 'undefined' ? window.location.pathname : '';
    this.bareHttp.post(
      `${environment.websiteApiBaseUrl}/${ApiEndpoints.logs}`,
      { level, message, correlationId, url },
      { headers: { 'X-FinalDating-Portal': 'Website' } }
    ).subscribe({ error: () => {} });
  }
}
