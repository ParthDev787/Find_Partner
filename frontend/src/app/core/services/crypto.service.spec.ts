import { HttpClient, HttpHandler, HttpResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { PortalApiService } from '../api-client/portal-api.service';
import { CryptoService } from './crypto.service';

describe('CryptoService E2EE', () => {
  it('encrypts and decrypts message via ECDH + HKDF + AES-CBC + HMAC-SHA256', async () => {
    const keyStore = new Map<string, string>();
    const mockApi = {
      post: (_path: string, body: { publicKeyJwk: string }) => {
        keyStore.set('last', body.publicKeyJwk);
        return of({ success: true, data: {} });
      },
      get: (path: string) => {
        const key = path.includes('bob') ? keyStore.get('bob') : keyStore.get('alice');
        return of({ success: true, data: { publicKeyJwk: key } });
      }
    };

    TestBed.configureTestingModule({
      providers: [
        CryptoService,
        { provide: PortalApiService, useValue: mockApi },
        { provide: HttpClient, useValue: {} },
        { provide: HttpHandler, useValue: { handle: () => of(new HttpResponse()) } }
      ]
    });

    const alice = TestBed.inject(CryptoService);
    localStorage.clear();
    await alice.initializeIdentity('alice');
    keyStore.set('alice', keyStore.get('last')!);

    // Create a second independent instance for bob
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        CryptoService,
        { provide: PortalApiService, useValue: mockApi }
      ]
    });
    const bob = TestBed.inject(CryptoService);
    await bob.initializeIdentity('bob');
    keyStore.set('bob', keyStore.get('last')!);

    const encrypted = await alice.lockMessage('tok-bob', 'bob', 'Secret E2EE Hello');
    expect(encrypted.ciphertext).toBeTruthy();
    expect(encrypted.ciphertext).not.toContain('Secret E2EE Hello');

    const decrypted = await bob.unlockMessage({
      id: 'm1',
      partnerToken: 'tok-alice',
      partnerUsername: 'alice',
      senderUsername: 'alice',
      recipientUsername: 'bob',
      isEncrypted: true,
      body: '[Encrypted Message]',
      ...encrypted
    });

    expect(decrypted.text).toBe('Secret E2EE Hello');
    expect(decrypted.verificationStatus).toBe('verified');
    expect(localStorage.getItem('sparkmatch_e2ee_cache_alice')).toBeNull();
    expect(localStorage.getItem('sparkmatch_e2ee_cache_bob')).toBeNull();

    const tampered = await bob.unlockMessage({
      id: 'm2',
      partnerToken: 'tok-alice',
      partnerUsername: 'alice',
      senderUsername: 'alice',
      recipientUsername: 'bob',
      isEncrypted: true,
      body: '[Encrypted Message]',
      ...encrypted,
      ciphertext: 'AAAA' + encrypted.ciphertext.slice(4)
    });
    expect(tampered.verificationStatus).toBe('tampered');
  });
});
