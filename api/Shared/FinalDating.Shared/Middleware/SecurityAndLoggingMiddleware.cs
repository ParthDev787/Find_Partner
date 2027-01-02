using System.Diagnostics;
using System.Net;
using System.Text.Json;
using FinalDating.Core.ApiClient;
using FinalDating.Core.Auth;
using FinalDating.Core.Common;
using FinalDating.Core.Extensions;
using FinalDating.Core.Modules;
using FinalDating.Shared.Services;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Serilog.Context;

namespace FinalDating.Shared.Middleware;

internal static class MiddlewareJsonHelper
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    public static async Task WriteErrorAsync(
        HttpContext context,
        int statusCode,
        string errorCode,
        string message)
    {
        if (context.Response.HasStarted) return;

        context.Response.StatusCode = statusCode;
        context.Response.ContentType = "application/json";
        var envelope = ApiResponseEnvelope<object>.FromResult(ApiResult<object>.Fail(errorCode, message));
        await context.Response.WriteAsync(JsonSerializer.Serialize(envelope, JsonOptions));
    }
}

public sealed class ExceptionHandlingMiddleware(
    RequestDelegate next,
    ILogger<ExceptionHandlingMiddleware> logger,
    IHostEnvironment env,
    AuditChainService auditChain)
{
    public async Task InvokeAsync(HttpContext context)
    {
        try
        {
            await next(context);
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Unhandled exception on {Method} {Path}", context.Request.Method, context.Request.Path);
            var username = context.User.Identity?.IsAuthenticated == true ? (context.User.Identity.Name ?? "unknown") : "anonymous";
            var ip = AuditChainService.GetClientIp(context);
            var corrId = context.Response.Headers["X-Correlation-Id"].FirstOrDefault() ?? context.Request.Headers["X-Correlation-Id"].FirstOrDefault() ?? string.Empty;

            await auditChain.AppendAsync(
                "Error",
                context.Request.Headers["X-FinalDating-Portal"].FirstOrDefault() ?? "API",
                "ServerException",
                username,
                ip,
                context.Request.Method,
                context.Request.Path.Value,
                (int)HttpStatusCode.InternalServerError,
                corrId,
                ex.Message);

            var msg = env.IsDevelopment() ? ex.Message : "An unexpected error occurred.";
            await MiddlewareJsonHelper.WriteErrorAsync(
                context,
                (int)HttpStatusCode.InternalServerError,
                "ServerError",
                msg);
        }
    }
}

public sealed class RequestLoggingMiddleware(RequestDelegate next, ILogger<RequestLoggingMiddleware> logger)
{
    public async Task InvokeAsync(HttpContext context)
    {
        var correlationId = context.Request.Headers["X-Correlation-Id"].FirstOrDefault()
                            ?? Guid.NewGuid().ToString("N");
        context.Response.Headers["X-Correlation-Id"] = correlationId;

        using (LogContext.PushProperty("CorrelationId", correlationId))
        {
            var sw = Stopwatch.StartNew();
            var safeQuery = context.Request.Path.StartsWithSegments("/hubs")
                ? string.Empty
                : LogSanitizer.RedactQueryString(context.Request.QueryString.Value);
            logger.LogInformation("REQ {Method} {Path}{Query}",
                context.Request.Method, LogSanitizer.CleanText(context.Request.Path.Value, 250), safeQuery);

            await next(context);

            sw.Stop();
            logger.LogInformation("RES {StatusCode} in {ElapsedMs}ms",
                context.Response.StatusCode, sw.ElapsedMilliseconds);
        }
    }
}

public sealed class SecurityHeadersMiddleware(RequestDelegate next)
{
    public async Task InvokeAsync(HttpContext context)
    {
        context.Response.Headers.TryAdd("X-Frame-Options", "DENY");
        context.Response.Headers.TryAdd("X-Content-Type-Options", "nosniff");
        context.Response.Headers.TryAdd("Referrer-Policy", "strict-origin-when-cross-origin");
        context.Response.Headers.TryAdd("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
        context.Response.Headers.TryAdd("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'; base-uri 'none';");
        await next(context);
    }
}

public sealed class PortalSecurityMiddleware(RequestDelegate next, AuditChainService auditChain)
{
    public const string PortalHeaderName = "X-FinalDating-Portal";

    public async Task InvokeAsync(HttpContext context, IApiAccessControlService accessControl)
    {
        var path = context.Request.Path.Value ?? string.Empty;

        if (HttpMethods.IsOptions(context.Request.Method) ||
            path == "/" ||
            path.Equals("/api/platform/health", StringComparison.OrdinalIgnoreCase) ||
            path.StartsWith("/hubs/", StringComparison.OrdinalIgnoreCase) ||
            path.StartsWith("/uploads/", StringComparison.OrdinalIgnoreCase))
        {
            await next(context);
            return;
        }

        if (path.StartsWith("/api/", StringComparison.OrdinalIgnoreCase) ||
            path.StartsWith("/openapi", StringComparison.OrdinalIgnoreCase))
        {
            var fetchMode = context.Request.Headers["Sec-Fetch-Mode"].ToString();
            if (fetchMode.Equals("navigate", StringComparison.OrdinalIgnoreCase))
            {
                await auditChain.AppendAsync(
                    "Security", accessControl.CurrentPortal.ToString(), "DirectApiBlocked",
                    context.User.Identity?.Name ?? "anonymous", AuditChainService.GetClientIp(context),
                    context.Request.Method, path, (int)HttpStatusCode.Forbidden,
                    context.Response.Headers["X-Correlation-Id"].FirstOrDefault(),
                    "Direct browser navigation to API endpoint blocked.");

                await MiddlewareJsonHelper.WriteErrorAsync(
                    context,
                    (int)HttpStatusCode.Forbidden,
                    "DirectApiAccessDenied",
                    "Direct browser navigation to API endpoints is disabled.");
                return;
            }

            var portalHeader = context.Request.Headers[PortalHeaderName].ToString();
            if (!portalHeader.Equals(accessControl.CurrentPortal.ToString(), StringComparison.OrdinalIgnoreCase))
            {
                var safePortalHeader = LogSanitizer.CleanText(portalHeader, 40);
                await auditChain.AppendAsync(
                    "Security", accessControl.CurrentPortal.ToString(), "InvalidPortalHeader",
                    context.User.Identity?.Name ?? "anonymous", AuditChainService.GetClientIp(context),
                    context.Request.Method, path, (int)HttpStatusCode.Forbidden,
                    context.Response.Headers["X-Correlation-Id"].FirstOrDefault(),
                    $"Missing or invalid {PortalHeaderName} header ('{safePortalHeader}').");

                await MiddlewareJsonHelper.WriteErrorAsync(
                    context,
                    (int)HttpStatusCode.Forbidden,
                    "InvalidPortalHeader",
                    $"Missing or invalid {PortalHeaderName} header for {accessControl.CurrentPortal} portal.");
                return;
            }
        }

        await next(context);
    }
}

public sealed class PortalApiAccessMiddleware(RequestDelegate next, AuditChainService auditChain)
{
    public async Task InvokeAsync(HttpContext context, IApiAccessControlService accessControl)
    {
        var endpoint = context.GetEndpoint();
        var requirements = endpoint?.Metadata.GetOrderedMetadata<RequireApiPermissionAttribute>();
        if (requirements is { Count: > 0 })
        {
            foreach (var req in requirements)
            {
                if (!await accessControl.IsPortalAllowedAsync(req.PermissionCode, accessControl.CurrentPortal))
                {
                    await auditChain.AppendAsync(
                        "Security", accessControl.CurrentPortal.ToString(), "PortalPermissionDenied",
                        context.User.Identity?.Name ?? "anonymous", AuditChainService.GetClientIp(context),
                        context.Request.Method, context.Request.Path.Value, (int)HttpStatusCode.Forbidden,
                        context.Response.Headers["X-Correlation-Id"].FirstOrDefault(),
                        $"Blocked API '{req.PermissionCode}' on {accessControl.CurrentPortal} portal.");

                    await MiddlewareJsonHelper.WriteErrorAsync(
                        context,
                        (int)HttpStatusCode.Forbidden,
                        "PortalPermissionDenied",
                        $"API '{req.PermissionCode}' is disabled on the {accessControl.CurrentPortal} portal.");
                    return;
                }

                if (context.User.Identity?.IsAuthenticated == true)
                {
                    var userId = context.User.GetUserId();
                    if (userId > 0 && !await accessControl.IsUserAllowedAsync(userId, req.PermissionCode))
                    {
                        await auditChain.AppendAsync(
                            "Security", accessControl.CurrentPortal.ToString(), "UserPermissionDenied",
                            context.User.Identity?.Name ?? "unknown", AuditChainService.GetClientIp(context),
                            context.Request.Method, context.Request.Path.Value, (int)HttpStatusCode.Forbidden,
                            context.Response.Headers["X-Correlation-Id"].FirstOrDefault(),
                            $"Permission '{req.PermissionCode}' denied for user.");

                        await MiddlewareJsonHelper.WriteErrorAsync(
                            context,
                            (int)HttpStatusCode.Forbidden,
                            "UserPermissionDenied",
                            $"Permission '{req.PermissionCode}' is revoked or not granted for your account.");
                        return;
                    }
                }
            }
        }

        await next(context);
    }
}
