import { Injectable, computed, signal } from '@angular/core';
import { AuthResponseDto } from '../models/api.models';

const SESSION_KEY = 'sparkmatch_session_v1';

@Injectable({ providedIn: 'root' })
export class AuthStore {
  private readonly state = signal<AuthResponseDto | null>(this.loadStored());

  readonly session = this.state.asReadonly();
  readonly isAuthenticated = computed(() => !!this.state()?.token);
  readonly token = computed(() => this.state()?.token ?? '');
  readonly refreshToken = computed(() => this.state()?.refreshToken ?? '');
  readonly username = computed(() => this.state()?.username ?? '');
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
    const merged: AuthResponseDto = {
      ...auth,
      token: auth.token || existing?.token || '',
      refreshToken: auth.refreshToken || existing?.refreshToken || ''
    };
    this.state.set(merged);
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify(merged));
    } catch {}
  }

  clear(): void {
    this.state.set(null);
    try {
      localStorage.removeItem(SESSION_KEY);
    } catch {}
  }

  private loadStored(): AuthResponseDto | null {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      return raw ? (JSON.parse(raw) as AuthResponseDto) : null;
    } catch {
      return null;
    }
  }
}
