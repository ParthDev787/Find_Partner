using System.ComponentModel.DataAnnotations;

namespace FinalDating.Core.DTOs;

public sealed record LoginRequest(
    [property: MaxLength(64)] string Username,
    [property: MaxLength(128)] string Password);

public sealed record RegisterRequest(
    [property: MaxLength(30)] string Username,
    [property: MaxLength(120)] string? Email,
    [property: MaxLength(80)] string FullName,
    [property: MaxLength(128)] string Password,
    int Age,
    [property: MaxLength(30)] string Gender,
    [property: MaxLength(30)] string InterestedIn = "Everyone",
    [property: MaxLength(80)] string City = "Mumbai",
    [property: MaxLength(80)] string Country = "India");

public sealed record RefreshTokenRequest([property: MaxLength(256)] string? RefreshToken = null);

public sealed record UsernameAvailabilityDto(string Username, bool IsAvailable, string Message);

public sealed record AuthResponseDto(
    string Token,
    string RefreshToken,
    string EncryptedUserId,
    string Username,
    string FullName,
    string Email,
    string? AvatarUrl,
    IReadOnlyList<string> Roles,
    IReadOnlyList<string> Permissions,
    DateTime ExpiresAtUtc,
    string PublicHandle = "");

public sealed record UserProfileDto(
    string EncryptedUserId,
    string Username,
    string FullName,
    int Age,
    string Gender,
    string InterestedIn,
    string LookingFor,
    string Bio,
    string City,
    string Country,
    string Occupation,
    double DistanceKm,
    bool IsVerified,
    bool IsOnline,
    DateTime LastActiveUtc,
    string? AvatarUrl,
    IReadOnlyList<ProfilePhotoDto> Photos,
    IReadOnlyList<string> Interests,
    string? Email = null,
    bool ShowEmailToOthers = false,
    string PlanCode = "FREE",
    int MaxPhotos = 1);

public sealed record ProfilePhotoDto(
    string EncryptedPhotoId,
    string Url,
    bool IsMain,
    bool IsApproved,
    DateTime UploadedAtUtc);

public sealed record UpdateProfileRequest(
    [property: MaxLength(80)] string FullName,
    int Age,
    [property: MaxLength(30)] string Gender,
    [property: MaxLength(30)] string InterestedIn,
    [property: MaxLength(120)] string LookingFor,
    [property: MaxLength(1000)] string Bio,
    [property: MaxLength(80)] string City,
    [property: MaxLength(80)] string Country,
    [property: MaxLength(80)] string Occupation,
    [property: MaxLength(25)] IReadOnlyList<string> Interests,
    [property: MaxLength(120)] string? Email = null,
    bool ShowEmailToOthers = false);

public sealed record DiscoveryFilterDto(
    int MinAge = 18,
    int MaxAge = 60,
    string PreferredGender = "Everyone",
    double MaxDistanceKm = 20000,
    string? InterestFilter = null,
    string OrderBy = "compatibility",
    int Page = 1,
    int PageSize = 12);

public sealed record DiscoveryPreferencesDto(
    int MinAge,
    int MaxAge,
    string PreferredGender,
    double MaxDistanceKm,
    string? InterestFilter);

public sealed record DiscoveryCardDto(
    string EncryptedUserId,
    string Username,
    string FullName,
    int Age,
    string Gender,
    string City,
    string Occupation,
    string LookingFor,
    string Bio,
    double DistanceKm,
    bool IsVerified,
    bool IsOnline,
    DateTime LastActiveUtc,
    string? AvatarUrl,
    IReadOnlyList<string> Photos,
    IReadOnlyList<string> Interests,
    int CompatibilityScore,
    string Country = "");

public sealed record SwipeRequest(
    [property: MaxLength(256)] string TargetUserToken,
    [property: MaxLength(20)] string Action);

public sealed record SwipeResultDto(
    bool IsMatch,
    bool RequestSent,
    string? EncryptedMatchId,
    string? EncryptedConversationId,
    string? EncryptedRequestId,
    string Message);

public sealed record MatchItemDto(
    string EncryptedMatchId,
    string EncryptedConversationId,
    string EncryptedPartnerId,
    string PartnerUsername,
    string PartnerName,
    int PartnerAge,
    string PartnerCity,
    string? PartnerAvatarUrl,
    bool IsSuperLike,
    bool IsOnline,
    DateTime MatchedAtUtc);

public sealed record MatchRequestItemDto(
    string EncryptedRequestId,
    string EncryptedSenderId,
    string SenderUsername,
    string SenderName,
    int SenderAge,
    string SenderCity,
    string? SenderAvatarUrl,
    bool IsSuperLike,
    string Status,
    DateTime CreatedAtUtc);

public sealed record MatchNotificationDto(
    string EncryptedNotificationId,
    string Type,
    string Title,
    string Message,
    bool IsRead,
    DateTime CreatedAtUtc);

public sealed record PublicKeyUploadRequest([property: MaxLength(4096)] string PublicKeyJwk);

public sealed record UserPublicKeyDto(string EncryptedUserId, string Username, string PublicKeyJwk, DateTime UpdatedAtUtc);

public sealed record ConversationSummaryDto(
    string EncryptedConversationId,
    string EncryptedPartnerId,
    string PartnerUsername,
    string PartnerName,
    string? PartnerAvatarUrl,
    bool PartnerIsOnline,
    string LastMessagePreview,
    bool LastMessageIsEncrypted,
    DateTime LastActivityUtc,
    int UnreadCount);

public sealed record ChatMessageDto(
    string EncryptedMessageId,
    string EncryptedConversationId,
    string EncryptedSenderId,
    string SenderUsername,
    string SenderName,
    bool IsOwnMessage,
    bool IsEncrypted,
    string Body,
    string? Ciphertext,
    string? Iv,
    string? Mac,
    string? EphemeralPublicKey,
    int Sequence,
    bool IsRead,
    DateTime? ReadAtUtc,
    DateTime SentAtUtc);

public sealed record SendMessageRequest(
    [property: MaxLength(2000)] string Body,
    bool IsEncrypted = false,
    [property: MaxLength(8000)] string? Ciphertext = null,
    [property: MaxLength(128)] string? Iv = null,
    [property: MaxLength(256)] string? Mac = null,
    [property: MaxLength(1024)] string? EphemeralPublicKey = null,
    int Sequence = 0);

public sealed record SubscriptionPlanDto(
    string Code,
    string Name,
    decimal MonthlyPrice,
    int DailyLikesLimit,
    int SuperLikesPerWeek,
    bool SeeWhoLikedYou,
    IReadOnlyList<string> Features,
    int MaxPhotos = 1);

public sealed record UserSubscriptionDto(
    string PlanCode,
    string PlanName,
    string Status,
    int DailyLikesUsed,
    int DailyLikesLimit,
    int WeeklySuperLikesUsed,
    int SuperLikesPerWeek,
    bool SeeWhoLikedYou,
    DateTime? ExpiresAtUtc,
    int MaxPhotos = 1);

public sealed record SubscribeRequest([property: MaxLength(20)] string PlanCode);

public sealed record CreateSafetyReportRequest(
    [property: MaxLength(256)] string ReportedUserToken,
    [property: MaxLength(60)] string Category,
    [property: MaxLength(200)] string Reason,
    [property: MaxLength(1000)] string? Details = null);

public sealed record ResolveSafetyReportRequest(
    [property: MaxLength(20)] string Status,
    [property: MaxLength(1000)] string? ModeratorNotes = null);

public sealed record SafetyReportDto(
    string EncryptedReportId,
    string ReporterUsername,
    string ReportedUsername,
    string ReportedFullName,
    string Category,
    string Reason,
    string? Details,
    string Status,
    string? ModeratorNotes,
    DateTime CreatedAtUtc);

public sealed record BlockUserRequest(
    [property: MaxLength(256)] string TargetUserToken,
    [property: MaxLength(300)] string? Reason = null);

public sealed record BlockedUserDto(
    string EncryptedUserId,
    string Username,
    string FullName,
    string? AvatarUrl,
    DateTime BlockedAtUtc);

public sealed record ReportableMemberDto(string EncryptedUserId, string Username, string FullName, string? AvatarUrl);

public sealed record FeedbackSubmissionDto(
    string EncryptedFeedbackId,
    string Username,
    string Category,
    string Description,
    int ImageCount,
    bool HasVideo,
    string Status,
    DateTime CreatedAtUtc);

public sealed record FrontendLogRequest(
    [property: MaxLength(20)] string Level,
    [property: MaxLength(1000)] string Message,
    [property: MaxLength(100)] string? CorrelationId,
    [property: MaxLength(500)] string? Url);

public sealed record PortalPermissionRuleDto(
    string PermissionCode,
    string ModuleCode,
    string Description,
    bool WebsiteAllowed,
    bool AppAllowed,
    bool AdminAllowed,
    string ControllerName = "",
    string RoutesSummary = "");

public sealed record CreatePortalApiRuleRequest(
    [property: MaxLength(80)] string PermissionCode,
    [property: MaxLength(40)] string ModuleCode,
    [property: MaxLength(120)] string ControllerName,
    [property: MaxLength(500)] string RoutesSummary,
    [property: MaxLength(400)] string Description,
    bool WebsiteAllowed = true,
    bool AppAllowed = true,
    bool AdminAllowed = false,
    IReadOnlyList<string>? GrantRoles = null);

public sealed record SyncPortalApisResultDto(
    int AddedCount,
    int UpdatedCount,
    int TotalRules);

public sealed record UpdatePortalPermissionRequest(string PermissionCode, string Portal, bool IsAllowed);

public sealed record RoleSummaryDto(string RoleName, IReadOnlyList<string> Permissions);

public sealed record CreateRoleRequest(
    [property: MaxLength(50)] string RoleName,
    IReadOnlyList<string>? Permissions = null);

public sealed record UpdateRolePermissionRequest(string RoleName, string PermissionCode, bool IsGranted);

public sealed record AdminUserAccessDto(
    string EncryptedUserId,
    string Username,
    string FullName,
    string Email,
    IReadOnlyList<string> Roles,
    IReadOnlyList<string> DirectOverrides,
    IReadOnlyList<string> EffectivePermissions);

public sealed record AssignUserRoleRequest(string EncryptedUserId, string RoleName, bool Assign = true);

public sealed record UpdateUserPermissionRequest(string EncryptedUserId, string PermissionCode, bool IsGranted);

public sealed record FeatureFlagDto(
    string Key,
    string Name,
    string Description,
    string Stage, // Disabled | Alpha | Beta | Live
    string? UpdatedBy,
    DateTime UpdatedAtUtc);

public sealed record CreateFeatureFlagRequest(
    [property: MaxLength(60)] string Key,
    [property: MaxLength(100)] string Name,
    [property: MaxLength(400)] string Description,
    [property: MaxLength(20)] string Stage = "Alpha");

public sealed record UpdateFeatureFlagStageRequest([property: MaxLength(20)] string Stage);

public sealed record AuditLogDto(
    long Id,
    DateTime TimestampUtc,
    string Level,
    string Source,
    string Category,
    string Username,
    string IpAddress,
    string Method,
    string Path,
    int StatusCode,
    string CorrelationId,
    string Message,
    string PreviousHash,
    string EntryHash);

public sealed record AuditChainVerificationDto(
    bool IsValid,
    int TotalBlocks,
    long? BrokenAtBlockId,
    string? BrokenReason,
    string LatestHash,
    DateTime VerifiedAtUtc);

public sealed record AdminDashboardStatsDto(
    int TotalUsers,
    int ActiveNowUsers,
    int ActiveLast24hUsers,
    int VerifiedUsers,
    int NewLast7DaysUsers,
    int FreeUsers,
    int PlusUsers,
    int GoldUsers,
    int TotalMatches,
    int TotalMessages,
    int PendingReports,
    int TotalReports,
    int FeedbackCount,
    int AlphaFeatures,
    int BetaFeatures,
    int LiveFeatures,
    int AuditBlockCount,
    bool AuditChainValid,
    int RecentErrorCount);
