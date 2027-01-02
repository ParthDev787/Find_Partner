using System.Security.Claims;
using FinalDating.Core.Modules;

namespace FinalDating.Core.Auth;

public static class ApiPolicies
{
    public const string AuthenticatedUser = "AuthenticatedUser";
    public const string AdminOnly = "AdminOnly";
    public const string ModeratorOrAdmin = "ModeratorOrAdmin";
    public const string ClientPortal = "ClientPortal";
}

public static class JwtDefaults
{
    public const string DefaultIssuer = "FinalDating.Api";
    public const string DefaultAudience = "FinalDating.Client";
    public const string SecurityStampClaim = "sst";
    public const string PortalClaim = "portal";
    public const int MinimumSigningKeyLength = 32;

    public static string RequireStrongSecret(string? value, string settingName)
    {
        if (string.IsNullOrWhiteSpace(value) || value.Trim().Length < MinimumSigningKeyLength)
        {
            throw new InvalidOperationException(
                $"Missing or weak configuration '{settingName}'. Provide a cryptographically random secret of at least {MinimumSigningKeyLength} characters via environment variables or appsettings.Development.json.");
        }

        if (value.Contains("ChangeInProd", StringComparison.OrdinalIgnoreCase) ||
            value.StartsWith("FinalDating_SuperSecure_", StringComparison.OrdinalIgnoreCase) ||
            value.StartsWith("FinalDating_UrlToken_", StringComparison.OrdinalIgnoreCase))
        {
            throw new InvalidOperationException(
                $"Insecure placeholder detected in '{settingName}'. Replace it with a unique random secret.");
        }

        return value;
    }
}

public sealed record UserSession(
    long UserId,
    Guid PublicGuid,
    string Username,
    string FullName,
    IReadOnlyList<string> Roles,
    IReadOnlyList<string> Permissions)
{
    public bool IsAdmin => Roles.Any(r => r.Equals("Admin", StringComparison.OrdinalIgnoreCase));
    public bool IsModerator => IsAdmin || Roles.Any(r => r.Equals("Moderator", StringComparison.OrdinalIgnoreCase));
}

public interface ITokenStore
{
    Task<UserSession?> GetUserSessionAsync();
}

public interface IRealtimeNotifier
{
    Task NotifyUserAsync(long userId, string eventName, object payload);
}

public interface IApiAccessControlService
{
    PortalType CurrentPortal { get; }
    Task<bool> IsPortalAllowedAsync(string permissionCode, PortalType portal);
    Task<bool> IsUserAllowedAsync(long userId, string permissionCode);
}

[AttributeUsage(AttributeTargets.Class | AttributeTargets.Method, AllowMultiple = true)]
public sealed class RequireApiPermissionAttribute(string permissionCode) : Attribute
{
    public string PermissionCode { get; } = permissionCode;
}

public static class ClaimsPrincipalExtensions
{
    public static long GetUserId(this ClaimsPrincipal user)
    {
        var raw = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
        return long.TryParse(raw, out var id) ? id : 0;
    }

    public static Guid GetPublicGuid(this ClaimsPrincipal user)
    {
        var raw = user.FindFirstValue("pub_guid");
        return Guid.TryParse(raw, out var guid) ? guid : Guid.Empty;
    }
}
