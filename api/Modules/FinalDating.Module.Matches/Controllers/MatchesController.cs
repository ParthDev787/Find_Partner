using FinalDating.Core.ApiClient;
using FinalDating.Core.Auth;
using FinalDating.Core.DTOs;
using FinalDating.Module.Matches.Services;
using FinalDating.Shared.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace FinalDating.Module.Matches.Controllers;

[Authorize]
[Route(ApiEndpoints.Matches.Base)]
public sealed class MatchesController(MatchService service) : EnvelopeControllerBase
{
    [HttpPost("swipe")]
    [EnableRateLimiting("SwipeLimiter")]
    [RequireApiPermission("matches.swipe")]
    public async Task<ActionResult<ApiResponseEnvelope<SwipeResultDto>>> Swipe([FromBody] SwipeRequest request) =>
        Envelope(await service.SwipeAsync(request));

    [HttpGet]
    [RequireApiPermission("matches.view")]
    public async Task<ActionResult<ApiResponseEnvelope<IReadOnlyList<MatchItemDto>>>> GetMatches() =>
        Envelope(await service.GetMatchesAsync());

    [HttpGet("likes")]
    [RequireApiPermission("matches.view")]
    public async Task<ActionResult<ApiResponseEnvelope<IReadOnlyList<DiscoveryCardDto>>>> GetLikes([FromQuery] string predicate = "i-like") =>
        Envelope(await service.GetLikesAsync(predicate));

    [HttpGet("requests")]
    [RequireApiPermission("matches.view")]
    public async Task<ActionResult<ApiResponseEnvelope<IReadOnlyList<MatchRequestItemDto>>>> GetRequests() =>
        Envelope(await service.GetIncomingRequestsAsync());

    [HttpPost("requests/{token}/accept")]
    [RequireApiPermission("matches.swipe")]
    public async Task<ActionResult<ApiResponseEnvelope<SwipeResultDto>>> Accept(string token) =>
        Envelope(await service.RespondToRequestAsync(token, true));

    [HttpPost("requests/{token}/reject")]
    [RequireApiPermission("matches.swipe")]
    public async Task<ActionResult<ApiResponseEnvelope<SwipeResultDto>>> Reject(string token) =>
        Envelope(await service.RespondToRequestAsync(token, false));

    [HttpDelete("{token}")]
    [RequireApiPermission("matches.swipe")]
    public async Task<ActionResult<ApiResponseEnvelope<bool>>> Unmatch(string token) =>
        Envelope(await service.UnmatchAsync(token));

    [HttpGet("notifications")]
    [RequireApiPermission("matches.view")]
    public async Task<ActionResult<ApiResponseEnvelope<IReadOnlyList<MatchNotificationDto>>>> GetNotifications() =>
        Envelope(await service.GetNotificationsAsync());

    [HttpPost("notifications/{token}/read")]
    [RequireApiPermission("matches.view")]
    public async Task<ActionResult<ApiResponseEnvelope<bool>>> MarkRead(string token) =>
        Envelope(await service.MarkNotificationReadAsync(token));

    [HttpPost("notifications/read")]
    [RequireApiPermission("matches.view")]
    public async Task<ActionResult<ApiResponseEnvelope<bool>>> MarkAllRead() =>
        Envelope(await service.MarkAllNotificationsReadAsync());

    [HttpDelete("notifications/clear")]
    [RequireApiPermission("matches.view")]
    public async Task<ActionResult<ApiResponseEnvelope<bool>>> Clear() =>
        Envelope(await service.ClearNotificationsAsync());
}
