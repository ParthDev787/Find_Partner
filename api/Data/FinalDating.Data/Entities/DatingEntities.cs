using Microsoft.AspNetCore.Identity;

namespace FinalDating.Data.Entities;

public abstract class BasePublicEntity
{
    public long Id { get; set; }
    public Guid PublicGuid { get; set; } = Guid.NewGuid();
}

public sealed class AppUser : IdentityUser<long>
{
    public Guid PublicGuid { get; set; } = Guid.NewGuid();
    public string FullName { get; set; } = string.Empty;
    public string? RefreshToken { get; set; }
    public DateTime? RefreshTokenExpiryUtc { get; set; }
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
    public DateTime LastActiveUtc { get; set; } = DateTime.UtcNow;

    public UserProfile? Profile { get; set; }
    public UserPublicKey? PublicKey { get; set; }
}

public sealed class AppRole : IdentityRole<long>
{
    public AppRole() { }
    public AppRole(string roleName) : base(roleName) { }
}

public sealed class UserProfile
{
    public long UserId { get; set; }
    public AppUser User { get; set; } = null!;

    public int Age { get; set; }
    public string Gender { get; set; } = "Other";
    public string InterestedIn { get; set; } = "Everyone";
    public string LookingFor { get; set; } = "Meaningful connection";
    public string Bio { get; set; } = string.Empty;
    public string City { get; set; } = "Mumbai";
    public string Country { get; set; } = "India";
    public string Occupation { get; set; } = string.Empty;
    public double Latitude { get; set; } = 19.0760;
    public double Longitude { get; set; } = 72.8777;
    public bool IsVerified { get; set; }
    public bool ShowEmailToOthers { get; set; }
    public string? AvatarUrl { get; set; }
    public string InterestsJson { get; set; } = "[]";

    // Discovery preferences persisted per user
    public int DiscoveryMinAge { get; set; } = 18;
    public int DiscoveryMaxAge { get; set; } = 60;
    public string DiscoveryPreferredGender { get; set; } = "Everyone";
    public double DiscoveryMaxDistanceKm { get; set; } = 250;
    public string? DiscoveryInterestFilter { get; set; }

    public List<ProfilePhoto> Photos { get; set; } = [];
}

public sealed class ProfilePhoto : BasePublicEntity
{
    public long UserId { get; set; }
    public UserProfile Profile { get; set; } = null!;
    public string Url { get; set; } = string.Empty;
    public string? PublicId { get; set; }
    public bool IsMain { get; set; }
    public bool IsApproved { get; set; }
    public DateTime UploadedAtUtc { get; set; } = DateTime.UtcNow;
}

public sealed class SwipeAction : BasePublicEntity
{
    public long FromUserId { get; set; }
    public long ToUserId { get; set; }
    public string Action { get; set; } = "Like"; // Like | SuperLike | Pass
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
}

public sealed class UserMatch : BasePublicEntity
{
    public long UserAId { get; set; }
    public long UserBId { get; set; }
    public bool IsSuperLike { get; set; }
    public DateTime MatchedAtUtc { get; set; } = DateTime.UtcNow;
}

public sealed class MatchRequest : BasePublicEntity
{
    public long SenderUserId { get; set; }
    public long TargetUserId { get; set; }
    public bool IsSuperLike { get; set; }
    public string Status { get; set; } = "Pending"; // Pending | Accepted | Rejected
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
}

public sealed class MatchNotification : BasePublicEntity
{
    public long RecipientUserId { get; set; }
    public long ActorUserId { get; set; }
    public Guid? RelatedRequestGuid { get; set; }
    public string Type { get; set; } = "MatchRequest"; // MatchRequest | MatchAccepted | ChatMessage
    public string Title { get; set; } = string.Empty;
    public string Message { get; set; } = string.Empty;
    public bool IsRead { get; set; }
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
}

public sealed class Conversation : BasePublicEntity
{
    public long UserAId { get; set; }
    public long UserBId { get; set; }
    public DateTime LastActivityUtc { get; set; } = DateTime.UtcNow;
    public List<ChatMessage> Messages { get; set; } = [];
}

public sealed class ChatMessage : BasePublicEntity
{
    public long ConversationId { get; set; }
    public Conversation Conversation { get; set; } = null!;
    public long SenderUserId { get; set; }
    public long RecipientUserId { get; set; }
    public string Body { get; set; } = string.Empty;

    // Optional Signal-style E2EE fields (client-side encrypted ciphertext)
    public bool IsEncrypted { get; set; }
    public string? Ciphertext { get; set; }
    public string? Iv { get; set; }
    public string? Mac { get; set; }
    public string? EphemeralPublicKey { get; set; }
    public int Sequence { get; set; }

    public bool IsRead { get; set; }
    public DateTime? ReadAtUtc { get; set; }
    public DateTime SentAtUtc { get; set; } = DateTime.UtcNow;
}

public sealed class UserPublicKey : BasePublicEntity
{
    public long UserId { get; set; }
    public AppUser User { get; set; } = null!;
    public string PublicKeyJwk { get; set; } = string.Empty;
    public DateTime UpdatedAtUtc { get; set; } = DateTime.UtcNow;
}

public sealed class SubscriptionPlan
{
    public long Id { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public decimal MonthlyPrice { get; set; }
    public int DailyLikesLimit { get; set; }
    public int SuperLikesPerWeek { get; set; }
    public bool SeeWhoLikedYou { get; set; }
    public string FeaturesJson { get; set; } = "[]";
}

public sealed class UserSubscription
{
    public long Id { get; set; }
    public long UserId { get; set; }
    public string PlanCode { get; set; } = "FREE";
    public string Status { get; set; } = "Active";
    public DateTime StartedAtUtc { get; set; } = DateTime.UtcNow;
    public DateTime? ExpiresAtUtc { get; set; }
}

public sealed class UserBlock : BasePublicEntity
{
    public long BlockerUserId { get; set; }
    public long BlockedUserId { get; set; }
    public string? Reason { get; set; }
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
}

public sealed class SafetyReport : BasePublicEntity
{
    public long ReporterUserId { get; set; }
    public long ReportedUserId { get; set; }
    public string Category { get; set; } = string.Empty;
    public string Reason { get; set; } = string.Empty;
    public string? Details { get; set; }
    public string Status { get; set; } = "Pending"; // Pending | Resolved | Dismissed
    public string? ModeratorNotes { get; set; }
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
}

public sealed class IssueReport : BasePublicEntity
{
    public string ReportCode { get; set; } = string.Empty;
    public long? UserId { get; set; }
    public string Username { get; set; } = "Anonymous";
    public string Category { get; set; } = "Bug";
    public string Description { get; set; } = string.Empty;
    public string? ClientIp { get; set; }
    public int ImageCount { get; set; }
    public bool HasVideo { get; set; }
    public string? AttachmentNames { get; set; }
    public string Status { get; set; } = "SavedLocally";
    public string? ErrorMessage { get; set; }
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
}

public sealed class PortalPermissionRule
{
    public long Id { get; set; }
    public string PermissionCode { get; set; } = string.Empty;
    public string ModuleCode { get; set; } = string.Empty;
    public string ControllerName { get; set; } = string.Empty;
    public string RoutesSummary { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public bool WebsiteAllowed { get; set; }
    public bool AppAllowed { get; set; }
    public bool AdminAllowed { get; set; }
}

public sealed class RolePermissionRule
{
    public long Id { get; set; }
    public string RoleName { get; set; } = string.Empty;
    public string PermissionCode { get; set; } = string.Empty;
}

public sealed class UserPermissionOverride
{
    public long Id { get; set; }
    public long UserId { get; set; }
    public string PermissionCode { get; set; } = string.Empty;
    public bool IsGranted { get; set; }
}

public sealed class FeatureFlag : BasePublicEntity
{
    public string Key { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public string Stage { get; set; } = "Alpha"; // Disabled | Alpha | Beta | Live
    public string? UpdatedBy { get; set; }
    public DateTime UpdatedAtUtc { get; set; } = DateTime.UtcNow;
}

/// <summary>Tamper-evident hash-chained (blockchain-style) error, security, and audit log entry.</summary>
public sealed class AuditLog
{
    public long Id { get; set; }
    public DateTime TimestampUtc { get; set; } = DateTime.UtcNow;
    public string Level { get; set; } = "Info";       // Info | Warning | Error | Security
    public string Source { get; set; } = "Website";   // Website | Admin | App | Frontend
    public string Category { get; set; } = "General"; // Error | Security | ClientError | Auth | Admin
    public string Username { get; set; } = "anonymous";
    public string IpAddress { get; set; } = "unknown";
    public string Method { get; set; } = string.Empty;
    public string Path { get; set; } = string.Empty;
    public int StatusCode { get; set; }
    public string CorrelationId { get; set; } = string.Empty;
    public string Message { get; set; } = string.Empty;
    public string PreviousHash { get; set; } = "GENESIS";
    public string EntryHash { get; set; } = string.Empty;
}
