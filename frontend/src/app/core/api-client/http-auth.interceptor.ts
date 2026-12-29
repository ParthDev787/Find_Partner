import { HttpBackend, HttpClient, HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, switchMap, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiEndpoints } from './api-endpoints';
import { ApiEnvelope } from './api-result.model';
import { AuthStore } from '../auth/auth.store';
import { AuthResponseDto } from '../models/api.models';
import { LoggerService } from '../services/logger.service';

let refreshInProgress = false;

export const httpAuthInterceptor: HttpInterceptorFn = (req, next) => {
  const authStore = inject(AuthStore);
  const router = inject(Router);
  const logger = inject(LoggerService);
  const httpBackend = inject(HttpBackend);

  const portal = req.url.startsWith(environment.adminApiBaseUrl)
    ? 'Admin'
    : req.url.startsWith(environment.appApiBaseUrl)
      ? 'App'
      : 'Website';

  const correlationId = crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}`;
  const addHeaders = (token?: string) => {
    const headers: Record<string, string> = {
      'X-FinalDating-Portal': portal,
      'X-Correlation-Id': correlationId
    };
    if (token) headers['Authorization'] = `Bearer ${token}`;
    return req.clone({ setHeaders: headers });
  };

  return next(addHeaders(authStore.token())).pipe(
    catchError((err: HttpErrorResponse) => {
      const isAuthRoute = req.url.includes('/api/auth/login') || req.url.includes('/api/auth/refresh') || req.url.includes('/api/logs');

      if (err.status === 401 && !isAuthRoute && !refreshInProgress && authStore.refreshToken()) {
        refreshInProgress = true;
        const bareHttp = new HttpClient(httpBackend);
        return bareHttp.post<ApiEnvelope<AuthResponseDto>>(
          `${environment.websiteApiBaseUrl}/${ApiEndpoints.auth.refresh}`,
          { refreshToken: authStore.refreshToken() },
          { headers: { 'X-FinalDating-Portal': 'Website' }, withCredentials: true }
        ).pipe(
          switchMap((env) => {
            refreshInProgress = false;
            if (env?.isSuccess && env.data?.token) {
              authStore.setSession(env.data);
              return next(addHeaders(env.data.token));
            }
            authStore.clear();
            router.navigateByUrl('/auth/login');
            return throwError(() => err);
          }),
          catchError((refreshErr) => {
            refreshInProgress = false;
            authStore.clear();
            router.navigateByUrl('/auth/login');
            return throwError(() => refreshErr);
          })
        );
      }

      if (err.status >= 500 && !req.url.includes('/api/logs')) {
        logger.logError(`HTTP ${err.status} on ${req.url}: ${err.message}`, correlationId);
      }
      return throwError(() => err);
    })
  );
};
