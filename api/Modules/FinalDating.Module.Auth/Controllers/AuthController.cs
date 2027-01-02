using FinalDating.Core.ApiClient;
using FinalDating.Core.DTOs;
using FinalDating.Module.Auth.Services;
using FinalDating.Shared.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace FinalDating.Module.Auth.Controllers;

[EnableRateLimiting("AuthLimiter")]
[Route(ApiEndpoints.Auth.Base)]
public sealed class AuthController(AuthService authService) : EnvelopeControllerBase
{
    [AllowAnonymous]
    [EnableRateLimiting("UsernameCheckLimiter")]
    [HttpGet("check-username")]
    public async Task<ActionResult<ApiResponseEnvelope<UsernameAvailabilityDto>>> CheckUsername([FromQuery] string? username) =>
        Envelope(await authService.CheckUsernameAsync(username));

    [AllowAnonymous]
    [HttpPost("register")]
    public async Task<ActionResult<ApiResponseEnvelope<AuthResponseDto>>> Register([FromBody] RegisterRequest request) =>
        Envelope(await authService.RegisterAsync(request, Response));

    [AllowAnonymous]
    [HttpPost("login")]
    public async Task<ActionResult<ApiResponseEnvelope<AuthResponseDto>>> Login([FromBody] LoginRequest request) =>
        Envelope(await authService.LoginAsync(request, Response));

    [AllowAnonymous]
    [HttpPost("refresh")]
    public async Task<ActionResult<ApiResponseEnvelope<AuthResponseDto>>> Refresh([FromBody] RefreshTokenRequest? request) =>
        Envelope(await authService.RefreshAsync(request?.RefreshToken, Request, Response));

    [Authorize]
    [HttpPost("logout")]
    public async Task<ActionResult<ApiResponseEnvelope<bool>>> Logout() =>
        Envelope(await authService.LogoutAsync(Response));

    [Authorize]
    [HttpGet("me")]
    public async Task<ActionResult<ApiResponseEnvelope<AuthResponseDto>>> Me() =>
        Envelope(await authService.GetMeAsync());
}
