using FinalDating.Core.ApiClient;
using FinalDating.Core.Auth;
using FinalDating.Core.DTOs;
using FinalDating.Module.Subscriptions.Services;
using FinalDating.Shared.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FinalDating.Module.Subscriptions.Controllers;

[Authorize]
[Route(ApiEndpoints.Subscriptions.Base)]
public sealed class SubscriptionsController(SubscriptionService service) : EnvelopeControllerBase
{
    [AllowAnonymous]
    [HttpGet("plans")]
    public async Task<ActionResult<ApiResponseEnvelope<IReadOnlyList<SubscriptionPlanDto>>>> GetPlans() =>
        Envelope(await service.GetPlansAsync());

    [HttpGet("current")]
    [RequireApiPermission("subscriptions.view")]
    public async Task<ActionResult<ApiResponseEnvelope<UserSubscriptionDto>>> GetCurrent() =>
        Envelope(await service.GetCurrentAsync());

    [HttpPost("subscribe")]
    [RequireApiPermission("subscriptions.manage")]
    public async Task<ActionResult<ApiResponseEnvelope<UserSubscriptionDto>>> Subscribe([FromBody] SubscribeRequest request) =>
        Envelope(await service.SubscribeAsync(request));
}
