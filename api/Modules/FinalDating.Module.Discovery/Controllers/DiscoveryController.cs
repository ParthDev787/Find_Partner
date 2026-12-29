using FinalDating.Core.ApiClient;
using FinalDating.Core.Auth;
using FinalDating.Core.DTOs;
using FinalDating.Module.Discovery.Services;
using FinalDating.Shared.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FinalDating.Module.Discovery.Controllers;

[Authorize]
[Route(ApiEndpoints.Discovery.Base)]
public sealed class DiscoveryController(DiscoveryService service) : EnvelopeControllerBase
{
    [HttpGet("feed")]
    [RequireApiPermission("discovery.view")]
    public async Task<ActionResult<ApiResponseEnvelope<PagedResult<DiscoveryCardDto>>>> GetFeed([FromQuery] DiscoveryFilterDto filter) =>
        Envelope(await service.GetFeedAsync(filter));

    [HttpGet("preferences")]
    [RequireApiPermission("discovery.view")]
    public async Task<ActionResult<ApiResponseEnvelope<DiscoveryPreferencesDto>>> GetPreferences() =>
        Envelope(await service.GetPreferencesAsync());

    [HttpPut("preferences")]
    [RequireApiPermission("discovery.view")]
    public async Task<ActionResult<ApiResponseEnvelope<DiscoveryPreferencesDto>>> UpdatePreferences([FromBody] DiscoveryPreferencesDto dto) =>
        Envelope(await service.UpdatePreferencesAsync(dto));
}
