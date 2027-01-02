using System.Text.Json;
using FinalDating.Core.ApiClient;
using FinalDating.Core.Auth;
using FinalDating.Core.Common;
using FinalDating.Core.DTOs;
using FinalDating.Data;
using FinalDating.Data.Entities;
using FinalDating.Shared.Services;
using FinalDating.Shared.SignalR;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;

namespace FinalDating.Module.Profiles.Services;

public sealed class ProfileService(
    FinalDatingDbContext db,
    ITokenStore tokenStore,
    MediaStorageService mediaStorage,
    PresenceTracker presenceTracker,
    IConfiguration config) : FeatureServiceBase(tokenStore, config)
{
    private static readonly string[] CatalogInterests =
    [
        "Coffee", "Travel", "Hiking", "Photography", "Music",
        "Fitness", "Cooking", "Books", "Gaming", "Art",
        "Foodie", "Yoga", "Tech", "Cycling", "Pets", "Movies"
    ];

    public async Task<ApiResult<UserProfileDto>> GetMyProfileAsync()
    {
        var session = await GetSessionAsync();
        if (session is null) return NoSession<UserProfileDto>();

        var profile = await db.Profiles
            .IgnoreQueryFilters()
            .Include(p => p.User)
            .Include(p => p.Photos)
            .AsNoTracking()
            .FirstOrDefaultAsync(p => p.UserId == session.UserId);

        var (planCode, maxPhotos) = await GetUserPlanPhotoLimitAsync(session.UserId);
        return profile is null
            ? ApiResult<UserProfileDto>.Fail("ProfileNotFound", "Profile not found.")
            : ApiResult<UserProfileDto>.Ok(ToDto(profile, 0, includeUnapproved: true, isOwner: true, planCode, maxPhotos));
    }

    public async Task<ApiResult<UserProfileDto>> GetByTokenAsync(string encryptedToken)
    {
        var session = await GetSessionAsync();
        if (session is null) return NoSession<UserProfileDto>();

        if (!TryDecryptToken(encryptedToken, out var guid))
            return InvalidToken<UserProfileDto>("Profile URL token is invalid or tampered.");

        var me = await db.Profiles.AsNoTracking().FirstOrDefaultAsync(p => p.UserId == session.UserId);
        var target = await db.Profiles
            .Include(p => p.User)
            .Include(p => p.Photos)
            .AsNoTracking()
            .FirstOrDefaultAsync(p => p.User.PublicGuid == guid);

        if (target is null)
            return ApiResult<UserProfileDto>.Fail("ProfileNotFound", "Profile not found.");

        if (target.UserId != session.UserId)
        {
            var isBlocked = await db.Blocks.AsNoTracking().AnyAsync(b =>
                (b.BlockerUserId == session.UserId && b.BlockedUserId == target.UserId) ||
                (b.BlockerUserId == target.UserId && b.BlockedUserId == session.UserId));
            var isTargetAdmin = await (
                from ur in db.UserRoles
                join r in db.Roles on ur.RoleId equals r.Id
                where ur.UserId == target.UserId && r.Name == "Admin"
                select ur.UserId
            ).AnyAsync();

            if (isBlocked || isTargetAdmin)
                return ApiResult<UserProfileDto>.Fail("ProfileNotFound", "Profile not found.");
        }

        var distance = me is null
            ? 0
            : GeoDistanceHelper.CalculateKm(me.Latitude, me.Longitude, target.Latitude, target.Longitude);

        return ApiResult<UserProfileDto>.Ok(ToDto(target, distance, includeUnapproved: target.UserId == session.UserId, isOwner: target.UserId == session.UserId));
    }

    public async Task<ApiResult<PagedResult<UserProfileDto>>> SearchMembersAsync(DiscoveryFilterDto filter)
    {
        var session = await GetSessionAsync();
        if (session is null) return NoSession<PagedResult<UserProfileDto>>();

        var me = await db.Profiles.AsNoTracking().FirstOrDefaultAsync(p => p.UserId == session.UserId);

        var blockedIds = await db.Blocks.AsNoTracking()
            .Where(b => b.BlockerUserId == session.UserId || b.BlockedUserId == session.UserId)
            .Select(b => b.BlockerUserId == session.UserId ? b.BlockedUserId : b.BlockerUserId)
            .ToHashSetAsync();

        var adminIds = await (
            from ur in db.UserRoles
            join r in db.Roles on ur.RoleId equals r.Id
            where r.Name == "Admin"
            select ur.UserId
        ).ToHashSetAsync();

        var query = db.Profiles
            .Include(p => p.User)
            .Include(p => p.Photos)
            .AsNoTracking()
            .Where(p => p.UserId != session.UserId
                        && !blockedIds.Contains(p.UserId)
                        && !adminIds.Contains(p.UserId)
                        && p.Age >= filter.MinAge
                        && p.Age <= filter.MaxAge);

        if (!string.Equals(filter.PreferredGender, "Everyone", StringComparison.OrdinalIgnoreCase))
            query = query.Where(p => p.Gender == filter.PreferredGender);

        query = filter.OrderBy.Equals("created", StringComparison.OrdinalIgnoreCase)
            ? query.OrderByDescending(p => p.User.CreatedAtUtc)
            : query.OrderByDescending(p => p.User.LastActiveUtc);

        var total = await query.CountAsync();
        var page = Math.Max(1, filter.Page);
        var pageSize = Math.Clamp(filter.PageSize, 1, 50);
        var items = await query.Skip((page - 1) * pageSize).Take(pageSize).ToListAsync();

        var dtos = items.Select(p =>
        {
            var dist = me is null ? 0 : GeoDistanceHelper.CalculateKm(me.Latitude, me.Longitude, p.Latitude, p.Longitude);
            return ToDto(p, dist, includeUnapproved: false);
        }).ToList();

        return ApiResult<PagedResult<UserProfileDto>>.Ok(new PagedResult<UserProfileDto>
        {
            Items = dtos,
            TotalCount = total,
            Page = page,
            PageSize = pageSize
        });
    }

    public async Task<ApiResult<UserProfileDto>> UpdateMyProfileAsync(UpdateProfileRequest request)
    {
        var session = await GetSessionAsync();
        if (session is null) return NoSession<UserProfileDto>();

        if (!ValidationHelper.IsValidAge(request.Age))
            return ApiResult<UserProfileDto>.Fail("InvalidAge", $"Age must be between {ParameterPolicies.MinAllowedAge} and {ParameterPolicies.MaxAllowedAge}.");

        var profile = await db.Profiles
            .IgnoreQueryFilters()
            .Include(p => p.User)
            .Include(p => p.Photos)
            .FirstOrDefaultAsync(p => p.UserId == session.UserId);

        if (profile is null)
            return ApiResult<UserProfileDto>.Fail("ProfileNotFound", "Profile not found.");

        if (!string.IsNullOrWhiteSpace(request.FullName))
        {
            profile.User.FullName = request.FullName.Trim();
        }

        // Optional email update (validated & unique if non-empty) + visibility toggle
        if (request.Email is not null)
        {
            var trimmedEmail = request.Email.Trim().ToLowerInvariant();
            if (string.IsNullOrWhiteSpace(trimmedEmail))
            {
                profile.User.Email = null;
                profile.User.NormalizedEmail = null;
            }
            else
            {
                if (!System.Net.Mail.MailAddress.TryCreate(trimmedEmail, out var parsed) || parsed.Address != trimmedEmail)
                    return ApiResult<UserProfileDto>.Fail("InvalidEmail", "Please enter a valid email address.");

                var normalized = trimmedEmail.ToUpperInvariant();
                var taken = await db.Users.AnyAsync(u => u.Id != session.UserId && u.NormalizedEmail == normalized);
                if (taken)
                    return ApiResult<UserProfileDto>.Fail("EmailExists", "This email address is already used by another account.");

                profile.User.Email = trimmedEmail;
                profile.User.NormalizedEmail = normalized;
            }
        }

        profile.ShowEmailToOthers = request.ShowEmailToOthers;
        profile.Age = request.Age;
        profile.Gender = string.IsNullOrWhiteSpace(request.Gender) ? profile.Gender : request.Gender.Trim();
        profile.InterestedIn = string.IsNullOrWhiteSpace(request.InterestedIn) ? profile.InterestedIn : request.InterestedIn.Trim();
        profile.LookingFor = string.IsNullOrWhiteSpace(request.LookingFor) ? profile.LookingFor : request.LookingFor.Trim();
        profile.Bio = request.Bio?.Trim() ?? string.Empty;
        profile.City = string.IsNullOrWhiteSpace(request.City) ? profile.City : request.City.Trim();
        profile.Country = string.IsNullOrWhiteSpace(request.Country) ? profile.Country : request.Country.Trim();
        profile.Occupation = request.Occupation?.Trim() ?? string.Empty;
        profile.InterestsJson = JsonSerializer.Serialize(
            request.Interests.Where(i => !string.IsNullOrWhiteSpace(i)).Select(i => i.Trim()).Distinct().ToList());

        await db.SaveChangesAsync();
        var (planCode, maxPhotos) = await GetUserPlanPhotoLimitAsync(session.UserId);
        return ApiResult<UserProfileDto>.Ok(ToDto(profile, 0, includeUnapproved: true, isOwner: true, planCode, maxPhotos), "Profile updated.");
    }

    public async Task<ApiResult<ProfilePhotoDto>> UploadPhotoAsync(IFormFile file)
    {
        var session = await GetSessionAsync();
        if (session is null) return NoSession<ProfilePhotoDto>();

        var profile = await db.Profiles
            .IgnoreQueryFilters()
            .Include(p => p.Photos)
            .FirstOrDefaultAsync(p => p.UserId == session.UserId);

        if (profile is null)
            return ApiResult<ProfilePhotoDto>.Fail("ProfileNotFound", "Profile not found.");

        var (planCode, maxPhotos) = await GetUserPlanPhotoLimitAsync(session.UserId);
        if (profile.Photos.Count >= maxPhotos)
        {
            var limitMsg = planCode switch
            {
                "FREE" => $"Basic (Free) plan allows {maxPhotos} photo. Upgrade to Plus (3) or Gold (5) to upload more!",
                "PLUS" => $"Plus plan allows up to {maxPhotos} photos. Upgrade to Gold (5) to upload more!",
                _ => $"Maximum {maxPhotos} photos allowed on the {planCode} plan."
            };
            return ApiResult<ProfilePhotoDto>.Fail("PhotoLimitReached", limitMsg);
        }

        var (url, publicId, err) = await mediaStorage.UploadImageAsync(file);
        if (err is not null)
            return ApiResult<ProfilePhotoDto>.Fail("UploadFailed", err);

        // Uploaded photos are immediately active so users can set any uploaded photo as Main without waiting for admin approval.
        var isMain = !profile.Photos.Any(p => p.IsMain);

        var photo = new ProfilePhoto
        {
            UserId = session.UserId,
            Url = url,
            PublicId = publicId,
            IsMain = isMain,
            IsApproved = true
        };

        db.Photos.Add(photo);
        if (isMain) profile.AvatarUrl = url;
        await db.SaveChangesAsync();

        return ApiResult<ProfilePhotoDto>.Ok(
            new ProfilePhotoDto(EncryptToken(photo.PublicGuid), photo.Url, photo.IsMain, photo.IsApproved, photo.UploadedAtUtc),
            "Photo uploaded.");
    }

    public async Task<ApiResult<bool>> SetMainPhotoAsync(string encryptedPhotoId)
    {
        var session = await GetSessionAsync();
        if (session is null) return NoSession<bool>();

        if (!TryDecryptToken(encryptedPhotoId, out var photoGuid))
            return InvalidToken<bool>();

        var photos = await db.Photos.IgnoreQueryFilters()
            .Where(p => p.UserId == session.UserId)
            .ToListAsync();

        var target = photos.FirstOrDefault(p => p.PublicGuid == photoGuid);
        if (target is null)
            return ApiResult<bool>.Fail("PhotoNotFound", "Photo not found.");

        var (planCode, maxPhotos) = await GetUserPlanPhotoLimitAsync(session.UserId);
        if (photos.Count > maxPhotos)
        {
            return ApiResult<bool>.Fail(
                "PlanDowngradedPhotoLock",
                $"Your current {planCode} plan allows {maxPhotos} photo{(maxPhotos > 1 ? "s" : "")}, but you have {photos.Count} saved from your previous plan. Remove extra photos (or remove all and upload a new one), or upgrade to change your main photo.");
        }

        target.IsApproved = true;
        foreach (var p in photos) p.IsMain = p.Id == target.Id;
        var profile = await db.Profiles.FirstAsync(p => p.UserId == session.UserId);
        profile.AvatarUrl = target.Url;
        await db.SaveChangesAsync();

        return ApiResult<bool>.Ok(true, "Main photo updated.");
    }

    public async Task<ApiResult<bool>> DeletePhotoAsync(string encryptedPhotoId)
    {
        var session = await GetSessionAsync();
        if (session is null) return NoSession<bool>();

        if (!TryDecryptToken(encryptedPhotoId, out var photoGuid))
            return InvalidToken<bool>();

        var photos = await db.Photos.IgnoreQueryFilters()
            .Where(p => p.UserId == session.UserId)
            .ToListAsync();

        var photo = photos.FirstOrDefault(p => p.PublicGuid == photoGuid);
        if (photo is null)
            return ApiResult<bool>.Fail("PhotoNotFound", "Photo not found.");

        var (_, maxPhotos) = await GetUserPlanPhotoLimitAsync(session.UserId);
        var isOverPlanLimit = photos.Count > maxPhotos;
        var isLastPhoto = photos.Count == 1;

        if (photo.IsMain && !isOverPlanLimit && !isLastPhoto)
            return ApiResult<bool>.Fail("CannotDeleteMain", "Select another main photo before deleting this one.");

        await mediaStorage.DeleteImageAsync(photo.PublicId);
        db.Photos.Remove(photo);

        if (photo.IsMain)
        {
            // Clear AvatarUrl without auto-promoting another photo while downgraded or empty.
            var profile = await db.Profiles.FirstAsync(p => p.UserId == session.UserId);
            profile.AvatarUrl = null;
        }

        await db.SaveChangesAsync();

        return ApiResult<bool>.Ok(true, "Photo deleted.");
    }

    public Task<ApiResult<IReadOnlyList<string>>> GetInterestsCatalogAsync() =>
        Task.FromResult(ApiResult<IReadOnlyList<string>>.Ok(CatalogInterests));

    private async Task<(string PlanCode, int MaxPhotos)> GetUserPlanPhotoLimitAsync(long userId)
    {
        var now = DateTime.UtcNow;
        var sub = await db.UserSubscriptions.AsNoTracking()
            .FirstOrDefaultAsync(s => s.UserId == userId && s.Status == "Active" && (s.ExpiresAtUtc == null || s.ExpiresAtUtc > now));
        var planCode = string.IsNullOrWhiteSpace(sub?.PlanCode) ? "FREE" : sub.PlanCode.Trim().ToUpperInvariant();
        return (planCode, ParameterPolicies.GetMaxPhotosForPlan(planCode));
    }

    private UserProfileDto ToDto(
        UserProfile p,
        double distanceKm,
        bool includeUnapproved,
        bool isOwner = false,
        string planCode = "FREE",
        int maxPhotos = 1)
    {
        var interests = JsonSerializer.Deserialize<List<string>>(p.InterestsJson) ?? [];
        var photos = p.Photos
            .Where(ph => includeUnapproved || ph.IsApproved)
            .OrderByDescending(ph => ph.IsMain)
            .ThenByDescending(ph => ph.UploadedAtUtc)
            .Select(ph => new ProfilePhotoDto(EncryptToken(ph.PublicGuid), ph.Url, ph.IsMain, ph.IsApproved, ph.UploadedAtUtc))
            .ToList();

        // Only expose email to the profile owner or when the owner explicitly turns ON ShowEmailToOthers.
        var visibleEmail = (isOwner || p.ShowEmailToOthers) && !string.IsNullOrWhiteSpace(p.User.Email)
            ? p.User.Email
            : null;

        // Private login @username is sensitive and must only be returned to the profile owner.
        var visibleUsername = isOwner ? (p.User.UserName ?? string.Empty) : string.Empty;

        return new UserProfileDto(
            EncryptToken(p.User.PublicGuid),
            visibleUsername,
            p.User.FullName,
            p.Age,
            p.Gender,
            p.InterestedIn,
            p.LookingFor,
            p.Bio,
            p.City,
            p.Country,
            p.Occupation,
            distanceKm,
            p.IsVerified,
            presenceTracker.IsOnline(p.UserId),
            p.User.LastActiveUtc,
            p.AvatarUrl,
            photos,
            interests,
            visibleEmail,
            p.ShowEmailToOthers,
            planCode,
            maxPhotos);
    }
}
