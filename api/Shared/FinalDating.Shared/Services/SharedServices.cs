using CloudinaryDotNet;
using CloudinaryDotNet.Actions;
using FinalDating.Core.ApiClient;
using FinalDating.Core.Auth;
using FinalDating.Core.Common;
using FinalDating.Core.Modules;
using FinalDating.Data;
using FinalDating.Data.Entities;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Hosting;

namespace FinalDating.Shared.Services;

public sealed record PortalContext(PortalType Portal);

/// <summary>Shared base for module services validating sessions and encrypted URL tokens.</summary>
public abstract class FeatureServiceBase(ITokenStore tokenStore, IConfiguration? config = null)
{
    protected IConfiguration? Config => config;
    protected async Task<UserSession?> GetSessionAsync()
    {
        var session = await tokenStore.GetUserSessionAsync();
        return session is null || session.UserId <= 0 ? null : session;
    }

    protected bool TryDecryptToken(string? encryptedToken, out Guid guid) =>
        UrlTokenProtector.TryDecryptGuid(encryptedToken, out guid, config?["UrlToken:Secret"]);

    protected string EncryptToken(Guid guid) =>
        UrlTokenProtector.EncryptGuid(guid, config?["UrlToken:Secret"]);

    protected string DeriveHandle(Guid guid) =>
        UrlTokenProtector.DerivePublicHandle(guid, config?["UrlToken:Secret"]);

    protected static ApiResult<T> NoSession<T>() =>
        ApiResult<T>.Fail("NoSession", "Session expired or invalid. Please sign in again.");

    protected static ApiResult<T> InvalidToken<T>(string message = "URL token is invalid or tampered.") =>
        ApiResult<T>.Fail("InvalidToken", message);

    protected static ApiResult<T> Forbidden<T>(string message) =>
        ApiResult<T>.Fail("Forbidden", message);
}

/// <summary>Shared controller base wrapping ApiResult into the standard response envelope.</summary>
[ApiController]
public abstract class EnvelopeControllerBase : ControllerBase
{
    protected ActionResult<ApiResponseEnvelope<T>> Envelope<T>(ApiResult<T> result) =>
        Ok(ApiResponseEnvelope<T>.FromResult(result));
}

public sealed class HttpContextTokenStore(
    IHttpContextAccessor accessor,
    UserManager<AppUser> userManager,
    IApiAccessControlService accessControl) : ITokenStore
{
    public async Task<UserSession?> GetUserSessionAsync()
    {
        var principal = accessor.HttpContext?.User;
        if (principal?.Identity?.IsAuthenticated != true) return null;

        var userId = principal.GetUserId();
        if (userId <= 0) return null;

        var user = await userManager.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == userId);
        if (user is null) return null;

        // Validate SecurityStamp so logging out immediately invalidates previously issued JWTs.
        var tokenStamp = principal.FindFirst(JwtDefaults.SecurityStampClaim)?.Value;
        if (!string.IsNullOrEmpty(tokenStamp) &&
            !string.Equals(tokenStamp, user.SecurityStamp, StringComparison.Ordinal))
        {
            return null;
        }

        var roles = await userManager.GetRolesAsync(user);
        var perms = await ((ApiAccessControlService)accessControl).GetEffectivePermissionsAsync(userId, roles);
        return new UserSession(user.Id, user.PublicGuid, user.UserName ?? string.Empty, user.FullName, roles.ToList(), perms);
    }
}

public sealed class ApiAccessControlService(
    PortalContext portalContext,
    FinalDatingDbContext db) : IApiAccessControlService
{
    public PortalType CurrentPortal => portalContext.Portal;

    public async Task<bool> IsPortalAllowedAsync(string permissionCode, PortalType portal)
    {
        var rule = await db.PortalPermissionRules.AsNoTracking()
            .FirstOrDefaultAsync(r => r.PermissionCode == permissionCode);

        // Fail closed: unknown or unsynced permission codes must be explicitly registered before allowing access.
        if (rule is null) return false;

        return portal switch
        {
            PortalType.Website => rule.WebsiteAllowed,
            PortalType.App => rule.AppAllowed,
            PortalType.Admin => rule.AdminAllowed,
            _ => false
        };
    }

    public async Task<bool> IsUserAllowedAsync(long userId, string permissionCode)
    {
        var user = await db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == userId);
        if (user is null) return false;

        var roles = await (
            from ur in db.UserRoles
            join r in db.Roles on ur.RoleId equals r.Id
            where ur.UserId == userId
            select r.Name!
        ).ToListAsync();

        var effective = await GetEffectivePermissionsAsync(userId, roles);
        return effective.Contains(permissionCode, StringComparer.OrdinalIgnoreCase);
    }

    public async Task<IReadOnlyList<string>> GetEffectivePermissionsAsync(long userId, IEnumerable<string> roles)
    {
        var roleList = roles.ToList();
        var rolePerms = await db.RolePermissionRules.AsNoTracking()
            .Where(r => roleList.Contains(r.RoleName))
            .Select(r => r.PermissionCode)
            .ToListAsync();

        var set = new HashSet<string>(rolePerms, StringComparer.OrdinalIgnoreCase);

        var overrides = await db.UserPermissionOverrides.AsNoTracking()
            .Where(o => o.UserId == userId)
            .ToListAsync();

        foreach (var ov in overrides)
        {
            if (ov.IsGranted) set.Add(ov.PermissionCode);
            else set.Remove(ov.PermissionCode);
        }

        return set.OrderBy(x => x).ToList();
    }
}

public sealed class CloudinaryOptions
{
    public string CloudName { get; set; } = string.Empty;
    public string ApiKey { get; set; } = string.Empty;
    public string ApiSecret { get; set; } = string.Empty;
}

/// <summary>Uploads media to Cloudinary when configured, or falls back cleanly to local wwwroot/uploads.</summary>
public sealed class MediaStorageService(IConfiguration config, IHostEnvironment env)
{
    public async Task<(string Url, string? PublicId, string? Error)> UploadImageAsync(IFormFile file)
    {
        if (file.Length == 0) return (string.Empty, null, "Empty file.");
        if (file.Length > ParameterPolicies.MaxProfilePhotoBytes)
            return (string.Empty, null, "Photo exceeds the 5 MB upload limit.");

        // Validate file extension, Content-Type, AND real binary magic-byte signature before storing.
        byte[] header = new byte[12];
        int bytesRead;
        await using (var peek = file.OpenReadStream())
        {
            bytesRead = await peek.ReadAsync(header.AsMemory(0, header.Length));
        }

        var (valid, safeExt, _, validationError) = FileSignatureValidator.ValidateImage(
            file.FileName, file.ContentType, header.AsSpan(0, bytesRead));
        if (!valid)
            return (string.Empty, null, validationError ?? "Invalid image file.");

        var cloudName = config["CloudinarySettings:CloudName"];
        var apiKey = config["CloudinarySettings:ApiKey"];
        var apiSecret = config["CloudinarySettings:ApiSecret"];

        if (!string.IsNullOrWhiteSpace(cloudName) &&
            !string.IsNullOrWhiteSpace(apiKey) &&
            !string.IsNullOrWhiteSpace(apiSecret) &&
            !cloudName.StartsWith("YOUR_"))
        {
            var cloudinary = new Cloudinary(new Account(cloudName, apiKey, apiSecret));
            await using var stream = file.OpenReadStream();
            var uploadParams = new ImageUploadParams
            {
                File = new FileDescription($"photo{safeExt}", stream),
                Transformation = new Transformation().Height(700).Width(700).Crop("fill").Gravity("face"),
                Folder = "final-dating-app"
            };
            var result = await cloudinary.UploadAsync(uploadParams);
            if (result.Error is not null)
                return (string.Empty, null, result.Error.Message);

            return (result.SecureUrl.ToString(), result.PublicId, null);
        }

        // Zero-config shared local storage fallback across Website/Admin/App portals
        var uploadsRoot = GetSharedUploadsRoot(env);
        Directory.CreateDirectory(uploadsRoot);
        var fileName = $"{Guid.NewGuid():N}{safeExt}";
        var fullPath = Path.Combine(uploadsRoot, fileName);

        await using var fs = File.Create(fullPath);
        await file.CopyToAsync(fs);
        return ($"/uploads/{fileName}", $"local:{fileName}", null);
    }

    public static string GetSharedUploadsRoot(IHostEnvironment env) =>
        Path.GetFullPath(Path.Combine(env.ContentRootPath, "..", "..", "uploads"));

    public async Task DeleteImageAsync(string? publicId)
    {
        if (string.IsNullOrWhiteSpace(publicId)) return;

        if (publicId.StartsWith("local:", StringComparison.Ordinal))
        {
            var name = Path.GetFileName(publicId["local:".Length..]);
            if (string.IsNullOrWhiteSpace(name)) return;
            var path = Path.Combine(GetSharedUploadsRoot(env), name);
            if (File.Exists(path)) File.Delete(path);
            return;
        }

        var cloudName = config["CloudinarySettings:CloudName"];
        var apiKey = config["CloudinarySettings:ApiKey"];
        var apiSecret = config["CloudinarySettings:ApiSecret"];
        if (!string.IsNullOrWhiteSpace(cloudName) && !string.IsNullOrWhiteSpace(apiKey) && !string.IsNullOrWhiteSpace(apiSecret))
        {
            var cloudinary = new Cloudinary(new Account(cloudName, apiKey, apiSecret));
            await cloudinary.DestroyAsync(new DeletionParams(publicId));
        }
    }
}

public sealed class LogUserActivityFilter(FinalDatingDbContext db) : IAsyncActionFilter
{
    public async Task OnActionExecutionAsync(ActionExecutingContext context, ActionExecutionDelegate next)
    {
        var executed = await next();
        if (executed.HttpContext.User.Identity?.IsAuthenticated != true) return;

        var userId = executed.HttpContext.User.GetUserId();
        if (userId <= 0) return;

        await db.Users
            .Where(u => u.Id == userId)
            .ExecuteUpdateAsync(s => s.SetProperty(u => u.LastActiveUtc, DateTime.UtcNow));
    }
}
