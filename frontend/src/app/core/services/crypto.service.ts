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
 * Clean, zero-duplication Web Crypto Signal-style E2EE engine:
 * ECDH P-256 identity keys + HKDF-SHA256 ratchet + AES-256-CBC + HMAC-SHA256.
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
    this.loadPersistentMaps(clean);

    const storageKey = `sparkmatch_e2ee_id_${clean}`;
    let publicKeyJwk: JsonWebKey | null = null;

    const stored = localStorage.getItem(storageKey);
    if (stored) {
      try {
        const parsed = JSON.parse(stored);
        const privateJwk = await this.unsealPrivateKey(parsed, clean);
        const privateKey = await this.importEcdhKey(privateJwk, ['deriveBits', 'deriveKey']);
        const publicKey = await this.importEcdhKey(parsed.publicKeyJwk, []);
        this.identityKeyPair = { privateKey, publicKey };
        publicKeyJwk = parsed.publicKeyJwk;
      } catch {
        publicKeyJwk = await this.generateAndPersistIdentity(clean, storageKey);
      }
    } else {
      publicKeyJwk = await this.generateAndPersistIdentity(clean, storageKey);
    }

    if (publicKeyJwk) {
      await firstValueFrom(
        this.api.post(ApiEndpoints.chat.keys, { publicKeyJwk: JSON.stringify(publicKeyJwk) })
      ).catch(() => {});
    }
  }

  async lockMessage(recipientToken: string, recipientUsername: string, plaintext: string): Promise<EncryptedPayload> {
    const peer = recipientUsername.trim().toLowerCase();
    const sharedSecret = await this.getSharedSecret(recipientToken, peer);
    if (!sharedSecret) {
      throw new Error(`Partner ${recipientUsername} has not published an E2EE key yet.`);
    }

    const seq = (this.sequenceCounters.get(peer) ?? 0) + 1;
    this.sequenceCounters.set(peer, seq);
    this.saveSeqMap();

    const ephemeral = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
    const ephJwk = await crypto.subtle.exportKey('jwk', ephemeral.publicKey);
    const ephemeralPublicKey = JSON.stringify({ x: ephJwk.x, y: ephJwk.y });

    const { encKey, macKey } = await this.deriveMessageKeys(sharedSecret, seq, ephemeralPublicKey);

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

    this.cacheResult(ciphertext, { text: plaintext, isEncrypted: true, verificationStatus: 'verified' });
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

    const sharedSecret = await this.getSharedSecret(params.partnerToken, peerUsername);
    if (!sharedSecret) {
      return { text: '🔒 Encrypted message (peer key unavailable)', isEncrypted: true, verificationStatus: 'unencrypted' };
    }

    try {
      const { encKey, macKey } = await this.deriveMessageKeys(sharedSecret, params.sequence, params.ephemeralPublicKey);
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
      this.cacheResult(params.id, result);
      this.cacheResult(params.ciphertext, result);
      return result;
    } catch {
      return { text: '🔒 Encrypted with another session key', isEncrypted: true, verificationStatus: 'unencrypted' };
    }
  }

  clearSession(): void {
    this.identityKeyPair = null;
    this.currentUsername = '';
    this.sharedSecrets.clear();
    this.peerKeys.clear();
    this.sequenceCounters.clear();
    this.decryptedCache.clear();
  }

  private async getSharedSecret(userToken: string, peerUsername: string): Promise<ArrayBuffer | null> {
    if (this.sharedSecrets.has(peerUsername)) return this.sharedSecrets.get(peerUsername)!;
    if (!this.identityKeyPair) return null;

    let peerKey = this.peerKeys.get(peerUsername);
    if (!peerKey) {
      const res = await firstValueFrom(
        this.api.get<UserPublicKeyDto>(ApiEndpoints.chat.userKey(userToken))
      ).catch(() => null);
      if (!res?.success || !res.data?.publicKeyJwk) return null;

      peerKey = await this.importEcdhKey(JSON.parse(res.data.publicKeyJwk), []);
      this.peerKeys.set(peerUsername, peerKey);
    }

    const bits = await crypto.subtle.deriveBits({ name: 'ECDH', public: peerKey }, this.identityKeyPair.privateKey, 256);
    this.sharedSecrets.set(peerUsername, bits);
    return bits;
  }

  private async generateAndPersistIdentity(username: string, storageKey: string): Promise<JsonWebKey> {
    const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits', 'deriveKey']);
    const publicKeyJwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
    const privateKeyJwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
    const sealed = await this.sealPrivateKey(privateKeyJwk, username);

    localStorage.setItem(storageKey, JSON.stringify({ publicKeyJwk, ...sealed }));
    this.identityKeyPair = pair;
    return publicKeyJwk;
  }

  private importEcdhKey(jwk: JsonWebKey, usages: KeyUsage[]): Promise<CryptoKey> {
    return crypto.subtle.importKey('jwk', jwk, { name: 'ECDH', namedCurve: 'P-256' }, true, usages);
  }

  private async deriveShieldKey(salt: Uint8Array, username: string, usage: KeyUsage): Promise<CryptoKey> {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'app';
    const baseKey = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(`${username}::${origin}::sparkmatch_shield_v1`),
      'PBKDF2',
      false,
      ['deriveKey']
    );
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: salt as BufferSource, iterations: 100000, hash: 'SHA-256' },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      [usage]
    );
  }

  private async sealPrivateKey(jwk: JsonWebKey, username: string) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const aesKey = await this.deriveShieldKey(salt, username, 'encrypt');
    const encrypted = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      aesKey,
      new TextEncoder().encode(JSON.stringify(jwk))
    );
    return {
      sealedKey: this.toBase64(encrypted),
      salt: this.toBase64(salt.buffer as ArrayBuffer),
      iv: this.toBase64(iv.buffer as ArrayBuffer)
    };
  }

  private async unsealPrivateKey(data: { sealedKey: string; salt: string; iv: string }, username: string): Promise<JsonWebKey> {
    const aesKey = await this.deriveShieldKey(this.fromBase64(data.salt), username, 'decrypt');
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: this.fromBase64(data.iv) },
      aesKey,
      this.fromBase64(data.sealedKey)
    );
    return JSON.parse(new TextDecoder().decode(plain));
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

  private loadPersistentMaps(username: string): void {
    try {
      const cacheRaw = localStorage.getItem(`sparkmatch_e2ee_cache_${username}`);
      if (cacheRaw) {
        for (const [k, v] of Object.entries(JSON.parse(cacheRaw))) {
          this.decryptedCache.set(k, v as DecryptedMessageResult);
        }
      }
      const seqRaw = localStorage.getItem(`sparkmatch_e2ee_seq_${username}`);
      if (seqRaw) {
        for (const [k, v] of Object.entries(JSON.parse(seqRaw))) {
          this.sequenceCounters.set(k, Number(v));
        }
      }
    } catch {}
  }

  private cacheResult(key: string, value: DecryptedMessageResult): void {
    this.decryptedCache.set(key, value);
    if (!this.currentUsername) return;
    try {
      const tail = Array.from(this.decryptedCache.entries()).slice(-500);
      localStorage.setItem(`sparkmatch_e2ee_cache_${this.currentUsername}`, JSON.stringify(Object.fromEntries(tail)));
    } catch {}
  }

  private saveSeqMap(): void {
    if (!this.currentUsername) return;
    try {
      localStorage.setItem(`sparkmatch_e2ee_seq_${this.currentUsername}`, JSON.stringify(Object.fromEntries(this.sequenceCounters)));
    } catch {}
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
