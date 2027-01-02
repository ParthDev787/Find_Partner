using FinalDating.Core.ApiClient;
using FinalDating.Core.Auth;
using FinalDating.Core.DTOs;
using FinalDating.Module.Feedback.Services;
using FinalDating.Shared.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace FinalDating.Module.Feedback.Controllers;

[Authorize]
[Route(ApiEndpoints.Feedback.Base)]
public sealed class FeedbackController(FeedbackService service) : EnvelopeControllerBase
{
    [HttpGet]
    [RequireApiPermission("feedback.view")]
    public async Task<ActionResult<ApiResponseEnvelope<IReadOnlyList<FeedbackSubmissionDto>>>> GetMine() =>
        Envelope(await service.GetMyFeedbackAsync());

    [AllowAnonymous]
    [EnableRateLimiting("ReportLimiter")]
    [RequestSizeLimit(30 * 1024 * 1024)]
    [RequireApiPermission("feedback.submit")]
    [HttpPost]
    public async Task<ActionResult<ApiResponseEnvelope<FeedbackSubmissionDto>>> Submit([FromForm] SubmitFeedbackForm form) =>
        Envelope(await service.SubmitAsync(form, AuditChainService.GetClientIp(HttpContext)));

    [Authorize(Policy = ApiPolicies.ModeratorOrAdmin)]
    [HttpGet("admin")]
    [RequireApiPermission("feedback.moderate")]
    public async Task<ActionResult<ApiResponseEnvelope<IReadOnlyList<FeedbackSubmissionDto>>>> GetAdminInbox() =>
        Envelope(await service.GetAllForAdminAsync());
}
