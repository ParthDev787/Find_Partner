using System.Net;
using System.Text;
using System.Text.Json;
using FinalDating.Core.ApiClient;
using FinalDating.Core.Auth;
using FinalDating.Core.Common;
using FinalDating.Core.DTOs;
using FinalDating.Data;
using FinalDating.Data.Entities;
using FinalDating.Shared.Services;
using MailKit.Net.Smtp;
using MailKit.Security;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using MimeKit;

namespace FinalDating.Module.Feedback.Services;

public sealed class SubmitFeedbackForm
{
    public string? Username { get; set; }
    public string Category { get; set; } = "Bug";
    public string Description { get; set; } = string.Empty;
    public List<IFormFile>? Images { get; set; }
    public IFormFile? Video { get; set; }
}

public sealed class FeedbackService(
    FinalDatingDbContext db,
    ITokenStore tokenStore,
    IConfiguration config,
    IHostEnvironment env,
    ILogger<FeedbackService> logger) : FeatureServiceBase(tokenStore, config)
{
    public async Task<ApiResult<FeedbackSubmissionDto>> SubmitAsync(SubmitFeedbackForm form, string? clientIp)
    {
        var session = await GetSessionAsync();
        var username = session?.Username ?? (string.IsNullOrWhiteSpace(form.Username) ? "Anonymous" : form.Username.Trim());

        if (string.IsNullOrWhiteSpace(form.Description))
            return ApiResult<FeedbackSubmissionDto>.Fail("ValidationError", "Description is required.");

        var validationErr = ValidateAttachments(form.Images, form.Video);
        if (validationErr is not null)
            return ApiResult<FeedbackSubmissionDto>.Fail("InvalidAttachment", validationErr);

        var reportCode = $"REP-{DateTime.UtcNow:yyyyMMddHHmmss}-{Guid.NewGuid().ToString("N")[..6]}";
        var reportDir = Path.Combine(env.ContentRootPath, "Reports", reportCode);
        Directory.CreateDirectory(reportDir);

        var attachments = await SaveAttachmentsLocallyAsync(reportDir, reportCode, username, form, clientIp);

        var entity = new IssueReport
        {
            ReportCode = reportCode,
            UserId = session?.UserId,
            Username = username,
            Category = string.IsNullOrWhiteSpace(form.Category) ? "Bug" : form.Category.Trim(),
            Description = form.Description.Trim(),
            ClientIp = clientIp,
            ImageCount = form.Images?.Count ?? 0,
            HasVideo = form.Video is not null,
            AttachmentNames = string.Join("; ", attachments.Select(a => a.Name)),
            Status = "SavedLocally"
        };

        db.IssueReports.Add(entity);
        await db.SaveChangesAsync();

        var emailStatus = await TrySendEmailAsync(entity, attachments);
        if (emailStatus != entity.Status)
        {
            entity.Status = emailStatus;
            await db.SaveChangesAsync();
        }

        return ApiResult<FeedbackSubmissionDto>.Ok(
            ToDto(entity),
            "Feedback submitted successfully!");
    }

    public async Task<ApiResult<IReadOnlyList<FeedbackSubmissionDto>>> GetMyFeedbackAsync()
    {
        var session = await GetSessionAsync();
        if (session is null) return NoSession<IReadOnlyList<FeedbackSubmissionDto>>();

        var rows = await db.IssueReports.AsNoTracking()
            .Where(r => r.UserId == session.UserId)
            .OrderByDescending(r => r.CreatedAtUtc)
            .ToListAsync();

        return ApiResult<IReadOnlyList<FeedbackSubmissionDto>>.Ok(rows.Select(ToDto).ToList());
    }

    public async Task<ApiResult<IReadOnlyList<FeedbackSubmissionDto>>> GetAllForAdminAsync()
    {
        var session = await GetSessionAsync();
        if (session is null) return NoSession<IReadOnlyList<FeedbackSubmissionDto>>();

        var rows = await db.IssueReports.AsNoTracking()
            .OrderByDescending(r => r.CreatedAtUtc)
            .Take(100)
            .ToListAsync();

        return ApiResult<IReadOnlyList<FeedbackSubmissionDto>>.Ok(rows.Select(ToDto).ToList());
    }

    private static string? ValidateAttachments(List<IFormFile>? images, IFormFile? video)
    {
        if (images is { Count: > 0 })
        {
            if (images.Count > ParameterPolicies.MaxFeedbackImages)
                return $"Maximum of {ParameterPolicies.MaxFeedbackImages} images allowed.";

            foreach (var img in images)
            {
                if (img.Length > ParameterPolicies.MaxFeedbackImageBytes)
                    return $"Image '{img.FileName}' exceeds 200 KB.";
                if (!img.ContentType.StartsWith("image/", StringComparison.OrdinalIgnoreCase))
                    return $"File '{img.FileName}' is not a valid image.";
            }
        }

        if (video is not null)
        {
            if (video.Length > ParameterPolicies.MaxFeedbackVideoBytes)
                return $"Video '{video.FileName}' exceeds 25 MB.";
            if (!video.ContentType.StartsWith("video/", StringComparison.OrdinalIgnoreCase))
                return $"File '{video.FileName}' is not a valid video.";
        }

        return null;
    }

    private static async Task<List<(string Name, byte[] Data, string ContentType)>> SaveAttachmentsLocallyAsync(
        string reportDir,
        string reportCode,
        string username,
        SubmitFeedbackForm form,
        string? clientIp)
    {
        var meta = JsonSerializer.Serialize(new
        {
            reportCode,
            username,
            form.Category,
            form.Description,
            clientIp,
            timestampUtc = DateTime.UtcNow
        }, new JsonSerializerOptions { WriteIndented = true });
        await File.WriteAllTextAsync(Path.Combine(reportDir, "report.json"), meta, Encoding.UTF8);

        var result = new List<(string Name, byte[] Data, string ContentType)>();
        if (form.Images is not null)
        {
            for (var i = 0; i < form.Images.Count; i++)
            {
                var img = form.Images[i];
                using var ms = new MemoryStream();
                await img.CopyToAsync(ms);
                var bytes = ms.ToArray();
                var safeName = $"img_{i + 1}_{Path.GetFileName(img.FileName)}";
                await File.WriteAllBytesAsync(Path.Combine(reportDir, safeName), bytes);
                result.Add((safeName, bytes, img.ContentType));
            }
        }

        if (form.Video is not null)
        {
            using var ms = new MemoryStream();
            await form.Video.CopyToAsync(ms);
            var bytes = ms.ToArray();
            var safeName = $"video_{Path.GetFileName(form.Video.FileName)}";
            await File.WriteAllBytesAsync(Path.Combine(reportDir, safeName), bytes);
            result.Add((safeName, bytes, form.Video.ContentType));
        }

        return result;
    }

    private async Task<string> TrySendEmailAsync(
        IssueReport entity,
        IReadOnlyList<(string Name, byte[] Data, string ContentType)> attachments)
    {
        var host = Config?["Smtp:Host"];
        var user = Config?["Smtp:Username"];
        var pass = Config?["Smtp:Password"];
        var to = Config?["Smtp:ToEmail"];

        if (string.IsNullOrWhiteSpace(host) || string.IsNullOrWhiteSpace(user) ||
            string.IsNullOrWhiteSpace(pass) || string.IsNullOrWhiteSpace(to))
        {
            logger.LogInformation("Feedback {ReportCode} saved locally (SMTP not configured).", entity.ReportCode);
            return "SavedLocally";
        }

        try
        {
            var port = int.TryParse(Config?["Smtp:Port"], out var p) && p > 0 ? p : 587;
            var msg = new MimeMessage();
            msg.From.Add(new MailboxAddress(Config?["Smtp:FromName"] ?? "FinalDating Reports", user));
            msg.To.Add(MailboxAddress.Parse(to));
            msg.Subject = $"[{entity.Category}] Feedback from {entity.Username} ({entity.ReportCode})";

            var bodyBuilder = new BodyBuilder
            {
                HtmlBody = $"""
                    <h3>New Issue / Feedback Report ({WebUtility.HtmlEncode(entity.ReportCode)})</h3>
                    <p><b>User:</b> {WebUtility.HtmlEncode(entity.Username)} | <b>Category:</b> {WebUtility.HtmlEncode(entity.Category)}</p>
                    <p>{WebUtility.HtmlEncode(entity.Description)}</p>
                    """
            };

            foreach (var (name, data, ctype) in attachments)
                bodyBuilder.Attachments.Add(name, data, ContentType.Parse(ctype));

            msg.Body = bodyBuilder.ToMessageBody();

            using var smtp = new SmtpClient();
            var secure = port == 465 ? SecureSocketOptions.SslOnConnect : SecureSocketOptions.StartTlsWhenAvailable;
            await smtp.ConnectAsync(host, port, secure);
            await smtp.AuthenticateAsync(user, pass);
            await smtp.SendAsync(msg);
            await smtp.DisconnectAsync(true);
            return "Delivered";
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "SMTP delivery failed for {ReportCode}; local backup retained.", entity.ReportCode);
            return "EmailFailed";
        }
    }

    private FeedbackSubmissionDto ToDto(IssueReport r) => new(
        EncryptToken(r.PublicGuid),
        r.Username,
        r.Category,
        r.Description,
        r.ImageCount,
        r.HasVideo,
        r.Status,
        r.CreatedAtUtc);
}
