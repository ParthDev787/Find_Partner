using System.Diagnostics;
using System.Net;
using System.Text.Json;
using FinalDating.Core.ApiClient;
using FinalDating.Core.Auth;
using FinalDating.Core.Extensions;
using FinalDating.Core.Modules;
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
    IHostEnvironment env)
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
            logger.LogInformation("REQ {Method} {Path}{Query}",
                context.Request.Method, context.Request.Path, context.Request.QueryString);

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
        context.Response.Headers.TryAdd("Content-Security-Policy", "frame-ancestors 'none';");
        await next(context);
    }
}

public sealed class PortalSecurityMiddleware(RequestDelegate next)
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

public sealed class PortalApiAccessMiddleware(RequestDelegate next)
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
                    await MiddlewareJsonHelper.WriteErrorAsync(
                        context,
                        (int)HttpStatusCode.Forbidden,
                        "PortalPermissionDenied",
                        $"API '{req.PermissionCode}' is disabled on the {accessControl.CurrentPortal} portal.");
                    return;
                }

                if (context.User.Identity?.IsAuthenticated == true &&
                    accessControl.CurrentPortal != PortalType.Admin)
                {
                    var userId = context.User.GetUserId();
                    if (userId > 0 && !await accessControl.IsUserAllowedAsync(userId, req.PermissionCode))
                    {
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
