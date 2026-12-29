import { Injectable, signal } from '@angular/core';

export const AVAILABLE_THEMES = [
  'cupcake', 'light', 'dark', 'bumblebee', 'emerald', 'corporate',
  'synthwave', 'retro', 'cyberpunk', 'valentine', 'halloween', 'garden',
  'forest', 'aqua', 'lofi', 'pastel', 'fantasy', 'wireframe',
  'luxury', 'dracula', 'night', 'winter'
] as const;

const THEME_KEY = 'sparkmatch_theme_v1';

@Injectable({ providedIn: 'root' })
export class ThemeService {
  readonly themes = AVAILABLE_THEMES;
  readonly currentTheme = signal<string>(this.loadTheme());

  constructor() {
    this.applyTheme(this.currentTheme());
  }

  setTheme(theme: string): void {
    this.currentTheme.set(theme);
    this.applyTheme(theme);
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {}
  }

  private applyTheme(theme: string): void {
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-theme', theme);
    }
  }

  private loadTheme(): string {
    try {
      return localStorage.getItem(THEME_KEY) || 'cupcake';
    } catch {
      return 'cupcake';
    }
  }
}
