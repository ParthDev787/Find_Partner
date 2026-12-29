using FinalDating.Core.ApiClient;
using FinalDating.Core.DTOs;
using FinalDating.Shared.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Serilog;
using Serilog.Context;

namespace FinalDating.Shared.Controllers;

[AllowAnonymous]
[EnableRateLimiting("AuthLimiter")]
[ApiController]
[Route(ApiEndpoints.Logs.Base)]
public sealed class LogsController(AuditChainService auditChain) : ControllerBase
{
    [HttpPost]
    public async Task<IActionResult> LogFrontendEvent([FromBody] FrontendLogRequest log)
    {
        var msg = (log.Message ?? string.Empty);
        if (msg.Length > 1000) msg = msg[..1000];
        var url = log.Url?.Length > 500 ? log.Url[..500] : log.Url;
        var correlationId = log.CorrelationId ?? Request.Headers["X-Correlation-Id"].FirstOrDefault() ?? "none";
        var username = User.Identity?.IsAuthenticated == true ? (User.Identity.Name ?? "unknown") : "anonymous";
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

        return Ok();
    }
}
