using FinalDating.Core.ApiClient;
using FinalDating.Core.Auth;
using FinalDating.Core.DTOs;
using FinalDating.Core.Modules;
using FinalDating.Data;
using FinalDating.Data.Entities;
using FinalDating.Shared.Services;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;

namespace FinalDating.Module.AccessControl.Services;

public sealed class AdminAccessService(
    FinalDatingDbContext db,
    UserManager<AppUser> userManager,
    RoleManager<AppRole> roleManager,
    IApiAccessControlService accessControl,
    AuditChainService auditChain,
    ModuleRegistry moduleRegistry,
    ITokenStore tokenStore,
    IConfiguration config) : FeatureServiceBase(tokenStore, config)
{
    public async Task<ApiResult<IReadOnlyList<PortalPermissionRuleDto>>> GetAllPortalRulesAsync()
    {
        var rules = await db.PortalPermissionRules.AsNoTracking()
            .OrderBy(r => r.ModuleCode).ThenBy(r => r.PermissionCode)
            .Select(r => new PortalPermissionRuleDto(
                r.PermissionCode, r.ModuleCode, r.Description,
                r.WebsiteAllowed, r.AppAllowed, r.AdminAllowed,
                r.ControllerName, r.RoutesSummary))
            .ToListAsync();
        return ApiResult<IReadOnlyList<PortalPermissionRuleDto>>.Ok(rules);
    }

    public async Task<ApiResult<PortalPermissionRuleDto>> CreatePortalApiAsync(CreatePortalApiRuleRequest request)
    {
        var session = await GetSessionAsync();
        var permCode = (request.PermissionCode ?? string.Empty).Trim().ToLowerInvariant();
        var moduleCode = (request.ModuleCode ?? string.Empty).Trim().ToLowerInvariant();

        if (string.IsNullOrWhiteSpace(permCode) || !permCode.Contains('.'))
            return ApiResult<PortalPermissionRuleDto>.Fail("ValidationError", "Permission code must follow '<module>.<action>' format (e.g. events.view).");

        if (string.IsNullOrWhiteSpace(moduleCode))
            moduleCode = permCode.Split('.')[0];

        if (await db.PortalPermissionRules.AnyAsync(r => r.PermissionCode == permCode))
            return ApiResult<PortalPermissionRuleDto>.Fail("PermissionExists", $"API permission '{permCode}' already exists.");

        var controllerName = (request.ControllerName ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(controllerName))
        {
            var pascal = char.ToUpperInvariant(moduleCode[0]) + moduleCode[1..];
            controllerName = $"{pascal}Controller";
        }

        var rule = new PortalPermissionRule
        {
            PermissionCode = permCode,
            ModuleCode = moduleCode,
            ControllerName = controllerName,
            RoutesSummary = (request.RoutesSummary ?? string.Empty).Trim(),
            Description = (request.Description ?? string.Empty).Trim(),
            WebsiteAllowed = request.WebsiteAllowed,
            AppAllowed = request.AppAllowed,
            AdminAllowed = request.AdminAllowed
        };
        db.PortalPermissionRules.Add(rule);

        var rolesToGrant = (request.GrantRoles ?? ["Admin"])
            .Where(r => !string.IsNullOrWhiteSpace(r))
            .Select(r => r.Trim())
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();

        foreach (var roleName in rolesToGrant)
        {
            if (await roleManager.RoleExistsAsync(roleName) &&
                !await db.RolePermissionRules.AnyAsync(rp => rp.RoleName == roleName && rp.PermissionCode == permCode))
            {
                db.RolePermissionRules.Add(new RolePermissionRule { RoleName = roleName, PermissionCode = permCode });
            }
        }

        await db.SaveChangesAsync();

        await auditChain.AppendAsync(
            "Info", "Admin", "AdminApiRule",
            session?.Username ?? "admin", "admin-portal", "POST",
            "/api/admin/access/apis", 200, null,
            $"Added API rule '{permCode}' ({controllerName}: {rule.RoutesSummary}).");

        return ApiResult<PortalPermissionRuleDto>.Ok(
            new PortalPermissionRuleDto(
                rule.PermissionCode, rule.ModuleCode, rule.Description,
                rule.WebsiteAllowed, rule.AppAllowed, rule.AdminAllowed,
                rule.ControllerName, rule.RoutesSummary),
            $"API rule '{permCode}' added ({controllerName}).");
    }

    public async Task<ApiResult<SyncPortalApisResultDto>> SyncDiscoveredApisAsync()
    {
        var session = await GetSessionAsync();
        var (added, updated, total) = await PortalApiDiscoveryHelper.SyncAsync(db, moduleRegistry);

        if (added > 0 || updated > 0)
        {
            await auditChain.AppendAsync(
                "Info", "Admin", "AdminApiSync",
                session?.Username ?? "admin", "admin-portal", "POST",
                "/api/admin/access/apis/sync", 200, null,
                $"Synced controller APIs: {added} added, {updated} updated ({total} total).");
        }

        return ApiResult<SyncPortalApisResultDto>.Ok(
            new SyncPortalApisResultDto(added, updated, total),
            added > 0 || updated > 0
                ? $"Synced controllers: {added} new API(s), {updated} updated."
                : $"All {total} API rules are already up to date.");
    }

    public async Task<ApiResult<PortalPermissionRuleDto>> UpdatePortalPermissionAsync(UpdatePortalPermissionRequest request)
    {
        var rule = await db.PortalPermissionRules.FirstOrDefaultAsync(r => r.PermissionCode == request.PermissionCode);
        if (rule is null)
            return ApiResult<PortalPermissionRuleDto>.Fail("PermissionNotFound", $"Unknown permission '{request.PermissionCode}'.");

        if (!Enum.TryParse<PortalType>(request.Portal, ignoreCase: true, out var portal))
            return ApiResult<PortalPermissionRuleDto>.Fail("InvalidPortal", $"Unknown portal '{request.Portal}'.");

        switch (portal)
        {
            case PortalType.Website: rule.WebsiteAllowed = request.IsAllowed; break;
            case PortalType.App: rule.AppAllowed = request.IsAllowed; break;
            case PortalType.Admin: rule.AdminAllowed = request.IsAllowed; break;
        }

        await db.SaveChangesAsync();
        return ApiResult<PortalPermissionRuleDto>.Ok(
            new PortalPermissionRuleDto(rule.PermissionCode, rule.ModuleCode, rule.Description,
                rule.WebsiteAllowed, rule.AppAllowed, rule.AdminAllowed,
                rule.ControllerName, rule.RoutesSummary),
            $"Updated '{rule.PermissionCode}' on {portal}.");
    }

    public async Task<ApiResult<IReadOnlyList<RoleSummaryDto>>> GetRolesAsync()
    {
        var roles = await roleManager.Roles.AsNoTracking().OrderBy(r => r.Name).ToListAsync();
        var perms = await db.RolePermissionRules.AsNoTracking().ToListAsync();

        var result = roles.Select(r => new RoleSummaryDto(
            r.Name ?? string.Empty,
            perms.Where(p => p.RoleName.Equals(r.Name, StringComparison.OrdinalIgnoreCase))
                 .Select(p => p.PermissionCode).OrderBy(x => x).ToList())).ToList();

        return ApiResult<IReadOnlyList<RoleSummaryDto>>.Ok(result);
    }

    public async Task<ApiResult<RoleSummaryDto>> CreateRoleAsync(CreateRoleRequest request)
    {
        var name = request.RoleName.Trim();
        if (string.IsNullOrWhiteSpace(name))
            return ApiResult<RoleSummaryDto>.Fail("InvalidRole", "Role name is required.");

        if (await roleManager.RoleExistsAsync(name))
            return ApiResult<RoleSummaryDto>.Fail("RoleExists", $"Role '{name}' already exists.");

        var res = await roleManager.CreateAsync(new AppRole(name));
        if (!res.Succeeded)
            return ApiResult<RoleSummaryDto>.Fail("RoleCreateFailed", string.Join(" ", res.Errors.Select(e => e.Description)));

        var perms = request.Permissions?.Distinct().ToList() ?? [];
        foreach (var p in perms)
            db.RolePermissionRules.Add(new RolePermissionRule { RoleName = name, PermissionCode = p });
        await db.SaveChangesAsync();

        return ApiResult<RoleSummaryDto>.Ok(new RoleSummaryDto(name, perms), $"Role '{name}' created.");
    }

    public async Task<ApiResult<RoleSummaryDto>> UpdateRolePermissionAsync(UpdateRolePermissionRequest request)
    {
        if (!await roleManager.RoleExistsAsync(request.RoleName))
            return ApiResult<RoleSummaryDto>.Fail("RoleNotFound", $"Role '{request.RoleName}' not found.");

        var existing = await db.RolePermissionRules.FirstOrDefaultAsync(
            r => r.RoleName == request.RoleName && r.PermissionCode == request.PermissionCode);

        if (request.IsGranted && existing is null)
            db.RolePermissionRules.Add(new RolePermissionRule { RoleName = request.RoleName, PermissionCode = request.PermissionCode });
        else if (!request.IsGranted && existing is not null)
            db.RolePermissionRules.Remove(existing);

        await db.SaveChangesAsync();
        var all = await db.RolePermissionRules.AsNoTracking()
            .Where(r => r.RoleName == request.RoleName)
            .Select(r => r.PermissionCode).OrderBy(x => x).ToListAsync();

        return ApiResult<RoleSummaryDto>.Ok(new RoleSummaryDto(request.RoleName, all), "Role permissions updated.");
    }

    public async Task<ApiResult<IReadOnlyList<AdminUserAccessDto>>> GetUsersAsync()
    {
        var users = await userManager.Users.AsNoTracking().OrderBy(u => u.UserName).ToListAsync();
        var overrides = await db.UserPermissionOverrides.AsNoTracking().ToListAsync();

        var result = new List<AdminUserAccessDto>();
        foreach (var user in users)
        {
            var roles = (await userManager.GetRolesAsync(user)).ToList();
            var userOv = overrides.Where(o => o.UserId == user.Id)
                .Select(o => $"{(o.IsGranted ? "+" : "-")}{o.PermissionCode}").ToList();
            var effective = await ((ApiAccessControlService)accessControl).GetEffectivePermissionsAsync(user.Id, roles);

            result.Add(new AdminUserAccessDto(
                EncryptToken(user.PublicGuid),
                user.UserName ?? string.Empty,
                user.FullName,
                user.Email ?? string.Empty,
                roles,
                userOv,
                effective));
        }

        return ApiResult<IReadOnlyList<AdminUserAccessDto>>.Ok(result);
    }

    public async Task<ApiResult<bool>> AssignUserRoleAsync(AssignUserRoleRequest request)
    {
        if (!TryDecryptToken(request.EncryptedUserId, out var userGuid))
            return InvalidToken<bool>();

        var user = await userManager.Users.FirstOrDefaultAsync(u => u.PublicGuid == userGuid);
        if (user is null) return ApiResult<bool>.Fail("UserNotFound", "User not found.");

        if (!await roleManager.RoleExistsAsync(request.RoleName))
            return ApiResult<bool>.Fail("RoleNotFound", $"Role '{request.RoleName}' does not exist.");

        var isInRole = await userManager.IsInRoleAsync(user, request.RoleName);
        if (request.Assign && !isInRole) await userManager.AddToRoleAsync(user, request.RoleName);
        else if (!request.Assign && isInRole) await userManager.RemoveFromRoleAsync(user, request.RoleName);

        return ApiResult<bool>.Ok(true, "User role updated.");
    }

    public async Task<ApiResult<bool>> UpdateUserPermissionAsync(UpdateUserPermissionRequest request)
    {
        var session = await GetSessionAsync();
        if (!TryDecryptToken(request.EncryptedUserId, out var userGuid))
            return InvalidToken<bool>();

        var user = await userManager.Users.AsNoTracking().FirstOrDefaultAsync(u => u.PublicGuid == userGuid);
        if (user is null) return ApiResult<bool>.Fail("UserNotFound", "User not found.");

        if (session is not null &&
            user.Id == session.UserId &&
            !request.IsGranted &&
            string.Equals(request.PermissionCode, "admin.permissions", StringComparison.OrdinalIgnoreCase))
        {
            return ApiResult<bool>.Fail("SelfLockoutPrevented", "You cannot revoke 'admin.permissions' from your own account.");
        }

        var ov = await db.UserPermissionOverrides.FirstOrDefaultAsync(
            o => o.UserId == user.Id && o.PermissionCode == request.PermissionCode);

        if (ov is null)
            db.UserPermissionOverrides.Add(new UserPermissionOverride
            {
                UserId = user.Id,
                PermissionCode = request.PermissionCode,
                IsGranted = request.IsGranted
            });
        else
            ov.IsGranted = request.IsGranted;

        await db.SaveChangesAsync();
        return ApiResult<bool>.Ok(true, "User permission override saved.");
    }

    private static readonly string[] ValidStages = ["Disabled", "Alpha", "Beta", "Live"];

    public async Task<ApiResult<IReadOnlyList<FeatureFlagDto>>> GetAllFeaturesAsync()
    {
        var flags = await db.FeatureFlags.AsNoTracking()
            .OrderBy(f => f.Name)
            .ToListAsync();

        return ApiResult<IReadOnlyList<FeatureFlagDto>>.Ok(flags.Select(f =>
            new FeatureFlagDto(f.Key, f.Name, f.Description, f.Stage, f.UpdatedBy, f.UpdatedAtUtc)).ToList());
    }

    public async Task<ApiResult<FeatureFlagDto>> CreateFeatureAsync(CreateFeatureFlagRequest request)
    {
        var session = await GetSessionAsync();
        var key = (request.Key ?? string.Empty).Trim().ToLowerInvariant().Replace(' ', '_');
        if (string.IsNullOrWhiteSpace(key) || string.IsNullOrWhiteSpace(request.Name))
            return ApiResult<FeatureFlagDto>.Fail("ValidationError", "Feature key and name are required.");

        var stage = ValidStages.FirstOrDefault(s => s.Equals(request.Stage?.Trim(), StringComparison.OrdinalIgnoreCase)) ?? "Alpha";
        if (await db.FeatureFlags.AnyAsync(f => f.Key == key))
            return ApiResult<FeatureFlagDto>.Fail("FeatureExists", $"Feature '{key}' already exists.");

        var flag = new FeatureFlag
        {
            Key = key,
            Name = request.Name.Trim(),
            Description = request.Description?.Trim() ?? string.Empty,
            Stage = stage,
            UpdatedBy = session?.Username ?? "admin",
            UpdatedAtUtc = DateTime.UtcNow
        };
        db.FeatureFlags.Add(flag);
        await db.SaveChangesAsync();

        return ApiResult<FeatureFlagDto>.Ok(
            new FeatureFlagDto(flag.Key, flag.Name, flag.Description, flag.Stage, flag.UpdatedBy, flag.UpdatedAtUtc),
            $"Feature '{flag.Name}' created in {flag.Stage} stage.");
    }

    public async Task<ApiResult<FeatureFlagDto>> UpdateFeatureStageAsync(string key, UpdateFeatureFlagStageRequest request)
    {
        var session = await GetSessionAsync();
        var cleanKey = (key ?? string.Empty).Trim().ToLowerInvariant();
        var stage = ValidStages.FirstOrDefault(s => s.Equals(request.Stage?.Trim(), StringComparison.OrdinalIgnoreCase));
        if (stage is null)
            return ApiResult<FeatureFlagDto>.Fail("InvalidStage", "Stage must be Disabled, Alpha, Beta, or Live.");

        var flag = await db.FeatureFlags.FirstOrDefaultAsync(f => f.Key == cleanKey);
        if (flag is null)
            return ApiResult<FeatureFlagDto>.Fail("FeatureNotFound", $"Feature '{cleanKey}' was not found.");

        flag.Stage = stage;
        flag.UpdatedBy = session?.Username ?? "admin";
        flag.UpdatedAtUtc = DateTime.UtcNow;
        await db.SaveChangesAsync();

        await auditChain.AppendAsync(
            "Info", "Admin", "FeatureRollout",
            session?.Username ?? "admin", "admin-portal", "PUT",
            $"/api/admin/access/features/{cleanKey}/stage", 200, null,
            $"Feature '{flag.Name}' moved to {stage}.");

        var msg = stage switch
        {
            "Beta" => $"'{flag.Name}' approved for all users in BETA!",
            "Live" => $"'{flag.Name}' launched LIVE for all users!",
            "Alpha" => $"'{flag.Name}' set to ALPHA (Admin/Moderator preview only).",
            _ => $"'{flag.Name}' disabled for all users."
        };
        return ApiResult<FeatureFlagDto>.Ok(
            new FeatureFlagDto(flag.Key, flag.Name, flag.Description, flag.Stage, flag.UpdatedBy, flag.UpdatedAtUtc),
            msg);
    }

    public async Task<ApiResult<IReadOnlyList<AuditLogDto>>> GetAuditLogsAsync(
        string? level, string? source, string? search, int limit = 150)
    {
        var query = db.AuditLogs.AsNoTracking().AsQueryable();

        if (!string.IsNullOrWhiteSpace(level) && !level.Equals("All", StringComparison.OrdinalIgnoreCase))
            query = query.Where(l => l.Level == level);

        if (!string.IsNullOrWhiteSpace(source) && !source.Equals("All", StringComparison.OrdinalIgnoreCase))
            query = query.Where(l => l.Source == source);

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLowerInvariant();
            query = query.Where(l =>
                l.Username.ToLower().Contains(term) ||
                l.IpAddress.ToLower().Contains(term) ||
                l.Path.ToLower().Contains(term) ||
                l.Message.ToLower().Contains(term) ||
                l.CorrelationId.ToLower().Contains(term));
        }

        var take = Math.Clamp(limit, 10, 500);
        var rows = await query
            .OrderByDescending(l => l.Id)
            .Take(take)
            .ToListAsync();

        var dtos = rows.Select(l => new AuditLogDto(
            l.Id, l.TimestampUtc, l.Level, l.Source, l.Category, l.Username, l.IpAddress,
            l.Method, l.Path, l.StatusCode, l.CorrelationId, l.Message, l.PreviousHash, l.EntryHash)).ToList();

        return ApiResult<IReadOnlyList<AuditLogDto>>.Ok(dtos);
    }

    public async Task<ApiResult<AuditChainVerificationDto>> VerifyAuditChainAsync()
    {
        var result = await auditChain.VerifyChainAsync();
        return ApiResult<AuditChainVerificationDto>.Ok(result);
    }

    public async Task<ApiResult<AdminDashboardStatsDto>> GetDashboardStatsAsync()
    {
        var now = DateTime.UtcNow;
        var activeNowCutoff = now.AddMinutes(-15);
        var active24hCutoff = now.AddHours(-24);
        var new7dCutoff = now.AddDays(-7);

        var totalUsers = await db.Users.CountAsync();
        var activeNowUsers = await db.Users.CountAsync(u => u.LastActiveUtc >= activeNowCutoff);
        var activeLast24hUsers = await db.Users.CountAsync(u => u.LastActiveUtc >= active24hCutoff);
        var newLast7DaysUsers = await db.Users.CountAsync(u => u.CreatedAtUtc >= new7dCutoff);
        var verifiedUsers = await db.Profiles.CountAsync(p => p.IsVerified);

        var goldUsers = await db.UserSubscriptions.CountAsync(s => s.PlanCode == "GOLD" && s.Status == "Active");
        var plusUsers = await db.UserSubscriptions.CountAsync(s => s.PlanCode == "PLUS" && s.Status == "Active");
        var freeUsers = Math.Max(0, totalUsers - goldUsers - plusUsers);

        var totalMatches = await db.Matches.CountAsync();
        var totalMessages = await db.ChatMessages.CountAsync();
        var totalReports = await db.SafetyReports.CountAsync();
        var pendingReports = await db.SafetyReports.CountAsync(r => r.Status == "Pending");
        var feedbackCount = await db.IssueReports.CountAsync();

        var alphaFeatures = await db.FeatureFlags.CountAsync(f => f.Stage == "Alpha");
        var betaFeatures = await db.FeatureFlags.CountAsync(f => f.Stage == "Beta");
        var liveFeatures = await db.FeatureFlags.CountAsync(f => f.Stage == "Live");

        var chain = await auditChain.VerifyChainAsync();
        var recentErrorCount = await db.AuditLogs.CountAsync(l =>
            (l.Level == "Error" || l.Level == "Security") && l.TimestampUtc >= active24hCutoff);

        return ApiResult<AdminDashboardStatsDto>.Ok(new AdminDashboardStatsDto(
            totalUsers,
            activeNowUsers,
            activeLast24hUsers,
            verifiedUsers,
            newLast7DaysUsers,
            freeUsers,
            plusUsers,
            goldUsers,
            totalMatches,
            totalMessages,
            pendingReports,
            totalReports,
            feedbackCount,
            alphaFeatures,
            betaFeatures,
            liveFeatures,
            chain.TotalBlocks,
            chain.IsValid,
            recentErrorCount));
    }
}
