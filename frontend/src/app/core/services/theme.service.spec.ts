import { TestBed } from '@angular/core/testing';
import { DEFAULT_APP_THEME, ThemeService } from './theme.service';

describe('ThemeService (per-user isolation)', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
    TestBed.configureTestingModule({});
  });

  it('always keeps default popglass on login/logout and isolates themes per account', () => {
    const service = TestBed.inject(ThemeService);

    // 1. Login screen starts on fixed default
    expect(service.currentTheme()).toBe(DEFAULT_APP_THEME);
    expect(document.documentElement.getAttribute('data-theme')).toBe(DEFAULT_APP_THEME);

    // 2. Account A logs in and picks 'dark'
    service.applyUserTheme('alex');
    expect(service.currentTheme()).toBe(DEFAULT_APP_THEME);
    service.setTheme('dark');
    expect(service.currentTheme()).toBe('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');

    // 3. Account A logs out -> login screen resets to fixed default
    service.applyDefaultTheme();
    expect(service.currentTheme()).toBe(DEFAULT_APP_THEME);
    expect(document.documentElement.getAttribute('data-theme')).toBe(DEFAULT_APP_THEME);

    // 4. Account B logs in -> does NOT inherit Account A's 'dark', picks 'valentine'
    service.applyUserTheme('maya_sharma');
    expect(service.currentTheme()).toBe(DEFAULT_APP_THEME);
    service.setTheme('valentine');
    expect(service.currentTheme()).toBe('valentine');
    expect(document.documentElement.getAttribute('data-theme')).toBe('valentine');

    // 5. Switch back to Account A -> restores 'dark'
    service.applyDefaultTheme();
    service.applyUserTheme('ALEX');
    expect(service.currentTheme()).toBe('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');

    // 6. Switch back to Account B -> restores 'valentine'
    service.applyDefaultTheme();
    service.applyUserTheme('maya_sharma');
    expect(service.currentTheme()).toBe('valentine');
    expect(document.documentElement.getAttribute('data-theme')).toBe('valentine');
  });
});
