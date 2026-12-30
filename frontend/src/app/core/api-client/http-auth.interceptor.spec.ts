import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../../../environments/environment';
import { AuthStore } from '../auth/auth.store';
import { httpAuthInterceptor } from './http-auth.interceptor';

describe('httpAuthInterceptor', () => {
  let http: HttpClient;
  let httpMock: HttpTestingController;
  let authStore: AuthStore;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([httpAuthInterceptor])),
        provideHttpClientTesting()
      ]
    });
    http = TestBed.inject(HttpClient);
    httpMock = TestBed.inject(HttpTestingController);
    authStore = TestBed.inject(AuthStore);
    authStore.setSession({
      token: 'jwt-token-1',
      refreshToken: 'ref-1',
      encryptedUserId: 'enc-1',
      username: 'alex',
      fullName: 'Alex',
      email: 'alex@finaldating.local',
      roles: ['Admin'],
      permissions: [],
      expiresAtUtc: new Date().toISOString()
    });
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('attaches portal header, correlation id, and bearer token per portal URL', () => {
    http.get(`${environment.websiteApiBaseUrl}/api/profiles/me`).subscribe();
    const wReq = httpMock.expectOne(`${environment.websiteApiBaseUrl}/api/profiles/me`);
    expect(wReq.request.headers.get('X-FinalDating-Portal')).toBe('Website');
    expect(wReq.request.headers.get('Authorization')).toBe('Bearer jwt-token-1');
    expect(wReq.request.headers.get('X-Correlation-Id')).toBeTruthy();
    wReq.flush({});

    http.get(`${environment.adminApiBaseUrl}/api/admin/access/apis`).subscribe();
    const aReq = httpMock.expectOne(`${environment.adminApiBaseUrl}/api/admin/access/apis`);
    expect(aReq.request.headers.get('X-FinalDating-Portal')).toBe('Admin');
    aReq.flush({});
  });
});
