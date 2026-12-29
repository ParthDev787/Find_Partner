using FinalDating.Api.Admin.Hubs;
using FinalDating.Data;
using FinalDating.Module.AccessControl.Services;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;

namespace FinalDating.Api.Admin.Services;

/// <summary>
/// Watches shared SQLite state whenever at least one Admin browser is connected over WebSocket,
/// pushing live dashboard stats and changed sections to /hubs/admin automatically.
/// </summary>
public sealed class AdminLiveWatcherService(
    IServiceScopeFactory scopeFactory,
    IHubContext<AdminHub> hubContext,
    ILogger<AdminLiveWatcherService> logger) : BackgroundService
{
    private readonly Dictionary<string, string> _lastScopes = new(StringComparer.Ordinal);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromMilliseconds(1500));
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            if (AdminHub.ConnectedClients <= 0)
            {
                _lastScopes.Clear();
                continue;
            }

            try
            {
                using var scope = scopeFactory.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<FinalDatingDbContext>();
                var current = await ComputeScopeFingerprintsAsync(db, stoppingToken);

                if (_lastScopes.Count == 0)
                {
                    foreach (var kv in current) _lastScopes[kv.Key] = kv.Value;
                    continue;
                }

                var changed = new List<string>();
                foreach (var (key, value) in current)
                {
                    if (!_lastScopes.TryGetValue(key, out var prev) || prev != value)
                    {
                        changed.Add(key);
                        _lastScopes[key] = value;
                    }
                }

                if (changed.Count == 0) continue;

                var accessService = scope.ServiceProvider.GetRequiredService<AdminAccessService>();
                var stats = await accessService.GetDashboardStatsAsync();
                if (!stats.Success || stats.Data is null) continue;

                await hubContext.Clients.Group("admins").SendAsync("AdminDataChanged", new
                {
                    stats = stats.Data,
                    changedScopes = changed,
                    timestampUtc = DateTime.UtcNow
                }, stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                logger.LogWarning(ex, "AdminLiveWatcherService tick failed");
            }
        }
    }

    private static async Task<Dictionary<string, string>> ComputeScopeFingerprintsAsync(
        FinalDatingDbContext db,
        CancellationToken ct)
    {
        var userCount = await db.Users.CountAsync(ct);
        var maxUserId = userCount > 0 ? await db.Users.MaxAsync(u => u.Id, ct) : 0;
        var maxLastActive = userCount > 0 ? await db.Users.MaxAsync(u => u.LastActiveUtc, ct) : DateTime.MinValue;
        var verifiedCount = await db.Profiles.CountAsync(p => p.IsVerified, ct);
        var goldCount = await db.UserSubscriptions.CountAsync(s => s.PlanCode == "GOLD" && s.Status == "Active", ct);
        var plusCount = await db.UserSubscriptions.CountAsync(s => s.PlanCode == "PLUS" && s.Status == "Active", ct);
        var userRoleCount = await db.UserRoles.CountAsync(ct);
        var rolePermCount = await db.RolePermissionRules.CountAsync(ct);
        var rolesCount = await db.Roles.CountAsync(ct);

        var matchCount = await db.Matches.CountAsync(ct);
        var messageCount = await db.ChatMessages.CountAsync(ct);

        var reportCount = await db.SafetyReports.CountAsync(ct);
        var pendingReports = await db.SafetyReports.CountAsync(r => r.Status == "Pending", ct);
        var maxReportId = reportCount > 0 ? await db.SafetyReports.MaxAsync(r => r.Id, ct) : 0;

        var totalPhotos = await db.Photos.IgnoreQueryFilters().CountAsync(ct);
        var pendingPhotos = await db.Photos.IgnoreQueryFilters().CountAsync(p => !p.IsApproved, ct);

        var feedbackCount = await db.IssueReports.CountAsync(ct);
        var maxFeedbackId = feedbackCount > 0 ? await db.IssueReports.MaxAsync(f => f.Id, ct) : 0;

        var flags = await db.FeatureFlags.AsNoTracking()
            .OrderBy(f => f.Key)
            .Select(f => f.Key + ":" + f.Stage + ":" + f.UpdatedAtUtc.Ticks)
            .ToListAsync(ct);

        var auditCount = await db.AuditLogs.CountAsync(ct);
        var maxAuditId = auditCount > 0 ? await db.AuditLogs.MaxAsync(a => a.Id, ct) : 0;

        var portalRules = await db.PortalPermissionRules.AsNoTracking()
            .Select(r => (r.WebsiteAllowed ? 1 : 0) + (r.AppAllowed ? 2 : 0) + (r.AdminAllowed ? 4 : 0))
            .SumAsync(ct);
        var portalRuleCount = await db.PortalPermissionRules.CountAsync(ct);

        return new Dictionary<string, string>(StringComparer.Ordinal)
        {
            ["stats"] = $"{userCount}|{maxUserId}|{maxLastActive.Ticks / TimeSpan.TicksPerMinute}|{verifiedCount}|{goldCount}|{plusCount}|{matchCount}|{messageCount}",
            ["roles"] = $"{userCount}|{maxUserId}|{rolesCount}|{userRoleCount}|{rolePermCount}",
            ["apis"] = $"{portalRuleCount}|{portalRules}",
            ["safety"] = $"{reportCount}|{pendingReports}|{maxReportId}",
            ["photos"] = $"{totalPhotos}|{pendingPhotos}",
            ["feedback"] = $"{feedbackCount}|{maxFeedbackId}",
            ["features"] = string.Join(",", flags),
            ["audit"] = $"{auditCount}|{maxAuditId}"
        };
    }
}
