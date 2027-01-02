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
import { ToastService } from '../services/toast.service';

let refreshInProgress = false;

export const httpAuthInterceptor: HttpInterceptorFn = (req, next) => {
  const authStore = inject(AuthStore);
  const router = inject(Router);
  const logger = inject(LoggerService);
  const toast = inject(ToastService);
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
      const isAuthRoute =
        req.url.includes('/api/auth/login') ||
        req.url.includes('/api/auth/register') ||
        req.url.includes('/api/auth/logout') ||
        req.url.includes('/api/auth/refresh') ||
        req.url.includes('/api/logs');

      if (err.status === 401 && !isAuthRoute && !refreshInProgress && authStore.isAuthenticated()) {
        refreshInProgress = true;
        const bareHttp = new HttpClient(httpBackend);
        // Single-login cookies are issued by the Website auth host; route cookie refreshes there so
        // Admin/App API 401s also refresh seamlessly without storing refresh tokens in JS storage.
        const refreshBaseUrl = environment.websiteApiBaseUrl;
        return bareHttp.post<ApiEnvelope<AuthResponseDto>>(
          `${refreshBaseUrl}/${ApiEndpoints.auth.refresh}`,
          {},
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

      if (!req.url.includes('/api/logs')) {
        if (err.status === 429) {
          logger.logWarn(`HTTP 429 RateLimited on ${req.url}`, correlationId);
          toast.warning('Too many requests. Please wait a moment and try again.');
        } else if (err.status === 403 && !req.url.includes('/api/admin/')) {
          logger.logWarn(`HTTP 403 Forbidden on ${req.url}`, correlationId);
        } else if (err.status >= 500) {
          logger.logError(`HTTP ${err.status} on ${req.url}: ${err.message}`, correlationId);
          if (!req.url.includes('/api/admin/')) {
            router.navigate(['/server-error'], {
              state: {
                message: err.error?.message || 'Our server encountered an unexpected error. Please try again.',
                correlationId
              }
            });
          }
        } else if (err.status === 0 && !req.url.includes('/api/admin/')) {
          logger.logError(`Network error (status 0) on ${req.url}`, correlationId);
          toast.error('Cannot reach the server right now. Check your connection.');
        }
      }
      return throwError(() => err);
    })
  );
};
