using FinalDating.Core.ApiClient;
using FinalDating.Core.Common;
using FinalDating.Core.DTOs;
using FinalDating.Shared.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Serilog;
using Serilog.Context;

namespace FinalDating.Shared.Controllers;

[AllowAnonymous]
[EnableRateLimiting("LogsLimiter")]
[ApiController]
[Route(ApiEndpoints.Logs.Base)]
public sealed class LogsController(AuditChainService auditChain) : ControllerBase
{
    [HttpPost]
    public async Task<IActionResult> LogFrontendEvent([FromBody] FrontendLogRequest log)
    {
        var msg = LogSanitizer.CleanText(log.Message, 1000);
        var url = LogSanitizer.CleanText(log.Url, 500);
        var rawCorr = log.CorrelationId ?? Request.Headers["X-Correlation-Id"].FirstOrDefault() ?? "none";
        var correlationId = LogSanitizer.CleanText(rawCorr, 100);
        var isAuthenticated = User.Identity?.IsAuthenticated == true;
        var username = isAuthenticated ? (User.Identity?.Name ?? "unknown") : "anonymous";
        var ip = AuditChainService.GetClientIp(HttpContext);

        var isError = string.Equals(log.Level, "error", StringComparison.OrdinalIgnoreCase);
        var isWarn = string.Equals(log.Level, "warn", StringComparison.OrdinalIgnoreCase) ||
                     string.Equals(log.Level, "warning", StringComparison.OrdinalIgnoreCase);
        var level = isError ? "Error" : isWarn ? "Warning" : "Info";

        using (LogContext.PushProperty("CorrelationId", correlationId))
        {
            var logger = Log.ForContext("Source", "Frontend");
            if (isError)
                logger.Error("[{Username}@{Ip}] {Message} | {Url}", username, ip, msg, url);
            else if (isWarn)
                logger.Warning("[{Username}@{Ip}] {Message} | {Url}", username, ip, msg, url);
            else
                logger.Information("[{Username}@{Ip}] {Message} | {Url}", username, ip, msg, url);
        }

        // Only append authenticated client errors to the tamper-evident AuditLogs chain so
        // unauthenticated callers cannot flood or poison the admin security audit log.
        if (isAuthenticated && (isError || isWarn))
        {
            await auditChain.AppendAsync(
                level,
                "Frontend",
                isError ? "ClientError" : "ClientLog",
                username,
                ip,
                "UI",
                url,
                isError ? 500 : 200,
                correlationId,
                msg);
        }

        return Ok();
    }
}
