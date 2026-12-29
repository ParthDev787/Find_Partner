export const ApiEndpoints = {
  auth: {
    login: 'api/auth/login',
    register: 'api/auth/register',
    checkUsername: 'api/auth/check-username',
    refresh: 'api/auth/refresh',
    logout: 'api/auth/logout',
    me: 'api/auth/me'
  },
  profiles: {
    me: 'api/profiles/me',
    photos: 'api/profiles/me/photos',
    setMainPhoto: (token: string) => `api/profiles/me/photos/${encodeURIComponent(token)}/set-main`,
    deletePhoto: (token: string) => `api/profiles/me/photos/${encodeURIComponent(token)}`,
    search: 'api/profiles/search',
    byToken: (token: string) => `api/profiles/${encodeURIComponent(token)}`,
    interests: 'api/profiles/catalog/interests'
  },
  discovery: {
    feed: 'api/discovery/feed',
    preferences: 'api/discovery/preferences'
  },
  matches: {
    base: 'api/matches',
    swipe: 'api/matches/swipe',
    likes: 'api/matches/likes',
    requests: 'api/matches/requests',
    accept: (token: string) => `api/matches/requests/${encodeURIComponent(token)}/accept`,
    reject: (token: string) => `api/matches/requests/${encodeURIComponent(token)}/reject`,
    unmatch: (token: string) => `api/matches/${encodeURIComponent(token)}`,
    notifications: 'api/matches/notifications',
    readNotification: (token: string) => `api/matches/notifications/${encodeURIComponent(token)}/read`,
    readAllNotifications: 'api/matches/notifications/read',
    clearNotifications: 'api/matches/notifications/clear'
  },
  chat: {
    conversations: 'api/chat/conversations',
    messages: (token: string) => `api/chat/conversations/${encodeURIComponent(token)}/messages`,
    read: (token: string) => `api/chat/conversations/${encodeURIComponent(token)}/read`,
    keys: 'api/chat/keys',
    userKey: (token: string) => `api/chat/keys/${encodeURIComponent(token)}`,
    chatHub: '/hubs/chat',
    presenceHub: '/hubs/presence'
  },
  subscriptions: {
    plans: 'api/subscriptions/plans',
    current: 'api/subscriptions/current',
    subscribe: 'api/subscriptions/subscribe'
  },
  safety: {
    members: 'api/safety/members',
    reports: 'api/safety/reports',
    blocks: 'api/safety/blocks',
    unblock: (token: string) => `api/safety/blocks/${encodeURIComponent(token)}`,
    adminQueue: 'api/safety/admin/reports',
    adminResolve: (token: string) => `api/safety/admin/reports/${encodeURIComponent(token)}/resolve`
  },
  feedback: {
    base: 'api/feedback',
    adminList: 'api/feedback/admin'
  },
  platform: {
    features: 'api/platform/features'
  },
  admin: {
    dashboard: 'api/admin/access/dashboard',
    apis: 'api/admin/access/apis',
    portalPermission: 'api/admin/access/portal-permission',
    roles: 'api/admin/access/roles',
    rolePermission: 'api/admin/access/role-permission',
    users: 'api/admin/access/users',
    userRole: 'api/admin/access/user-role',
    userPermission: 'api/admin/access/user-permission',
    pendingPhotos: 'api/admin/access/photos/pending',
    approvePhoto: (token: string) => `api/admin/access/photos/${encodeURIComponent(token)}/approve`,
    rejectPhoto: (token: string) => `api/admin/access/photos/${encodeURIComponent(token)}/reject`,
    features: 'api/admin/access/features',
    updateFeatureStage: (key: string) => `api/admin/access/features/${encodeURIComponent(key)}/stage`,
    auditLogs: 'api/admin/access/audit-logs',
    verifyAuditLogs: 'api/admin/access/audit-logs/verify',
    adminHub: '/hubs/admin'
  },
  logs: 'api/logs'
} as const;
