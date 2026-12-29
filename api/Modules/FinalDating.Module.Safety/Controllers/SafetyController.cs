using FinalDating.Core.ApiClient;
using FinalDating.Core.Auth;
using FinalDating.Core.DTOs;
using FinalDating.Module.Safety.Services;
using FinalDating.Shared.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FinalDating.Module.Safety.Controllers;

[Authorize]
[Route(ApiEndpoints.Safety.Base)]
public sealed class SafetyController(SafetyService service) : EnvelopeControllerBase
{
    [HttpGet("members")]
    [RequireApiPermission("safety.view")]
    public async Task<ActionResult<ApiResponseEnvelope<IReadOnlyList<ReportableMemberDto>>>> GetReportableMembers() =>
        Envelope(await service.GetReportableMembersAsync());

    [HttpGet("reports")]
    [RequireApiPermission("safety.view")]
    public async Task<ActionResult<ApiResponseEnvelope<IReadOnlyList<SafetyReportDto>>>> GetMyReports() =>
        Envelope(await service.GetMyReportsAsync());

    [HttpPost("reports")]
    [RequireApiPermission("safety.report")]
    public async Task<ActionResult<ApiResponseEnvelope<SafetyReportDto>>> SubmitReport([FromBody] CreateSafetyReportRequest request) =>
        Envelope(await service.SubmitReportAsync(request));

    [HttpGet("blocks")]
    [RequireApiPermission("safety.view")]
    public async Task<ActionResult<ApiResponseEnvelope<IReadOnlyList<BlockedUserDto>>>> GetBlocks() =>
        Envelope(await service.GetBlockedUsersAsync());

    [HttpPost("blocks")]
    [RequireApiPermission("safety.report")]
    public async Task<ActionResult<ApiResponseEnvelope<BlockedUserDto>>> Block([FromBody] BlockUserRequest request) =>
        Envelope(await service.BlockUserAsync(request));

    [HttpDelete("blocks/{userToken}")]
    [RequireApiPermission("safety.report")]
    public async Task<ActionResult<ApiResponseEnvelope<bool>>> Unblock(string userToken) =>
        Envelope(await service.UnblockUserAsync(userToken));

    [Authorize(Policy = ApiPolicies.ModeratorOrAdmin)]
    [HttpGet("admin/reports")]
    [RequireApiPermission("safety.moderate")]
    public async Task<ActionResult<ApiResponseEnvelope<IReadOnlyList<SafetyReportDto>>>> GetAdminQueue() =>
        Envelope(await service.GetAdminQueueAsync());

    [Authorize(Policy = ApiPolicies.ModeratorOrAdmin)]
    [HttpPost("admin/reports/{reportToken}/resolve")]
    [RequireApiPermission("safety.moderate")]
    public async Task<ActionResult<ApiResponseEnvelope<SafetyReportDto>>> Resolve(
        string reportToken, [FromBody] ResolveSafetyReportRequest request) =>
        Envelope(await service.ResolveReportAsync(reportToken, request));
}
