using FinalDating.Core.ApiClient;
using FinalDating.Core.DTOs;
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
public sealed class LogsController : ControllerBase
{
    [HttpPost]
    public IActionResult LogFrontendEvent([FromBody] FrontendLogRequest log)
    {
        var msg = log.Message.Length > 1000 ? log.Message[..1000] : log.Message;
        var url = log.Url?.Length > 500 ? log.Url[..500] : log.Url;

        using (LogContext.PushProperty("CorrelationId", log.CorrelationId ?? "none"))
        {
            var logger = Log.ForContext("Source", "Frontend");
            if (string.Equals(log.Level, "error", StringComparison.OrdinalIgnoreCase))
                logger.Error("{Message} | {Url}", msg, url);
            else
                logger.Information("{Message} | {Url}", msg, url);
        }

        return Ok();
    }
}
