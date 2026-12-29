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
    MediaStorageService mediaStorage,
    ITokenStore tokenStore,
    IConfiguration config) : FeatureServiceBase(tokenStore, config)
{
    public async Task<ApiResult<IReadOnlyList<PortalPermissionRuleDto>>> GetAllPortalRulesAsync()
    {
        var rules = await db.PortalPermissionRules.AsNoTracking()
            .OrderBy(r => r.ModuleCode).ThenBy(r => r.PermissionCode)
            .Select(r => new PortalPermissionRuleDto(
                r.PermissionCode, r.ModuleCode, r.Description,
                r.WebsiteAllowed, r.AppAllowed, r.AdminAllowed))
            .ToListAsync();
        return ApiResult<IReadOnlyList<PortalPermissionRuleDto>>.Ok(rules);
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
                rule.WebsiteAllowed, rule.AppAllowed, rule.AdminAllowed),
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
        if (!TryDecryptToken(request.EncryptedUserId, out var userGuid))
            return InvalidToken<bool>();

        var user = await userManager.Users.AsNoTracking().FirstOrDefaultAsync(u => u.PublicGuid == userGuid);
        if (user is null) return ApiResult<bool>.Fail("UserNotFound", "User not found.");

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

    public async Task<ApiResult<IReadOnlyList<PhotoModerationItemDto>>> GetPendingPhotosAsync()
    {
        var photos = await db.Photos.IgnoreQueryFilters()
            .Include(p => p.Profile).ThenInclude(pr => pr.User)
            .AsNoTracking()
            .Where(p => !p.IsApproved)
            .OrderBy(p => p.UploadedAtUtc)
            .ToListAsync();

        return ApiResult<IReadOnlyList<PhotoModerationItemDto>>.Ok(photos.Select(p => new PhotoModerationItemDto(
            EncryptToken(p.PublicGuid),
            p.Profile.User.UserName ?? string.Empty,
            p.Profile.User.FullName,
            p.Url,
            p.UploadedAtUtc)).ToList());
    }

    public async Task<ApiResult<bool>> ApprovePhotoAsync(string photoToken)
    {
        if (!TryDecryptToken(photoToken, out var guid)) return InvalidToken<bool>();

        var photo = await db.Photos.IgnoreQueryFilters()
            .Include(p => p.Profile)
            .FirstOrDefaultAsync(p => p.PublicGuid == guid);

        if (photo is null) return ApiResult<bool>.Fail("PhotoNotFound", "Photo not found.");

        photo.IsApproved = true;
        if (string.IsNullOrWhiteSpace(photo.Profile.AvatarUrl))
        {
            photo.IsMain = true;
            photo.Profile.AvatarUrl = photo.Url;
        }

        await db.SaveChangesAsync();
        return ApiResult<bool>.Ok(true, "Photo approved.");
    }

    public async Task<ApiResult<bool>> RejectPhotoAsync(string photoToken)
    {
        if (!TryDecryptToken(photoToken, out var guid)) return InvalidToken<bool>();

        var photo = await db.Photos.IgnoreQueryFilters().FirstOrDefaultAsync(p => p.PublicGuid == guid);
        if (photo is null) return ApiResult<bool>.Fail("PhotoNotFound", "Photo not found.");

        await mediaStorage.DeleteImageAsync(photo.PublicId);
        db.Photos.Remove(photo);
        await db.SaveChangesAsync();
        return ApiResult<bool>.Ok(true, "Photo rejected and removed.");
    }
}
