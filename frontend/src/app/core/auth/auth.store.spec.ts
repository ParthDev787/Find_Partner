import { AuthStore } from './auth.store';

describe('AuthStore', () => {
  let store: AuthStore;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    store = new AuthStore();
  });

  it('stores and clears session signals', () => {
    expect(store.isAuthenticated()).toBe(false);

    store.setSession({
      token: 'jwt-123',
      refreshToken: 'ref-456',
      encryptedUserId: 'enc-id',
      username: 'alex',
      fullName: 'Alex Rivera',
      email: 'alex@finaldating.local',
      roles: ['Member'],
      permissions: ['discovery.view', 'chat.send'],
      expiresAtUtc: new Date().toISOString()
    });

    expect(store.isAuthenticated()).toBe(true);
    expect(store.hasPermission('discovery.view')).toBe(true);
    expect(store.hasPermission('admin.permissions')).toBe(false);
    expect(store.isAdmin()).toBe(false);

    store.clear();
    expect(store.isAuthenticated()).toBe(false);
  });

  it('grants all permissions when Admin role is present', () => {
    store.setSession({
      token: 'jwt-admin',
      refreshToken: 'ref',
      encryptedUserId: 'enc',
      username: 'admin',
      fullName: 'Admin',
      email: 'admin@finaldating.local',
      roles: ['Admin'],
      permissions: [],
      expiresAtUtc: new Date().toISOString()
    });

    expect(store.isAdmin()).toBe(true);
    expect(store.hasPermission('anything.at.all')).toBe(true);
  });

  it('isolates session and main avatar per tab instead of sharing across localStorage', () => {
    store.setSession({
      token: 'jwt-admin',
      refreshToken: 'ref-admin',
      encryptedUserId: 'enc-admin',
      username: 'admin',
      fullName: 'Platform Admin',
      email: '',
      avatarUrl: '/uploads/admin-main.jpg',
      roles: ['Admin'],
      permissions: [],
      expiresAtUtc: new Date().toISOString()
    });

    // Simulate another browser tab signing in as a Member and writing to localStorage (or another tab's sessionStorage)
    localStorage.setItem('sparkmatch_session_v1', JSON.stringify({
      token: 'jwt-user',
      username: 'alex',
      avatarUrl: '/uploads/alex-main.jpg'
    }));

    const reloadedSameTabStore = new AuthStore();
    expect(reloadedSameTabStore.username()).toBe('admin');
    expect(reloadedSameTabStore.avatarUrl()).toBe('/uploads/admin-main.jpg');
    expect(reloadedSameTabStore.isAdmin()).toBe(true);
    expect(localStorage.getItem('sparkmatch_session_v1')).toBeNull();
  });
});
