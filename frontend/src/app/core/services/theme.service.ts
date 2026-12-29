import { Injectable, signal } from '@angular/core';

export const AVAILABLE_THEMES = [
  'popglass', 'lovebird', 'valentine', 'cupcake', 'light', 'dark', 'bumblebee', 'emerald', 'corporate',
  'synthwave', 'retro', 'cyberpunk', 'halloween', 'garden',
  'forest', 'aqua', 'lofi', 'pastel', 'fantasy', 'wireframe',
  'black', 'luxury', 'dracula', 'night', 'winter'
] as const;

export const DEFAULT_APP_THEME = 'popglass';
const THEME_KEY_PREFIX = 'findrightperson_theme_v3_';

@Injectable({ providedIn: 'root' })
export class ThemeService {
  readonly themes = AVAILABLE_THEMES;
  readonly currentTheme = signal<string>(DEFAULT_APP_THEME);
  private activeUsername = '';

  constructor() {
    this.applyDefaultTheme();
  }

  /** Always resets the visual theme to the fixed app default (used on Login/Register & Logout). */
  applyDefaultTheme(): void {
    this.activeUsername = '';
    this.currentTheme.set(DEFAULT_APP_THEME);
    this.applyDomTheme(DEFAULT_APP_THEME);
  }

  /** Loads and applies the saved theme belonging to the signed-in user (falls back to default). */
  applyUserTheme(username: string): void {
    const clean = username.trim().toLowerCase();
    this.activeUsername = clean;
    const saved = this.readUserTheme(clean);
    this.currentTheme.set(saved);
    this.applyDomTheme(saved);
  }

  /** Changes the theme and saves it per user (without altering the fixed login screen default). */
  setTheme(theme: string): void {
    if (!this.activeUsername) return;
    this.currentTheme.set(theme);
    this.applyDomTheme(theme);
    try {
      localStorage.setItem(this.storageKey(this.activeUsername), theme);
    } catch {}
  }

  private storageKey(username: string): string {
    return `${THEME_KEY_PREFIX}${username}`;
  }

  private readUserTheme(username: string): string {
    if (!username) return DEFAULT_APP_THEME;
    try {
      return localStorage.getItem(this.storageKey(username)) || DEFAULT_APP_THEME;
    } catch {
      return DEFAULT_APP_THEME;
    }
  }

  private applyDomTheme(theme: string): void {
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-theme', theme);
    }
  }
}
