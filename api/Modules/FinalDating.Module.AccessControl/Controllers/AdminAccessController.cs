using FinalDating.Core.ApiClient;
using FinalDating.Core.Auth;
using FinalDating.Core.DTOs;
using FinalDating.Module.AccessControl.Services;
using FinalDating.Shared.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FinalDating.Module.AccessControl.Controllers;

[Authorize]
[Route(ApiEndpoints.AdminAccess.Base)]
public sealed class AdminAccessController(AdminAccessService service) : EnvelopeControllerBase
{
    [Authorize(Policy = ApiPolicies.ModeratorOrAdmin)]
    [HttpGet("dashboard")]
    public async Task<ActionResult<ApiResponseEnvelope<AdminDashboardStatsDto>>> GetDashboardStats() =>
        Envelope(await service.GetDashboardStatsAsync());

    [Authorize(Policy = ApiPolicies.AdminOnly)]
    [HttpGet("apis")]
    [RequireApiPermission("admin.permissions")]
    public async Task<ActionResult<ApiResponseEnvelope<IReadOnlyList<PortalPermissionRuleDto>>>> GetApis() =>
        Envelope(await service.GetAllPortalRulesAsync());

    [Authorize(Policy = ApiPolicies.AdminOnly)]
    [HttpPost("portal-permission")]
    [RequireApiPermission("admin.permissions")]
    public async Task<ActionResult<ApiResponseEnvelope<PortalPermissionRuleDto>>> UpdatePortalPermission(
        [FromBody] UpdatePortalPermissionRequest request) =>
        Envelope(await service.UpdatePortalPermissionAsync(request));

    [Authorize(Policy = ApiPolicies.AdminOnly)]
    [HttpGet("roles")]
    [RequireApiPermission("admin.permissions")]
    public async Task<ActionResult<ApiResponseEnvelope<IReadOnlyList<RoleSummaryDto>>>> GetRoles() =>
        Envelope(await service.GetRolesAsync());

    [Authorize(Policy = ApiPolicies.AdminOnly)]
    [HttpPost("roles")]
    [RequireApiPermission("admin.permissions")]
    public async Task<ActionResult<ApiResponseEnvelope<RoleSummaryDto>>> CreateRole([FromBody] CreateRoleRequest request) =>
        Envelope(await service.CreateRoleAsync(request));

    [Authorize(Policy = ApiPolicies.AdminOnly)]
    [HttpPost("role-permission")]
    [RequireApiPermission("admin.permissions")]
    public async Task<ActionResult<ApiResponseEnvelope<RoleSummaryDto>>> UpdateRolePermission(
        [FromBody] UpdateRolePermissionRequest request) =>
        Envelope(await service.UpdateRolePermissionAsync(request));

    [Authorize(Policy = ApiPolicies.AdminOnly)]
    [HttpGet("users")]
    [RequireApiPermission("admin.permissions")]
    public async Task<ActionResult<ApiResponseEnvelope<IReadOnlyList<AdminUserAccessDto>>>> GetUsers() =>
        Envelope(await service.GetUsersAsync());

    [Authorize(Policy = ApiPolicies.AdminOnly)]
    [HttpPost("user-role")]
    [RequireApiPermission("admin.permissions")]
    public async Task<ActionResult<ApiResponseEnvelope<bool>>> AssignUserRole([FromBody] AssignUserRoleRequest request) =>
        Envelope(await service.AssignUserRoleAsync(request));

    [Authorize(Policy = ApiPolicies.AdminOnly)]
    [HttpPost("user-permission")]
    [RequireApiPermission("admin.permissions")]
    public async Task<ActionResult<ApiResponseEnvelope<bool>>> UpdateUserPermission(
        [FromBody] UpdateUserPermissionRequest request) =>
        Envelope(await service.UpdateUserPermissionAsync(request));

    [Authorize(Policy = ApiPolicies.ModeratorOrAdmin)]
    [HttpGet("photos/pending")]
    [RequireApiPermission("photos.moderate")]
    public async Task<ActionResult<ApiResponseEnvelope<IReadOnlyList<PhotoModerationItemDto>>>> GetPendingPhotos() =>
        Envelope(await service.GetPendingPhotosAsync());

    [Authorize(Policy = ApiPolicies.ModeratorOrAdmin)]
    [HttpPost("photos/{photoToken}/approve")]
    [RequireApiPermission("photos.moderate")]
    public async Task<ActionResult<ApiResponseEnvelope<bool>>> ApprovePhoto(string photoToken) =>
        Envelope(await service.ApprovePhotoAsync(photoToken));

    [Authorize(Policy = ApiPolicies.ModeratorOrAdmin)]
    [HttpPost("photos/{photoToken}/reject")]
    [RequireApiPermission("photos.moderate")]
    public async Task<ActionResult<ApiResponseEnvelope<bool>>> RejectPhoto(string photoToken) =>
        Envelope(await service.RejectPhotoAsync(photoToken));

    [Authorize(Policy = ApiPolicies.AdminOnly)]
    [HttpGet("features")]
    [RequireApiPermission("admin.permissions")]
    public async Task<ActionResult<ApiResponseEnvelope<IReadOnlyList<FeatureFlagDto>>>> GetFeatures() =>
        Envelope(await service.GetAllFeaturesAsync());

    [Authorize(Policy = ApiPolicies.AdminOnly)]
    [HttpPost("features")]
    [RequireApiPermission("admin.permissions")]
    public async Task<ActionResult<ApiResponseEnvelope<FeatureFlagDto>>> CreateFeature([FromBody] CreateFeatureFlagRequest request) =>
        Envelope(await service.CreateFeatureAsync(request));

    [Authorize(Policy = ApiPolicies.AdminOnly)]
    [HttpPut("features/{key}/stage")]
    [RequireApiPermission("admin.permissions")]
    public async Task<ActionResult<ApiResponseEnvelope<FeatureFlagDto>>> UpdateFeatureStage(
        string key,
        [FromBody] UpdateFeatureFlagStageRequest request) =>
        Envelope(await service.UpdateFeatureStageAsync(key, request));

    [Authorize(Policy = ApiPolicies.AdminOnly)]
    [HttpGet("audit-logs")]
    [RequireApiPermission("admin.permissions")]
    public async Task<ActionResult<ApiResponseEnvelope<IReadOnlyList<AuditLogDto>>>> GetAuditLogs(
        [FromQuery] string? level = null,
        [FromQuery] string? source = null,
        [FromQuery] string? search = null,
        [FromQuery] int limit = 150) =>
        Envelope(await service.GetAuditLogsAsync(level, source, search, limit));

    [Authorize(Policy = ApiPolicies.AdminOnly)]
    [HttpGet("audit-logs/verify")]
    [RequireApiPermission("admin.permissions")]
    public async Task<ActionResult<ApiResponseEnvelope<AuditChainVerificationDto>>> VerifyAuditChain() =>
        Envelope(await service.VerifyAuditChainAsync());
}
