using FinalDating.Core.ApiClient;
using FinalDating.Core.Auth;
using FinalDating.Core.DTOs;
using FinalDating.Module.Profiles.Services;
using FinalDating.Shared.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace FinalDating.Module.Profiles.Controllers;

[Authorize]
[Route(ApiEndpoints.Profiles.Base)]
public sealed class ProfilesController(ProfileService service) : EnvelopeControllerBase
{
    [HttpGet("me")]
    [RequireApiPermission("profiles.view")]
    public async Task<ActionResult<ApiResponseEnvelope<UserProfileDto>>> GetMe() =>
        Envelope(await service.GetMyProfileAsync());

    [HttpPut("me")]
    [RequireApiPermission("profiles.edit")]
    public async Task<ActionResult<ApiResponseEnvelope<UserProfileDto>>> UpdateMe([FromBody] UpdateProfileRequest request) =>
        Envelope(await service.UpdateMyProfileAsync(request));

    [HttpGet("search")]
    [RequireApiPermission("profiles.view")]
    public async Task<ActionResult<ApiResponseEnvelope<PagedResult<UserProfileDto>>>> Search([FromQuery] DiscoveryFilterDto filter) =>
        Envelope(await service.SearchMembersAsync(filter));

    [HttpGet("{token}")]
    [RequireApiPermission("profiles.view")]
    public async Task<ActionResult<ApiResponseEnvelope<UserProfileDto>>> GetByToken(string token) =>
        Envelope(await service.GetByTokenAsync(token));

    [HttpPost("me/photos")]
    [EnableRateLimiting("UploadLimiter")]
    [RequestSizeLimit(6 * 1024 * 1024)]
    [RequireApiPermission("profiles.edit")]
    public async Task<ActionResult<ApiResponseEnvelope<ProfilePhotoDto>>> UploadPhoto(IFormFile file) =>
        Envelope(await service.UploadPhotoAsync(file));

    [HttpPut("me/photos/{photoToken}/set-main")]
    [RequireApiPermission("profiles.edit")]
    public async Task<ActionResult<ApiResponseEnvelope<bool>>> SetMainPhoto(string photoToken) =>
        Envelope(await service.SetMainPhotoAsync(photoToken));

    [HttpDelete("me/photos/{photoToken}")]
    [RequireApiPermission("profiles.edit")]
    public async Task<ActionResult<ApiResponseEnvelope<bool>>> DeletePhoto(string photoToken) =>
        Envelope(await service.DeletePhotoAsync(photoToken));

    [AllowAnonymous]
    [HttpGet("catalog/interests")]
    public async Task<ActionResult<ApiResponseEnvelope<IReadOnlyList<string>>>> GetInterests() =>
        Envelope(await service.GetInterestsCatalogAsync());
}
