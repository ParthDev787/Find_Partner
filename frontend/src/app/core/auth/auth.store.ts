import { Injectable, computed, signal } from '@angular/core';
import { AuthResponseDto } from '../models/api.models';

const SESSION_KEY = 'sparkmatch_session_v2';
const LEGACY_SHARED_KEY = 'sparkmatch_session_v1';

@Injectable({ providedIn: 'root' })
export class AuthStore {
  private readonly state = signal<AuthResponseDto | null>(this.loadStored());

  readonly session = this.state.asReadonly();
  readonly isAuthenticated = computed(() => !!this.state()?.token);
  readonly token = computed(() => this.state()?.token ?? '');
  readonly refreshToken = computed(() => '');
  readonly username = computed(() => this.state()?.username ?? '');
  readonly publicHandle = computed(() => this.state()?.publicHandle || this.state()?.username || '');
  readonly fullName = computed(() => this.state()?.fullName ?? '');
  readonly email = computed(() => this.state()?.email ?? '');
  readonly avatarUrl = computed(() => this.state()?.avatarUrl ?? '');
  readonly encryptedUserId = computed(() => this.state()?.encryptedUserId ?? '');
  readonly roles = computed(() => this.state()?.roles ?? []);
  readonly permissions = computed(() => this.state()?.permissions ?? []);

  readonly isAdmin = computed(() =>
    this.roles().some((r) => r.toLowerCase() === 'admin'));

  readonly isModerator = computed(() =>
    this.roles().some((r) => r.toLowerCase() === 'admin' || r.toLowerCase() === 'moderator'));

  hasPermission(code: string): boolean {
    if (this.isAdmin()) return true;
    return this.permissions().some((p) => p.toLowerCase() === code.toLowerCase());
  }

  hasRole(role: string): boolean {
    return this.roles().some((r) => r.toLowerCase() === role.toLowerCase());
  }

  setSession(auth: AuthResponseDto): void {
    const existing = this.state();
    // Never persist refresh tokens in sessionStorage/localStorage — refresh relies strictly on HttpOnly cookie.
    const merged: AuthResponseDto = {
      ...auth,
      token: auth.token || existing?.token || '',
      refreshToken: '',
      publicHandle: auth.publicHandle || existing?.publicHandle || auth.username
    };
    this.state.set(merged);
    try {
      // Store session per browser tab (sessionStorage) so opening Admin and User accounts
      // simultaneously on one device never overwrites or mixes sessions/avatars across tabs.
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(merged));
      localStorage.removeItem(LEGACY_SHARED_KEY);
    } catch {}
  }

  clear(): void {
    this.state.set(null);
    try {
      sessionStorage.removeItem(SESSION_KEY);
      localStorage.removeItem(LEGACY_SHARED_KEY);
    } catch {}
  }

  private loadStored(): AuthResponseDto | null {
    try {
      localStorage.removeItem(LEGACY_SHARED_KEY);
      const raw = sessionStorage.getItem(SESSION_KEY);
      return raw ? (JSON.parse(raw) as AuthResponseDto) : null;
    } catch {
      return null;
    }
  }
}
