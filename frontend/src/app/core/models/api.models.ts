export interface UserProfileDto {
  encryptedUserId: string;
  username: string;
  fullName: string;
  age: number;
  gender: string;
  interestedIn: string;
  lookingFor: string;
  bio: string;
  city: string;
  country: string;
  occupation: string;
  distanceKm: number;
  isVerified: boolean;
  isOnline: boolean;
  lastActiveUtc: string;
  avatarUrl?: string;
  photos: ProfilePhotoDto[];
  interests: string[];
  email?: string | null;
  showEmailToOthers?: boolean;
  planCode?: string;
  maxPhotos?: number;
}

export interface ProfilePhotoDto {
  encryptedPhotoId: string;
  url: string;
  isMain: boolean;
  isApproved: boolean;
  uploadedAtUtc: string;
}

export interface AuthResponseDto {
  token: string;
  refreshToken?: string;
  encryptedUserId: string;
  username: string;
  fullName: string;
  email: string;
  avatarUrl?: string;
  roles: string[];
  permissions: string[];
  expiresAtUtc: string;
  publicHandle?: string;
}

export interface UsernameAvailabilityDto {
  username: string;
  isAvailable: boolean;
  message: string;
}

export interface DiscoveryCardDto {
  encryptedUserId: string;
  username: string;
  fullName: string;
  age: number;
  gender: string;
  city: string;
  country?: string;
  occupation: string;
  lookingFor: string;
  bio: string;
  distanceKm: number;
  isVerified: boolean;
  isOnline: boolean;
  lastActiveUtc: string;
  avatarUrl?: string;
  photos: string[];
  interests: string[];
  compatibilityScore: number;
}

export interface DiscoveryPreferencesDto {
  minAge: number;
  maxAge: number;
  preferredGender: string;
  maxDistanceKm: number;
  interestFilter?: string;
}

export interface SwipeResultDto {
  isMatch: boolean;
  requestSent: boolean;
  encryptedMatchId?: string;
  encryptedConversationId?: string;
  encryptedRequestId?: string;
  message: string;
}

export interface MatchItemDto {
  encryptedMatchId: string;
  encryptedConversationId: string;
  encryptedPartnerId: string;
  partnerUsername: string;
  partnerName: string;
  partnerAge: number;
  partnerCity: string;
  partnerAvatarUrl?: string;
  isSuperLike: boolean;
  isOnline: boolean;
  matchedAtUtc: string;
}

export interface MatchRequestItemDto {
  encryptedRequestId: string;
  encryptedSenderId: string;
  senderUsername: string;
  senderName: string;
  senderAge: number;
  senderCity: string;
  senderAvatarUrl?: string;
  isSuperLike: boolean;
  status: string;
  createdAtUtc: string;
}

export interface MatchNotificationDto {
  encryptedNotificationId: string;
  type: string;
  title: string;
  message: string;
  isRead: boolean;
  createdAtUtc: string;
}

export interface ConversationSummaryDto {
  encryptedConversationId: string;
  encryptedPartnerId: string;
  partnerUsername: string;
  partnerName: string;
  partnerAvatarUrl?: string;
  partnerIsOnline: boolean;
  lastMessagePreview: string;
  lastMessageIsEncrypted: boolean;
  lastActivityUtc: string;
  unreadCount: number;
}

export interface ChatMessageDto {
  encryptedMessageId: string;
  encryptedConversationId: string;
  encryptedSenderId: string;
  senderUsername: string;
  senderName: string;
  isOwnMessage: boolean;
  isEncrypted: boolean;
  body: string;
  ciphertext?: string;
  iv?: string;
  mac?: string;
  ephemeralPublicKey?: string;
  sequence: number;
  isRead: boolean;
  readAtUtc?: string;
  sentAtUtc: string;
}

export interface UserPublicKeyDto {
  encryptedUserId: string;
  username: string;
  publicKeyJwk: string;
  updatedAtUtc: string;
}

export interface SubscriptionPlanDto {
  code: string;
  name: string;
  monthlyPrice: number;
  dailyLikesLimit: number;
  superLikesPerWeek: number;
  seeWhoLikedYou: boolean;
  features: string[];
  maxPhotos?: number;
}

export interface UserSubscriptionDto {
  planCode: string;
  planName: string;
  status: string;
  dailyLikesUsed: number;
  dailyLikesLimit: number;
  weeklySuperLikesUsed: number;
  superLikesPerWeek: number;
  seeWhoLikedYou: boolean;
  expiresAtUtc?: string;
  maxPhotos?: number;
}

export interface SafetyReportDto {
  encryptedReportId: string;
  reporterUsername: string;
  reportedUsername: string;
  reportedFullName: string;
  category: string;
  reason: string;
  details?: string;
  status: string;
  moderatorNotes?: string;
  createdAtUtc: string;
}

export interface BlockedUserDto {
  encryptedUserId: string;
  username: string;
  fullName: string;
  avatarUrl?: string;
  blockedAtUtc: string;
}

export interface ReportableMemberDto {
  encryptedUserId: string;
  username: string;
  fullName: string;
  avatarUrl?: string;
}

export interface FeedbackSubmissionDto {
  encryptedFeedbackId: string;
  username: string;
  category: string;
  description: string;
  imageCount: number;
  hasVideo: boolean;
  status: string;
  createdAtUtc: string;
}

export interface PortalPermissionRuleDto {
  permissionCode: string;
  moduleCode: string;
  description: string;
  websiteAllowed: boolean;
  appAllowed: boolean;
  adminAllowed: boolean;
  controllerName?: string;
  routesSummary?: string;
}

export interface SyncPortalApisResultDto {
  addedCount: number;
  updatedCount: number;
  totalRules: number;
}

export interface RoleSummaryDto {
  roleName: string;
  permissions: string[];
}

export interface AdminUserAccessDto {
  encryptedUserId: string;
  username: string;
  fullName: string;
  email: string;
  roles: string[];
  directOverrides: string[];
  effectivePermissions: string[];
}

export type FeatureStage = 'Disabled' | 'Alpha' | 'Beta' | 'Live';

export interface FeatureFlagDto {
  key: string;
  name: string;
  description: string;
  stage: FeatureStage;
  updatedBy?: string | null;
  updatedAtUtc: string;
}

export interface AuditLogDto {
  id: number;
  timestampUtc: string;
  level: string;
  source: string;
  category: string;
  username: string;
  ipAddress: string;
  method: string;
  path: string;
  statusCode: number;
  correlationId: string;
  message: string;
  previousHash: string;
  entryHash: string;
}

export interface AuditChainVerificationDto {
  isValid: boolean;
  totalBlocks: number;
  brokenAtBlockId?: number | null;
  brokenReason?: string | null;
  latestHash: string;
  verifiedAtUtc: string;
}

export interface AdminDashboardStatsDto {
  totalUsers: number;
  activeNowUsers: number;
  activeLast24hUsers: number;
  verifiedUsers: number;
  newLast7DaysUsers: number;
  freeUsers: number;
  plusUsers: number;
  goldUsers: number;
  totalMatches: number;
  totalMessages: number;
  pendingReports: number;
  totalReports: number;
  feedbackCount: number;
  alphaFeatures: number;
  betaFeatures: number;
  liveFeatures: number;
  auditBlockCount: number;
  auditChainValid: boolean;
  recentErrorCount: number;
}
