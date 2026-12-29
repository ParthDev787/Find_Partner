using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using FinalDating.Core.DTOs;
using FinalDating.Data;
using FinalDating.Data.Entities;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace FinalDating.Shared.Services;

/// <summary>
/// Append-only, SHA-256 hash-chained (blockchain-style) audit and error logger.
/// Every entry links cryptographically to the previous entry's hash so tampering is immediately detectable.
/// </summary>
public sealed class AuditChainService(IServiceScopeFactory scopeFactory)
{
    public const string GenesisHash = "GENESIS";
    private readonly SemaphoreSlim _appendLock = new(1, 1);

    public async Task AppendAsync(
        string level,
        string source,
        string category,
        string? username,
        string? ipAddress,
        string? method,
        string? path,
        int statusCode,
        string? correlationId,
        string message)
    {
        var safeMsg = (message ?? string.Empty).Trim();
        if (safeMsg.Length > 1000) safeMsg = safeMsg[..1000];
        var safePath = (path ?? string.Empty).Trim();
        if (safePath.Length > 400) safePath = safePath[..400];

        var entry = new AuditLog
        {
            TimestampUtc = DateTime.SpecifyKind(DateTime.UtcNow, DateTimeKind.Utc),
            Level = string.IsNullOrWhiteSpace(level) ? "Info" : level.Trim(),
            Source = string.IsNullOrWhiteSpace(source) ? "System" : source.Trim(),
            Category = string.IsNullOrWhiteSpace(category) ? "General" : category.Trim(),
            Username = string.IsNullOrWhiteSpace(username) ? "anonymous" : username.Trim(),
            IpAddress = string.IsNullOrWhiteSpace(ipAddress) ? "unknown" : ipAddress.Trim(),
            Method = (method ?? string.Empty).Trim(),
            Path = safePath,
            StatusCode = statusCode,
            CorrelationId = (correlationId ?? string.Empty).Trim(),
            Message = safeMsg
        };

        await _appendLock.WaitAsync();
        try
        {
            using var scope = scopeFactory.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<FinalDatingDbContext>();

            var previousHash = await db.AuditLogs.AsNoTracking()
                .OrderByDescending(x => x.Id)
                .Select(x => x.EntryHash)
                .FirstOrDefaultAsync() ?? GenesisHash;

            entry.PreviousHash = previousHash;
            entry.EntryHash = ComputeHash(entry);

            db.AuditLogs.Add(entry);
            await db.SaveChangesAsync();
        }
        catch
        {
            // Never let audit logging break request handling.
        }
        finally
        {
            _appendLock.Release();
        }
    }

    public async Task<AuditChainVerificationDto> VerifyChainAsync()
    {
        using var scope = scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<FinalDatingDbContext>();

        var rows = await db.AuditLogs.AsNoTracking()
            .OrderBy(x => x.Id)
            .ToListAsync();

        var expectedPrev = GenesisHash;
        foreach (var row in rows)
        {
            if (!string.Equals(row.PreviousHash, expectedPrev, StringComparison.Ordinal))
            {
                return new AuditChainVerificationDto(
                    false,
                    rows.Count,
                    row.Id,
                    $"Block #{row.Id} previousHash mismatch (expected {Truncate(expectedPrev)}, found {Truncate(row.PreviousHash)}).",
                    rows.LastOrDefault()?.EntryHash ?? GenesisHash,
                    DateTime.UtcNow);
            }

            var recomputed = ComputeHash(row);
            if (!string.Equals(row.EntryHash, recomputed, StringComparison.Ordinal))
            {
                return new AuditChainVerificationDto(
                    false,
                    rows.Count,
                    row.Id,
                    $"Block #{row.Id} content hash mismatch — record was modified after creation.",
                    rows.LastOrDefault()?.EntryHash ?? GenesisHash,
                    DateTime.UtcNow);
            }

            expectedPrev = row.EntryHash;
        }

        return new AuditChainVerificationDto(
            true,
            rows.Count,
            null,
            null,
            rows.LastOrDefault()?.EntryHash ?? GenesisHash,
            DateTime.UtcNow);
    }

    public static string ComputeHash(AuditLog e)
    {
        var ts = e.TimestampUtc.ToUniversalTime().ToString("O", CultureInfo.InvariantCulture);
        var payload = string.Join('|',
            e.PreviousHash,
            ts,
            e.Level,
            e.Source,
            e.Category,
            e.Username,
            e.IpAddress,
            e.Method,
            e.Path,
            e.StatusCode.ToString(CultureInfo.InvariantCulture),
            e.CorrelationId,
            e.Message);

        return Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(payload))).ToLowerInvariant();
    }

    public static string GetClientIp(HttpContext? ctx)
    {
        if (ctx is null) return "unknown";
        var forwarded = ctx.Request.Headers["X-Forwarded-For"].FirstOrDefault();
        if (!string.IsNullOrWhiteSpace(forwarded))
            return forwarded.Split(',')[0].Trim();

        var ip = ctx.Connection.RemoteIpAddress;
        if (ip is null) return "unknown";
        if (ip.IsIPv4MappedToIPv6) return ip.MapToIPv4().ToString();
        return ip.ToString() == "::1" ? "127.0.0.1" : ip.ToString();
    }

    private static string Truncate(string s) => s.Length > 12 ? s[..12] + "…" : s;
}
