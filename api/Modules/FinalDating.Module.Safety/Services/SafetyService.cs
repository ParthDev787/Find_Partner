using FinalDating.Core.ApiClient;
using FinalDating.Core.Auth;
using FinalDating.Core.DTOs;
using FinalDating.Data;
using FinalDating.Data.Entities;
using FinalDating.Shared.Services;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;

namespace FinalDating.Module.Safety.Services;

public sealed class SafetyService(
    FinalDatingDbContext db,
    ITokenStore tokenStore,
    IConfiguration config) : FeatureServiceBase(tokenStore, config)
{
    public async Task<ApiResult<IReadOnlyList<ReportableMemberDto>>> GetReportableMembersAsync()
    {
        var session = await GetSessionAsync();
        if (session is null) return NoSession<IReadOnlyList<ReportableMemberDto>>();

        var matchedIds = await db.Matches.AsNoTracking()
            .Where(m => m.UserAId == session.UserId || m.UserBId == session.UserId)
            .Select(m => m.UserAId == session.UserId ? m.UserBId : m.UserAId)
            .ToHashSetAsync();

        var profiles = await db.Profiles.Include(p => p.User).AsNoTracking()
            .Where(p => matchedIds.Contains(p.UserId))
            .OrderBy(p => p.User.FullName)
            .ToListAsync();

        return ApiResult<IReadOnlyList<ReportableMemberDto>>.Ok(profiles.Select(p =>
            new ReportableMemberDto(EncryptToken(p.User.PublicGuid), string.Empty, p.User.FullName, p.AvatarUrl)).ToList());
    }

    public async Task<ApiResult<SafetyReportDto>> SubmitReportAsync(CreateSafetyReportRequest request)
    {
        var session = await GetSessionAsync();
        if (session is null) return NoSession<SafetyReportDto>();

        if (!TryDecryptToken(request.ReportedUserToken, out var reportedGuid))
            return InvalidToken<SafetyReportDto>();

        var target = await db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.PublicGuid == reportedGuid);
        if (target is null || target.Id == session.UserId)
            return ApiResult<SafetyReportDto>.Fail("InvalidTarget", "Target member was not found.");

        var isMatched = await db.Matches.AnyAsync(m =>
            (m.UserAId == session.UserId && m.UserBId == target.Id) ||
            (m.UserBId == session.UserId && m.UserAId == target.Id));

        if (!isMatched)
            return Forbidden<SafetyReportDto>("Safety reports can only be filed against matched members.");

        if (string.IsNullOrWhiteSpace(request.Category) || string.IsNullOrWhiteSpace(request.Reason))
            return ApiResult<SafetyReportDto>.Fail("ValidationError", "Category and reason are required.");

        var report = new SafetyReport
        {
            ReporterUserId = session.UserId,
            ReportedUserId = target.Id,
            Category = request.Category.Trim(),
            Reason = request.Reason.Trim(),
            Details = request.Details?.Trim()
        };

        db.SafetyReports.Add(report);
        await db.SaveChangesAsync();

        return ApiResult<SafetyReportDto>.Ok(
            new SafetyReportDto(EncryptToken(report.PublicGuid), session.Username, target.UserName ?? string.Empty,
                target.FullName, report.Category, report.Reason, report.Details, report.Status, report.ModeratorNotes, report.CreatedAtUtc),
            "Safety report submitted for review.");
    }

    public async Task<ApiResult<IReadOnlyList<SafetyReportDto>>> GetMyReportsAsync()
    {
        var session = await GetSessionAsync();
        if (session is null) return NoSession<IReadOnlyList<SafetyReportDto>>();

        var reports = await db.SafetyReports.AsNoTracking()
            .Where(r => r.ReporterUserId == session.UserId)
            .OrderByDescending(r => r.CreatedAtUtc)
            .ToListAsync();

        return ApiResult<IReadOnlyList<SafetyReportDto>>.Ok(await MapReportsAsync(reports));
    }

    public async Task<ApiResult<IReadOnlyList<SafetyReportDto>>> GetAdminQueueAsync()
    {
        var session = await GetSessionAsync();
        if (session is null) return NoSession<IReadOnlyList<SafetyReportDto>>();

        var reports = await db.SafetyReports.AsNoTracking()
            .OrderBy(r => r.Status == "Pending" ? 0 : 1)
            .ThenByDescending(r => r.CreatedAtUtc)
            .ToListAsync();

        return ApiResult<IReadOnlyList<SafetyReportDto>>.Ok(await MapReportsAsync(reports));
    }

    public async Task<ApiResult<SafetyReportDto>> ResolveReportAsync(string reportToken, ResolveSafetyReportRequest request)
    {
        var session = await GetSessionAsync();
        if (session is null) return NoSession<SafetyReportDto>();

        if (!TryDecryptToken(reportToken, out var guid))
            return InvalidToken<SafetyReportDto>();

        var report = await db.SafetyReports.FirstOrDefaultAsync(r => r.PublicGuid == guid);
        if (report is null)
            return ApiResult<SafetyReportDto>.Fail("ReportNotFound", "Report not found.");

        var rawStatus = string.IsNullOrWhiteSpace(request.Status) ? "Resolved" : request.Status.Trim();
        var allowedStatus = rawStatus.ToLowerInvariant() switch
        {
            "pending" => "Pending",
            "resolved" => "Resolved",
            "dismissed" => "Dismissed",
            _ => string.Empty
        };
        if (string.IsNullOrEmpty(allowedStatus))
            return ApiResult<SafetyReportDto>.Fail("InvalidStatus", "Report status must be Pending, Resolved, or Dismissed.");

        report.Status = allowedStatus;
        report.ModeratorNotes = request.ModeratorNotes?.Trim();
        await db.SaveChangesAsync();

        var mapped = await MapReportsAsync([report]);
        return ApiResult<SafetyReportDto>.Ok(mapped[0], $"Report marked {report.Status}.");
    }

    public async Task<ApiResult<BlockedUserDto>> BlockUserAsync(BlockUserRequest request)
    {
        var session = await GetSessionAsync();
        if (session is null) return NoSession<BlockedUserDto>();

        if (!TryDecryptToken(request.TargetUserToken, out var targetGuid))
            return InvalidToken<BlockedUserDto>();

        var target = await db.Profiles.Include(p => p.User).AsNoTracking()
            .FirstOrDefaultAsync(p => p.User.PublicGuid == targetGuid);

        if (target is null || target.UserId == session.UserId)
            return ApiResult<BlockedUserDto>.Fail("InvalidTarget", "User not found.");

        var block = await db.Blocks.FirstOrDefaultAsync(b => b.BlockerUserId == session.UserId && b.BlockedUserId == target.UserId);
        if (block is null)
        {
            block = new UserBlock
            {
                BlockerUserId = session.UserId,
                BlockedUserId = target.UserId,
                Reason = request.Reason?.Trim()
            };
            db.Blocks.Add(block);
            await db.SaveChangesAsync();
        }

        return ApiResult<BlockedUserDto>.Ok(
            new BlockedUserDto(EncryptToken(target.User.PublicGuid), string.Empty, target.User.FullName, target.AvatarUrl, block.CreatedAtUtc),
            $"{target.User.FullName} has been blocked.");
    }

    public async Task<ApiResult<bool>> UnblockUserAsync(string targetUserToken)
    {
        var session = await GetSessionAsync();
        if (session is null) return NoSession<bool>();

        if (!TryDecryptToken(targetUserToken, out var guid))
            return InvalidToken<bool>();

        var targetId = await db.Users.AsNoTracking().Where(u => u.PublicGuid == guid).Select(u => u.Id).FirstOrDefaultAsync();
        if (targetId == 0) return ApiResult<bool>.Fail("InvalidTarget", "User not found.");

        await db.Blocks.Where(b => b.BlockerUserId == session.UserId && b.BlockedUserId == targetId).ExecuteDeleteAsync();
        return ApiResult<bool>.Ok(true, "User unblocked.");
    }

    public async Task<ApiResult<IReadOnlyList<BlockedUserDto>>> GetBlockedUsersAsync()
    {
        var session = await GetSessionAsync();
        if (session is null) return NoSession<IReadOnlyList<BlockedUserDto>>();

        var blocks = await db.Blocks.AsNoTracking()
            .Where(b => b.BlockerUserId == session.UserId)
            .OrderByDescending(b => b.CreatedAtUtc)
            .ToListAsync();

        var ids = blocks.Select(b => b.BlockedUserId).ToList();
        var profiles = await db.Profiles.Include(p => p.User).AsNoTracking()
            .Where(p => ids.Contains(p.UserId))
            .ToDictionaryAsync(p => p.UserId);

        var dtos = blocks.Where(b => profiles.ContainsKey(b.BlockedUserId))
            .Select(b =>
            {
                var p = profiles[b.BlockedUserId];
                return new BlockedUserDto(EncryptToken(p.User.PublicGuid), string.Empty, p.User.FullName, p.AvatarUrl, b.CreatedAtUtc);
            }).ToList();

        return ApiResult<IReadOnlyList<BlockedUserDto>>.Ok(dtos);
    }

    private async Task<IReadOnlyList<SafetyReportDto>> MapReportsAsync(IReadOnlyList<SafetyReport> reports)
    {
        var userIds = reports.SelectMany(r => new[] { r.ReporterUserId, r.ReportedUserId }).Distinct().ToList();
        var users = await db.Users.AsNoTracking().Where(u => userIds.Contains(u.Id)).ToDictionaryAsync(u => u.Id);

        return reports.Select(r =>
        {
            users.TryGetValue(r.ReporterUserId, out var reporter);
            users.TryGetValue(r.ReportedUserId, out var reported);
            return new SafetyReportDto(
                EncryptToken(r.PublicGuid),
                reporter?.UserName ?? "unknown",
                reported?.UserName ?? "unknown",
                reported?.FullName ?? "Unknown Member",
                r.Category,
                r.Reason,
                r.Details,
                r.Status,
                r.ModeratorNotes,
                r.CreatedAtUtc);
        }).ToList();
    }
}
