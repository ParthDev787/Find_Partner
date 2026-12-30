using System.Text.Json;
using FinalDating.Core.ApiClient;
using FinalDating.Core.Auth;
using FinalDating.Core.Common;
using FinalDating.Core.DTOs;
using FinalDating.Data;
using FinalDating.Data.Entities;
using FinalDating.Shared.Services;
using Microsoft.EntityFrameworkCore;

namespace FinalDating.Module.Subscriptions.Services;

public sealed class SubscriptionService(
    FinalDatingDbContext db,
    ITokenStore tokenStore) : FeatureServiceBase(tokenStore)
{
    public async Task<ApiResult<IReadOnlyList<SubscriptionPlanDto>>> GetPlansAsync()
    {
        var rows = await db.SubscriptionPlans.AsNoTracking().ToListAsync();

        var plans = rows
            .OrderBy(p => p.MonthlyPrice)
            .Select(p => new SubscriptionPlanDto(
                p.Code,
                p.Name,
                p.MonthlyPrice,
                p.DailyLikesLimit,
                p.SuperLikesPerWeek,
                p.SeeWhoLikedYou,
                JsonSerializer.Deserialize<List<string>>(p.FeaturesJson) ?? [],
                ParameterPolicies.GetMaxPhotosForPlan(p.Code)))
            .ToList();

        return ApiResult<IReadOnlyList<SubscriptionPlanDto>>.Ok(plans);
    }

    public async Task<ApiResult<UserSubscriptionDto>> GetCurrentAsync()
    {
        var session = await GetSessionAsync();
        if (session is null) return NoSession<UserSubscriptionDto>();

        var sub = await db.UserSubscriptions.AsNoTracking().FirstOrDefaultAsync(s => s.UserId == session.UserId);
        var planCode = sub?.PlanCode ?? "FREE";
        var plan = await db.SubscriptionPlans.AsNoTracking().FirstOrDefaultAsync(p => p.Code == planCode)
                   ?? await db.SubscriptionPlans.AsNoTracking().FirstAsync(p => p.Code == "FREE");

        var todayStart = DateTime.UtcNow.Date;
        var weekStart = DateTime.UtcNow.AddDays(-7);

        var dailyLikesUsed = await db.Swipes.CountAsync(s =>
            s.FromUserId == session.UserId && s.Action != "Pass" && s.CreatedAtUtc >= todayStart);
        var weeklySuperUsed = await db.Swipes.CountAsync(s =>
            s.FromUserId == session.UserId && s.Action == "SuperLike" && s.CreatedAtUtc >= weekStart);

        return ApiResult<UserSubscriptionDto>.Ok(new UserSubscriptionDto(
            plan.Code,
            plan.Name,
            sub?.Status ?? "Active",
            dailyLikesUsed,
            plan.DailyLikesLimit,
            weeklySuperUsed,
            plan.SuperLikesPerWeek,
            plan.SeeWhoLikedYou,
            sub?.ExpiresAtUtc,
            ParameterPolicies.GetMaxPhotosForPlan(plan.Code)));
    }

    public async Task<ApiResult<UserSubscriptionDto>> SubscribeAsync(SubscribeRequest request)
    {
        var session = await GetSessionAsync();
        if (session is null) return NoSession<UserSubscriptionDto>();

        var code = request.PlanCode.Trim().ToUpperInvariant();
        var plan = await db.SubscriptionPlans.AsNoTracking().FirstOrDefaultAsync(p => p.Code == code);
        if (plan is null)
            return ApiResult<UserSubscriptionDto>.Fail("PlanNotFound", "Selected plan does not exist.");

        var sub = await db.UserSubscriptions.FirstOrDefaultAsync(s => s.UserId == session.UserId);
        if (sub is null)
        {
            sub = new UserSubscription { UserId = session.UserId };
            db.UserSubscriptions.Add(sub);
        }

        sub.PlanCode = plan.Code;
        sub.Status = "Active";
        sub.StartedAtUtc = DateTime.UtcNow;
        sub.ExpiresAtUtc = plan.MonthlyPrice > 0 ? DateTime.UtcNow.AddMonths(1) : null;
        await db.SaveChangesAsync();

        return await GetCurrentAsync();
    }
}
