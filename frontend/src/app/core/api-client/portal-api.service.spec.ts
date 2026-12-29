import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../environments/environment';
import { PortalApiService } from './portal-api.service';

describe('PortalApiService', () => {
  let service: PortalApiService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [PortalApiService, provideHttpClient(), provideHttpClientTesting()]
    });
    service = TestBed.inject(PortalApiService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('routes website, admin, and app requests to matching portal base URLs', () => {
    service.get<{ ok: boolean }>('api/discovery/feed', { page: 2 }, 'website').subscribe((res) => {
      expect(res.success).toBe(true);
      expect(res.data?.ok).toBe(true);
    });
    const req1 = httpMock.expectOne(`${environment.websiteApiBaseUrl}/api/discovery/feed?page=2`);
    expect(req1.request.method).toBe('GET');
    req1.flush({ isSuccess: true, data: { ok: true } });

    service.post<boolean>('api/admin/access/roles', { roleName: 'VIP' }, 'admin').subscribe((res) => {
      expect(res.success).toBe(true);
    });
    const req2 = httpMock.expectOne(`${environment.adminApiBaseUrl}/api/admin/access/roles`);
    expect(req2.request.method).toBe('POST');
    req2.flush({ isSuccess: true, data: true });

    expect(service.baseUrlFor('app')).toBe(environment.appApiBaseUrl);
  });

  it('returns structured failure on HTTP error', () => {
    service.get('api/profiles/me').subscribe((res) => {
      expect(res.success).toBe(false);
      expect(res.message).toBe('Unauthorized');
    });
    const req = httpMock.expectOne(`${environment.websiteApiBaseUrl}/api/profiles/me`);
    req.flush({ message: 'Unauthorized' }, { status: 401, statusText: 'Unauthorized' });
  });
});
