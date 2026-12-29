import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, catchError, map, of } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiEnvelope, ApiResult, parseApiEnvelope } from './api-result.model';

export type PortalKey = 'website' | 'admin' | 'app';
export type QueryParams = Record<string, string | number | boolean | undefined | null>;

/** Single shared HTTP envelope client for Website, Admin, and App portals — zero repeated wrapper code. */
@Injectable({ providedIn: 'root' })
export class PortalApiService {
  private readonly http = inject(HttpClient);

  baseUrlFor(portal: PortalKey = 'website'): string {
    switch (portal) {
      case 'admin': return environment.adminApiBaseUrl;
      case 'app': return environment.appApiBaseUrl;
      default: return environment.websiteApiBaseUrl;
    }
  }

  get<T>(path: string, query?: QueryParams, portal: PortalKey = 'website'): Observable<ApiResult<T>> {
    let params = new HttpParams();
    if (query) {
      for (const [k, v] of Object.entries(query)) {
        if (v !== undefined && v !== null && v !== '') params = params.set(k, String(v));
      }
    }
    return this.wrap(this.http.get<ApiEnvelope<T>>(`${this.baseUrlFor(portal)}/${path}`, { params, withCredentials: true }));
  }

  post<T>(path: string, body: unknown = {}, portal: PortalKey = 'website'): Observable<ApiResult<T>> {
    return this.wrap(this.http.post<ApiEnvelope<T>>(`${this.baseUrlFor(portal)}/${path}`, body, { withCredentials: true }));
  }

  put<T>(path: string, body: unknown = {}, portal: PortalKey = 'website'): Observable<ApiResult<T>> {
    return this.wrap(this.http.put<ApiEnvelope<T>>(`${this.baseUrlFor(portal)}/${path}`, body, { withCredentials: true }));
  }

  delete<T>(path: string, portal: PortalKey = 'website'): Observable<ApiResult<T>> {
    return this.wrap(this.http.delete<ApiEnvelope<T>>(`${this.baseUrlFor(portal)}/${path}`, { withCredentials: true }));
  }

  postForm<T>(path: string, formData: FormData, portal: PortalKey = 'website'): Observable<ApiResult<T>> {
    return this.wrap(this.http.post<ApiEnvelope<T>>(`${this.baseUrlFor(portal)}/${path}`, formData, { withCredentials: true }));
  }

  private wrap<T>(obs$: Observable<ApiEnvelope<T>>): Observable<ApiResult<T>> {
    return obs$.pipe(
      map((env) => parseApiEnvelope(env)),
      catchError((err) => of(this.toFailure<T>(err)))
    );
  }

  private toFailure<T>(err: unknown): ApiResult<T> {
    const e = err as { error?: { message?: string; error?: string }; message?: string };
    return {
      success: false,
      errorCode: 'HttpError',
      message: e?.error?.message || e?.error?.error || e?.message || 'Unable to reach API.'
    };
  }
}
