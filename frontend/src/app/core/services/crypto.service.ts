import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiEndpoints } from '../api-client/api-endpoints';
import { PortalApiService } from '../api-client/portal-api.service';
import { UserPublicKeyDto } from '../models/api.models';

export interface EncryptedPayload {
  ciphertext: string;
  iv: string;
  mac: string;
  ephemeralPublicKey: string;
  sequence: number;
}

export interface DecryptedMessageResult {
  text: string;
  isEncrypted: boolean;
  verificationStatus: 'verified' | 'unencrypted' | 'tampered';
}

/**
 * Web Crypto E2EE engine:
 * ECDH P-256 identity keys (non-extractable in IndexedDB when available) +
 * ephemeral-static hybrid HKDF-SHA256 derivation + AES-256-CBC + HMAC-SHA256.
 * Decrypted messages stay strictly in memory (never cached in localStorage).
 */
@Injectable({ providedIn: 'root' })
export class CryptoService {
  private readonly api = inject(PortalApiService);

  private identityKeyPair: CryptoKeyPair | null = null;
  private currentUsername = '';
  private readonly sharedSecrets = new Map<string, ArrayBuffer>();
  private readonly peerKeys = new Map<string, CryptoKey>();
  private readonly sequenceCounters = new Map<string, number>();
  private readonly decryptedCache = new Map<string, DecryptedMessageResult>();

  async initializeIdentity(username: string): Promise<void> {
    const clean = username.trim().toLowerCase();
    if (!clean) return;
    this.currentUsername = clean;
    this.removeLegacyPlaintextCaches(clean);
    this.loadSequenceMap(clean);

    let publicKeyJwk: JsonWebKey | null = null;

    const idbRecord = await this.loadIdentityFromIdb(clean);
    if (idbRecord) {
      this.identityKeyPair = idbRecord.keyPair;
      publicKeyJwk = idbRecord.publicKeyJwk;
    } else {
      publicKeyJwk = await this.generateAndPersistIdentity(clean);
    }

    if (publicKeyJwk) {
      await firstValueFrom(
        this.api.post(ApiEndpoints.chat.keys, { publicKeyJwk: JSON.stringify(publicKeyJwk) })
      ).catch(() => {});
    }
  }

  async lockMessage(recipientToken: string, recipientUsername: string, plaintext: string): Promise<EncryptedPayload> {
    const peer = recipientUsername.trim().toLowerCase();
    const { staticSecret, peerKey } = await this.getPeerMaterial(recipientToken, peer);
    if (!staticSecret || !peerKey) {
      throw new Error(`Partner has not published an E2EE key yet.`);
    }

    const seq = (this.sequenceCounters.get(peer) ?? 0) + 1;
    this.sequenceCounters.set(peer, seq);
    this.saveSeqMap();

    const ephemeral = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
    const ephJwk = await crypto.subtle.exportKey('jwk', ephemeral.publicKey);
    const ephemeralPublicKey = JSON.stringify({ x: ephJwk.x, y: ephJwk.y });

    const ephSecret = await crypto.subtle.deriveBits({ name: 'ECDH', public: peerKey }, ephemeral.privateKey, 256);
    const combinedSecret = this.concatBuffers(staticSecret, ephSecret);
    const { encKey, macKey } = await this.deriveMessageKeys(combinedSecret, seq, ephemeralPublicKey);

    const iv = crypto.getRandomValues(new Uint8Array(16));
    const encoded = new TextEncoder().encode(plaintext);
    const encrypted = await crypto.subtle.encrypt({ name: 'AES-CBC', iv }, encKey, encoded);

    const ciphertext = this.toBase64(encrypted);
    const ivB64 = this.toBase64(iv.buffer as ArrayBuffer);
    const authData = `${this.currentUsername}:${peer}:${seq}:${ivB64}:${ciphertext}`;
    const macBuf = await crypto.subtle.sign('HMAC', macKey, new TextEncoder().encode(authData));

    const payload: EncryptedPayload = {
      ciphertext,
      iv: ivB64,
      mac: this.toBase64(macBuf),
      ephemeralPublicKey,
      sequence: seq
    };

    this.decryptedCache.set(ciphertext, { text: plaintext, isEncrypted: true, verificationStatus: 'verified' });
    return payload;
  }

  async unlockMessage(params: {
    id: string;
    partnerToken: string;
    partnerUsername: string;
    senderUsername: string;
    recipientUsername: string;
    isEncrypted: boolean;
    body: string;
    ciphertext?: string;
    iv?: string;
    mac?: string;
    ephemeralPublicKey?: string;
    sequence: number;
  }): Promise<DecryptedMessageResult> {
    if (!params.isEncrypted || !params.ciphertext || !params.iv || !params.mac) {
      return { text: params.body, isEncrypted: false, verificationStatus: 'unencrypted' };
    }

    const cached = this.decryptedCache.get(params.id) ?? this.decryptedCache.get(params.ciphertext);
    if (cached) return cached;

    const sender = params.senderUsername.trim().toLowerCase();
    const recipient = params.recipientUsername.trim().toLowerCase();
    const peerUsername = params.partnerUsername.trim().toLowerCase();

    const { staticSecret } = await this.getPeerMaterial(params.partnerToken, peerUsername);
    if (!staticSecret || !this.identityKeyPair) {
      return { text: '🔒 Encrypted message (peer key unavailable)', isEncrypted: true, verificationStatus: 'unencrypted' };
    }

    try {
      let ikm: ArrayBuffer = staticSecret;
      if (params.ephemeralPublicKey) {
        const ephParsed = JSON.parse(params.ephemeralPublicKey) as { x?: string; y?: string };
        if (ephParsed.x && ephParsed.y) {
          const ephPub = await this.importEcdhKey({ kty: 'EC', crv: 'P-256', x: ephParsed.x, y: ephParsed.y }, []);
          const ephSecret = await crypto.subtle.deriveBits(
            { name: 'ECDH', public: ephPub },
            this.identityKeyPair.privateKey,
            256
          );
          ikm = this.concatBuffers(staticSecret, ephSecret);
        }
      }

      const { encKey, macKey } = await this.deriveMessageKeys(ikm, params.sequence, params.ephemeralPublicKey);
      const authData = new TextEncoder().encode(`${sender}:${recipient}:${params.sequence}:${params.iv}:${params.ciphertext}`);
      const valid = await crypto.subtle.verify('HMAC', macKey, this.fromBase64(params.mac), authData);

      if (!valid) {
        return { text: '⚠️ Message integrity verification failed', isEncrypted: true, verificationStatus: 'tampered' };
      }

      const plainBuf = await crypto.subtle.decrypt(
        { name: 'AES-CBC', iv: this.fromBase64(params.iv) },
        encKey,
        this.fromBase64(params.ciphertext)
      );

      const result: DecryptedMessageResult = {
        text: new TextDecoder().decode(plainBuf),
        isEncrypted: true,
        verificationStatus: 'verified'
      };
      this.decryptedCache.set(params.id, result);
      this.decryptedCache.set(params.ciphertext, result);
      return result;
    } catch {
      return { text: '🔒 Encrypted with another session key', isEncrypted: true, verificationStatus: 'unencrypted' };
    }
  }

  clearSession(): void {
    const user = this.currentUsername;
    this.identityKeyPair = null;
    this.currentUsername = '';
    this.sharedSecrets.clear();
    this.peerKeys.clear();
    this.sequenceCounters.clear();
    this.decryptedCache.clear();
    if (user) this.removeLegacyPlaintextCaches(user);
  }

  private async getPeerMaterial(userToken: string, peerUsername: string): Promise<{ staticSecret: ArrayBuffer | null; peerKey: CryptoKey | null }> {
    const cachedSecret = this.sharedSecrets.get(peerUsername) ?? null;
    let peerKey = this.peerKeys.get(peerUsername) ?? null;
    if (cachedSecret && peerKey) return { staticSecret: cachedSecret, peerKey };
    if (!this.identityKeyPair) return { staticSecret: null, peerKey: null };

    if (!peerKey) {
      const res = await firstValueFrom(
        this.api.get<UserPublicKeyDto>(ApiEndpoints.chat.userKey(userToken))
      ).catch(() => null);
      if (!res?.success || !res.data?.publicKeyJwk) return { staticSecret: null, peerKey: null };

      peerKey = await this.importEcdhKey(JSON.parse(res.data.publicKeyJwk), []);
      this.peerKeys.set(peerUsername, peerKey);
    }

    const bits = await crypto.subtle.deriveBits({ name: 'ECDH', public: peerKey }, this.identityKeyPair.privateKey, 256);
    this.sharedSecrets.set(peerUsername, bits);
    return { staticSecret: bits, peerKey };
  }

  private async generateAndPersistIdentity(username: string): Promise<JsonWebKey> {
    // Non-extractable private key prevents JavaScript / XSS from reading raw private key bytes.
    const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits', 'deriveKey']);
    const publicKeyJwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
    this.identityKeyPair = pair;
    await this.saveIdentityToIdb(username, pair, publicKeyJwk);
    return publicKeyJwk;
  }

  private importEcdhKey(jwk: JsonWebKey, usages: KeyUsage[]): Promise<CryptoKey> {
    return crypto.subtle.importKey('jwk', jwk, { name: 'ECDH', namedCurve: 'P-256' }, true, usages);
  }

  private async deriveMessageKeys(sharedSecret: ArrayBuffer, sequence: number, ephemeralJwk?: string) {
    const enc = new TextEncoder();
    const master = await crypto.subtle.importKey('raw', sharedSecret, { name: 'HKDF' }, false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt: enc.encode('SparkMatchSignalSalt2026'),
        info: enc.encode(`Ratchet:${sequence}:${ephemeralJwk || 'Base'}`)
      },
      master,
      512
    );

    const encKey = await crypto.subtle.importKey('raw', bits.slice(0, 32), { name: 'AES-CBC' }, false, ['encrypt', 'decrypt']);
    const macKey = await crypto.subtle.importKey('raw', bits.slice(32, 64), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
    return { encKey, macKey };
  }

  private concatBuffers(a: ArrayBuffer, b: ArrayBuffer): ArrayBuffer {
    const out = new Uint8Array(a.byteLength + b.byteLength);
    out.set(new Uint8Array(a), 0);
    out.set(new Uint8Array(b), a.byteLength);
    return out.buffer;
  }

  private removeLegacyPlaintextCaches(username: string): void {
    try {
      localStorage.removeItem(`sparkmatch_e2ee_cache_${username}`);
      localStorage.removeItem(`sparkmatch_e2ee_id_${username}`);
    } catch {}
  }

  private loadSequenceMap(username: string): void {
    try {
      const seqRaw = localStorage.getItem(`sparkmatch_e2ee_seq_${username}`);
      if (seqRaw) {
        for (const [k, v] of Object.entries(JSON.parse(seqRaw))) {
          this.sequenceCounters.set(k, Number(v));
        }
      }
    } catch {}
  }

  private saveSeqMap(): void {
    if (!this.currentUsername) return;
    try {
      localStorage.setItem(`sparkmatch_e2ee_seq_${this.currentUsername}`, JSON.stringify(Object.fromEntries(this.sequenceCounters)));
    } catch {}
  }

  private openIdb(): Promise<IDBDatabase | null> {
    if (typeof indexedDB === 'undefined') return Promise.resolve(null);
    return new Promise((resolve) => {
      try {
        const req = indexedDB.open('findrightperson_e2ee_v1', 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('identities')) {
            db.createObjectStore('identities');
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  private async loadIdentityFromIdb(username: string): Promise<{ keyPair: CryptoKeyPair; publicKeyJwk: JsonWebKey } | null> {
    const db = await this.openIdb();
    if (!db) return null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction('identities', 'readonly');
        const req = tx.objectStore('identities').get(username);
        req.onsuccess = () => resolve((req.result as { keyPair: CryptoKeyPair; publicKeyJwk: JsonWebKey }) || null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  private async saveIdentityToIdb(username: string, keyPair: CryptoKeyPair, publicKeyJwk: JsonWebKey): Promise<void> {
    const db = await this.openIdb();
    if (!db) return;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction('identities', 'readwrite');
        tx.objectStore('identities').put({ keyPair, publicKeyJwk }, username);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  private toBase64(buf: ArrayBuffer): string {
    const bytes = new Uint8Array(buf);
    let bin = '';
    for (const b of bytes) bin += String.fromCharCode(b);
    return btoa(bin);
  }

  private fromBase64(b64: string): Uint8Array<ArrayBuffer> {
    const bin = atob(b64);
    const bytes = new Uint8Array(new ArrayBuffer(bin.length));
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }
}
