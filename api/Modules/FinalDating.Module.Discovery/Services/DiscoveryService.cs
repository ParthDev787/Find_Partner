using System.Text.Json;
using FinalDating.Core.ApiClient;
using FinalDating.Core.Auth;
using FinalDating.Core.Common;
using FinalDating.Core.DTOs;
using FinalDating.Data;
using FinalDating.Shared.Services;
using FinalDating.Shared.SignalR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;

namespace FinalDating.Module.Discovery.Services;

public sealed class DiscoveryService(
    FinalDatingDbContext db,
    ITokenStore tokenStore,
    PresenceTracker presenceTracker,
    IConfiguration config) : FeatureServiceBase(tokenStore, config)
{
    public async Task<ApiResult<DiscoveryPreferencesDto>> GetPreferencesAsync()
    {
        var session = await GetSessionAsync();
        if (session is null) return NoSession<DiscoveryPreferencesDto>();

        var p = await db.Profiles.AsNoTracking().FirstOrDefaultAsync(x => x.UserId == session.UserId);
        if (p is null) return ApiResult<DiscoveryPreferencesDto>.Fail("ProfileNotFound", "Profile not found.");

        return ApiResult<DiscoveryPreferencesDto>.Ok(new DiscoveryPreferencesDto(
            p.DiscoveryMinAge,
            p.DiscoveryMaxAge,
            p.DiscoveryPreferredGender,
            p.DiscoveryMaxDistanceKm,
            p.DiscoveryInterestFilter));
    }

    public async Task<ApiResult<DiscoveryPreferencesDto>> UpdatePreferencesAsync(DiscoveryPreferencesDto dto)
    {
        var session = await GetSessionAsync();
        if (session is null) return NoSession<DiscoveryPreferencesDto>();

        var minAge = Math.Clamp(dto.MinAge, ParameterPolicies.MinAllowedAge, ParameterPolicies.MaxAllowedAge);
        var maxAge = Math.Clamp(Math.Max(minAge, dto.MaxAge), minAge, ParameterPolicies.MaxAllowedAge);

        var p = await db.Profiles.FirstOrDefaultAsync(x => x.UserId == session.UserId);
        if (p is null) return ApiResult<DiscoveryPreferencesDto>.Fail("ProfileNotFound", "Profile not found.");

        p.DiscoveryMinAge = minAge;
        p.DiscoveryMaxAge = maxAge;
        p.DiscoveryPreferredGender = string.IsNullOrWhiteSpace(dto.PreferredGender) ? "Everyone" : dto.PreferredGender.Trim();
        p.DiscoveryMaxDistanceKm = Math.Clamp(dto.MaxDistanceKm, 5, 20000);
        p.DiscoveryInterestFilter = string.IsNullOrWhiteSpace(dto.InterestFilter) ? null : dto.InterestFilter.Trim();

        await db.SaveChangesAsync();
        return ApiResult<DiscoveryPreferencesDto>.Ok(
            new DiscoveryPreferencesDto(p.DiscoveryMinAge, p.DiscoveryMaxAge, p.DiscoveryPreferredGender, p.DiscoveryMaxDistanceKm, p.DiscoveryInterestFilter),
            "Discovery preferences saved.");
    }

    public async Task<ApiResult<PagedResult<DiscoveryCardDto>>> GetFeedAsync(DiscoveryFilterDto filter)
    {
        var session = await GetSessionAsync();
        if (session is null) return NoSession<PagedResult<DiscoveryCardDto>>();

        var me = await db.Profiles.AsNoTracking().FirstOrDefaultAsync(x => x.UserId == session.UserId);
        if (me is null) return ApiResult<PagedResult<DiscoveryCardDto>>.Fail("ProfileNotFound", "Your profile was not found.");

        var myInterests = JsonSerializer.Deserialize<List<string>>(me.InterestsJson) ?? [];

        var swipedIds = await db.Swipes.AsNoTracking()
            .Where(s => s.FromUserId == session.UserId)
            .Select(s => s.ToUserId)
            .ToHashSetAsync();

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

        var candidates = await db.Profiles
            .Include(p => p.User)
            .Include(p => p.Photos)
            .AsNoTracking()
            .Where(p => p.UserId != session.UserId
                        && p.Age >= filter.MinAge
                        && p.Age <= filter.MaxAge
                        && !swipedIds.Contains(p.UserId)
                        && !blockedIds.Contains(p.UserId)
                        && !adminIds.Contains(p.UserId))
            .ToListAsync();

        var cards = new List<DiscoveryCardDto>();
        foreach (var c in candidates)
        {
            if (!string.Equals(filter.PreferredGender, "Everyone", StringComparison.OrdinalIgnoreCase) &&
                !string.Equals(c.Gender, filter.PreferredGender, StringComparison.OrdinalIgnoreCase))
                continue;

            var distance = GeoDistanceHelper.CalculateKm(me.Latitude, me.Longitude, c.Latitude, c.Longitude);
            if (distance > filter.MaxDistanceKm) continue;

            var interests = JsonSerializer.Deserialize<List<string>>(c.InterestsJson) ?? [];
            if (!string.IsNullOrWhiteSpace(filter.InterestFilter) &&
                !interests.Any(i => i.Contains(filter.InterestFilter.Trim(), StringComparison.OrdinalIgnoreCase)))
                continue;

            var shared = interests.Intersect(myInterests, StringComparer.OrdinalIgnoreCase).Count();
            var score = Math.Min(99, 60 + shared * 10 + (c.IsVerified ? 8 : 0));

            var photos = c.Photos
                .OrderByDescending(ph => ph.IsMain)
                .Select(ph => ph.Url)
                .ToList();

            cards.Add(new DiscoveryCardDto(
                EncryptToken(c.User.PublicGuid),
                c.User.UserName ?? string.Empty,
                c.User.FullName,
                c.Age,
                c.Gender,
                c.City,
                c.Occupation,
                c.LookingFor,
                c.Bio,
                distance,
                c.IsVerified,
                presenceTracker.IsOnline(c.UserId),
                c.User.LastActiveUtc,
                c.AvatarUrl ?? photos.FirstOrDefault(),
                photos,
                interests,
                score,
                c.Country));
        }

        var ordered = filter.OrderBy.Equals("lastActive", StringComparison.OrdinalIgnoreCase)
            ? cards.OrderByDescending(c => c.LastActiveUtc).ToList()
            : cards.OrderByDescending(c => c.CompatibilityScore).ThenBy(c => c.DistanceKm).ToList();

        var page = Math.Max(1, filter.Page);
        var pageSize = Math.Clamp(filter.PageSize, 1, 50);
        var paged = ordered.Skip((page - 1) * pageSize).Take(pageSize).ToList();

        return ApiResult<PagedResult<DiscoveryCardDto>>.Ok(new PagedResult<DiscoveryCardDto>
        {
            Items = paged,
            TotalCount = ordered.Count,
            Page = page,
            PageSize = pageSize
        });
    }
}
