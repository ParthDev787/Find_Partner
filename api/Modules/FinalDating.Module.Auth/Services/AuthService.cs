using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using FinalDating.Core.ApiClient;
using FinalDating.Core.Auth;
using FinalDating.Core.Common;
using FinalDating.Core.DTOs;
using FinalDating.Data;
using FinalDating.Data.Entities;
using FinalDating.Shared.Services;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Hosting;
using Microsoft.IdentityModel.Tokens;

namespace FinalDating.Module.Auth.Services;

public sealed class AuthService(
    UserManager<AppUser> userManager,
    FinalDatingDbContext db,
    ITokenStore tokenStore,
    IApiAccessControlService accessControl,
    AuditChainService auditChain,
    IConfiguration config,
    IHostEnvironment? env = null) : FeatureServiceBase(tokenStore, config)
{
    public async Task<ApiResult<UsernameAvailabilityDto>> CheckUsernameAsync(string? rawUsername)
    {
        var username = ValidationHelper.NormalizeUsername(rawUsername);
        if (!ValidationHelper.IsValidUsername(username))
        {
            return ApiResult<UsernameAvailabilityDto>.Ok(new UsernameAvailabilityDto(
                username, false, "Username must be 3–30 characters (letters, numbers, _ or .)."));
        }

        var exists = await userManager.FindByNameAsync(username) is not null;
        return ApiResult<UsernameAvailabilityDto>.Ok(new UsernameAvailabilityDto(
            username, !exists, exists ? "Username is already taken." : "Username is available!"));
    }

    public async Task<ApiResult<AuthResponseDto>> RegisterAsync(RegisterRequest request, HttpResponse? httpResponse = null)
    {
        var username = ValidationHelper.NormalizeUsername(request.Username);
        var rawEmail = (request.Email ?? string.Empty).Trim().ToLowerInvariant();
        string? email = string.IsNullOrWhiteSpace(rawEmail) ? null : rawEmail;

        if (!ValidationHelper.IsValidUsername(username))
            return ApiResult<AuthResponseDto>.Fail("InvalidUsername", "Unique @username must be 3–30 chars (letters, numbers, '_' or '.').");

        if (string.IsNullOrWhiteSpace(request.FullName))
            return ApiResult<AuthResponseDto>.Fail("ValidationError", "Profile name is required.");

        if (email is not null)
        {
            if (!System.Net.Mail.MailAddress.TryCreate(email, out var parsedMail) || parsedMail.Address != email)
                return ApiResult<AuthResponseDto>.Fail("InvalidEmail", "Please enter a valid email address (or leave it blank).");

            if (await userManager.FindByEmailAsync(email) is not null)
                return ApiResult<AuthResponseDto>.Fail("EmailExists", "This email address is already registered.");
        }

        if (!ValidationHelper.IsValidAge(request.Age))
            return ApiResult<AuthResponseDto>.Fail("InvalidAge", $"You must be between {ParameterPolicies.MinAllowedAge} and {ParameterPolicies.MaxAllowedAge} years old.");

        if (!ValidationHelper.IsStrongPassword(request.Password))
            return ApiResult<AuthResponseDto>.Fail("WeakPassword", "Password must be at least 8 characters with uppercase, lowercase, number, and symbol.");

        if (await userManager.FindByNameAsync(username) is not null)
            return ApiResult<AuthResponseDto>.Fail("UsernameExists", "This @username is already taken. Please choose another unique username.");

        var user = new AppUser
        {
            UserName = username,
            Email = email,
            FullName = request.FullName.Trim(),
            // Login is username-only; keep EmailConfirmed false until a real email verification flow completes.
            EmailConfirmed = false
        };

        var createResult = await userManager.CreateAsync(user, request.Password);
        if (!createResult.Succeeded)
            return ApiResult<AuthResponseDto>.Fail("RegisterFailed", string.Join(" ", createResult.Errors.Select(e => e.Description)));

        await userManager.AddToRoleAsync(user, "Member");

        var profile = new UserProfile
        {
            UserId = user.Id,
            Age = request.Age,
            Gender = string.IsNullOrWhiteSpace(request.Gender) ? "Other" : request.Gender.Trim(),
            InterestedIn = string.IsNullOrWhiteSpace(request.InterestedIn) ? "Everyone" : request.InterestedIn.Trim(),
            City = string.IsNullOrWhiteSpace(request.City) ? "Mumbai" : request.City.Trim(),
            Country = string.IsNullOrWhiteSpace(request.Country) ? "India" : request.Country.Trim(),
            AvatarUrl = null,
            DiscoveryPreferredGender = string.IsNullOrWhiteSpace(request.InterestedIn) ? "Everyone" : request.InterestedIn.Trim()
        };
        db.Profiles.Add(profile);
        db.UserSubscriptions.Add(new UserSubscription { UserId = user.Id, PlanCode = "FREE", Status = "Active" });
        await db.SaveChangesAsync();

        var response = await IssueTokensAsync(user, httpResponse);
        return ApiResult<AuthResponseDto>.Ok(response, "Account created successfully.");
    }

    public async Task<ApiResult<AuthResponseDto>> LoginAsync(LoginRequest request, HttpResponse? httpResponse = null)
    {
        var ip = AuditChainService.GetClientIp(httpResponse?.HttpContext);
        var portal = accessControl.CurrentPortal.ToString();
        var corrId = httpResponse?.HttpContext?.Response.Headers["X-Correlation-Id"].FirstOrDefault();

        var input = (request.Username ?? string.Empty).Trim().TrimStart('@');
        if (string.IsNullOrWhiteSpace(input) || string.IsNullOrWhiteSpace(request.Password))
            return ApiResult<AuthResponseDto>.Fail("ValidationError", "Username and password are required.");

        if (input.Contains('@'))
        {
            await auditChain.AppendAsync("Security", portal, "Auth", input, ip, "POST", "/api/auth/login", 400, corrId,
                "Blocked email login attempt — username-only policy.");
            return ApiResult<AuthResponseDto>.Fail("UsernameOnlyLogin", "Please sign in with your unique @username (not email).");
        }

        var username = ValidationHelper.NormalizeUsername(input);
        var user = await userManager.FindByNameAsync(username);

        if (user is not null && await userManager.IsLockedOutAsync(user))
        {
            await auditChain.AppendAsync("Security", portal, "Auth", username, ip, "POST", "/api/auth/login", 423, corrId,
                "Blocked login attempt on locked-out account.");
            return ApiResult<AuthResponseDto>.Fail("AccountLocked", "Too many failed attempts. Please try again in 15 minutes.");
        }

        if (user is null || !await userManager.CheckPasswordAsync(user, request.Password))
        {
            if (user is not null)
                await userManager.AccessFailedAsync(user);

            await auditChain.AppendAsync("Warning", portal, "Auth", username, ip, "POST", "/api/auth/login", 401, corrId,
                "Failed login attempt (invalid username or password).");
            return ApiResult<AuthResponseDto>.Fail("InvalidCredentials", "Invalid username or password.");
        }

        await userManager.ResetAccessFailedCountAsync(user);
        user.LastActiveUtc = DateTime.UtcNow;
        var response = await IssueTokensAsync(user, httpResponse);
        await auditChain.AppendAsync("Info", portal, "Auth", user.UserName, ip, "POST", "/api/auth/login", 200, corrId,
            $"User '{user.UserName}' signed in successfully.");
        return ApiResult<AuthResponseDto>.Ok(response, "Signed in successfully.");
    }

    private string RefreshCookieName => $"refreshToken_{accessControl.CurrentPortal}";

    public async Task<ApiResult<AuthResponseDto>> RefreshAsync(string? bodyRefreshToken, HttpRequest? httpRequest, HttpResponse? httpResponse)
    {
        var rawToken = !string.IsNullOrWhiteSpace(bodyRefreshToken)
            ? bodyRefreshToken
            : httpRequest?.Cookies[RefreshCookieName] ?? httpRequest?.Cookies["refreshToken"];

        if (string.IsNullOrWhiteSpace(rawToken))
            return ApiResult<AuthResponseDto>.Fail("MissingRefreshToken", "Refresh token was not supplied.");

        var hashedToken = TokenHashHelper.ComputeSha256(rawToken);
        var user = await userManager.Users.FirstOrDefaultAsync(
            u => u.RefreshToken == hashedToken && u.RefreshTokenExpiryUtc > DateTime.UtcNow);

        if (user is null)
            return ApiResult<AuthResponseDto>.Fail("InvalidRefreshToken", "Refresh token is invalid or expired.");

        var response = await IssueTokensAsync(user, httpResponse);
        return ApiResult<AuthResponseDto>.Ok(response, "Token refreshed.");
    }

    public async Task<ApiResult<bool>> LogoutAsync(HttpResponse? httpResponse)
    {
        var session = await GetSessionAsync();
        if (session is not null)
        {
            var user = await userManager.FindByIdAsync(session.UserId.ToString());
            if (user is not null)
            {
                user.RefreshToken = null;
                user.RefreshTokenExpiryUtc = null;
                // Rotating SecurityStamp immediately revokes all active JWTs for this user.
                await userManager.UpdateSecurityStampAsync(user);
            }
        }

        httpResponse?.Cookies.Delete(RefreshCookieName);
        httpResponse?.Cookies.Delete("refreshToken");
        return ApiResult<bool>.Ok(true, "Logged out.");
    }

    public async Task<ApiResult<AuthResponseDto>> GetMeAsync()
    {
        var session = await GetSessionAsync();
        if (session is null) return NoSession<AuthResponseDto>();

        var user = await userManager.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == session.UserId);
        if (user is null) return NoSession<AuthResponseDto>();

        var avatar = await db.Profiles.AsNoTracking()
            .Where(p => p.UserId == user.Id)
            .Select(p => p.AvatarUrl)
            .FirstOrDefaultAsync();

        return ApiResult<AuthResponseDto>.Ok(new AuthResponseDto(
            string.Empty,
            string.Empty,
            EncryptToken(user.PublicGuid),
            user.UserName ?? string.Empty,
            user.FullName,
            user.Email ?? string.Empty,
            avatar,
            session.Roles,
            session.Permissions,
            DateTime.UtcNow,
            DeriveHandle(user.PublicGuid)));
    }

    private async Task<AuthResponseDto> IssueTokensAsync(AppUser user, HttpResponse? httpResponse)
    {
        if (string.IsNullOrEmpty(user.SecurityStamp))
            user.SecurityStamp = Guid.NewGuid().ToString("N");

        var roles = (await userManager.GetRolesAsync(user)).ToList();
        var permissions = await ((ApiAccessControlService)accessControl).GetEffectivePermissionsAsync(user.Id, roles);
        var refreshToken = Convert.ToBase64String(RandomNumberGenerator.GetBytes(64));
        var refreshExpiry = DateTime.UtcNow.AddDays(ParameterPolicies.RefreshTokenDays);

        // Store only the SHA-256 hash in the database so a DB leak never exposes usable refresh tokens.
        user.RefreshToken = TokenHashHelper.ComputeSha256(refreshToken);
        user.RefreshTokenExpiryUtc = refreshExpiry;
        await userManager.UpdateAsync(user);

        var requireHttpsCookie = (env is not null && !env.IsDevelopment()) ||
                                 (httpResponse?.HttpContext?.Request.IsHttps == true);

        httpResponse?.Cookies.Delete("refreshToken");
        httpResponse?.Cookies.Append(RefreshCookieName, refreshToken, new CookieOptions
        {
            HttpOnly = true,
            Secure = requireHttpsCookie,
            SameSite = SameSiteMode.Strict,
            Path = "/api/auth",
            Expires = refreshExpiry
        });

        var claims = new List<Claim>
        {
            new(ClaimTypes.NameIdentifier, user.Id.ToString()),
            new(ClaimTypes.Name, user.UserName ?? string.Empty),
            new("pub_guid", user.PublicGuid.ToString()),
            new("full_name", user.FullName),
            new(JwtDefaults.SecurityStampClaim, user.SecurityStamp),
            new(JwtDefaults.PortalClaim, accessControl.CurrentPortal.ToString())
        };
        claims.AddRange(roles.Select(r => new Claim(ClaimTypes.Role, r)));

        var signingKey = JwtDefaults.RequireStrongSecret(Config?["Jwt:SigningKey"], "Jwt:SigningKey");
        var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(signingKey));
        var creds = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);
        // Short-lived access token (30 minutes) paired with HttpOnly refresh cookie rotation.
        var expiresAt = DateTime.UtcNow.AddMinutes(30);

        var jwt = new JwtSecurityToken(
            issuer: Config?["Jwt:Issuer"] ?? JwtDefaults.DefaultIssuer,
            audience: Config?["Jwt:Audience"] ?? JwtDefaults.DefaultAudience,
            claims: claims,
            expires: expiresAt,
            signingCredentials: creds);

        var avatar = await db.Profiles.AsNoTracking()
            .Where(p => p.UserId == user.Id)
            .Select(p => p.AvatarUrl)
            .FirstOrDefaultAsync();

        // Never expose the raw refresh token in JSON responses — it is transported strictly via HttpOnly cookie.
        return new AuthResponseDto(
            new JwtSecurityTokenHandler().WriteToken(jwt),
            string.Empty,
            EncryptToken(user.PublicGuid),
            user.UserName ?? string.Empty,
            user.FullName,
            user.Email ?? string.Empty,
            avatar,
            roles,
            permissions,
            expiresAt,
            DeriveHandle(user.PublicGuid));
    }
}
