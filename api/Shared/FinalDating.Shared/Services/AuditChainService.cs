using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using FinalDating.Core.Common;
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
        var safeMsg = LogSanitizer.CleanText(message, 1000);
        var safePath = LogSanitizer.CleanText(path, 400);

        var entry = new AuditLog
        {
            TimestampUtc = DateTime.SpecifyKind(DateTime.UtcNow, DateTimeKind.Utc),
            Level = string.IsNullOrWhiteSpace(level) ? "Info" : LogSanitizer.CleanText(level, 32),
            Source = string.IsNullOrWhiteSpace(source) ? "System" : LogSanitizer.CleanText(source, 40),
            Category = string.IsNullOrWhiteSpace(category) ? "General" : LogSanitizer.CleanText(category, 60),
            Username = string.IsNullOrWhiteSpace(username) ? "anonymous" : LogSanitizer.CleanText(username, 80),
            IpAddress = string.IsNullOrWhiteSpace(ipAddress) ? "unknown" : LogSanitizer.CleanText(ipAddress, 64),
            Method = LogSanitizer.CleanText(method, 16),
            Path = safePath,
            StatusCode = statusCode,
            CorrelationId = LogSanitizer.CleanText(correlationId, 100),
            Message = safeMsg
        };

        await _appendLock.WaitAsync();
        try
        {
            using var scope = scopeFactory.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<FinalDatingDbContext>();

            // On SQLite, a Serializable/immediate transaction serializes writes across Website/Admin/App processes
            // sharing the same DB file so two portals never fork the audit hash chain.
            if (db.Database.IsSqlite())
            {
                await db.Database.OpenConnectionAsync();
                try
                {
                    await db.Database.ExecuteSqlRawAsync("BEGIN IMMEDIATE;");
                    var previousHash = await db.AuditLogs.AsNoTracking()
                        .OrderByDescending(x => x.Id)
                        .Select(x => x.EntryHash)
                        .FirstOrDefaultAsync() ?? GenesisHash;

                    entry.PreviousHash = previousHash;
                    entry.EntryHash = ComputeHash(entry);

                    db.AuditLogs.Add(entry);
                    await db.SaveChangesAsync();
                    await db.Database.ExecuteSqlRawAsync("COMMIT;");
                }
                catch
                {
                    try { await db.Database.ExecuteSqlRawAsync("ROLLBACK;"); } catch { }
                    throw;
                }
                finally
                {
                    await db.Database.CloseConnectionAsync();
                }
            }
            else
            {
                var previousHash = await db.AuditLogs.AsNoTracking()
                    .OrderByDescending(x => x.Id)
                    .Select(x => x.EntryHash)
                    .FirstOrDefaultAsync() ?? GenesisHash;

                entry.PreviousHash = previousHash;
                entry.EntryHash = ComputeHash(entry);

                db.AuditLogs.Add(entry);
                await db.SaveChangesAsync();
            }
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

        var expectedPrev = GenesisHash;
        var total = 0;

        await foreach (var row in db.AuditLogs.AsNoTracking().OrderBy(x => x.Id).AsAsyncEnumerable())
        {
            total++;
            if (!string.Equals(row.PreviousHash, expectedPrev, StringComparison.Ordinal))
            {
                return new AuditChainVerificationDto(
                    false,
                    total,
                    row.Id,
                    $"Block #{row.Id} previousHash mismatch (expected {Truncate(expectedPrev)}, found {Truncate(row.PreviousHash)}).",
                    expectedPrev,
                    DateTime.UtcNow);
            }

            var recomputed = ComputeHash(row);
            if (!string.Equals(row.EntryHash, recomputed, StringComparison.Ordinal))
            {
                return new AuditChainVerificationDto(
                    false,
                    total,
                    row.Id,
                    $"Block #{row.Id} content hash mismatch — record was modified after creation.",
                    row.EntryHash,
                    DateTime.UtcNow);
            }

            expectedPrev = row.EntryHash;
        }

        return new AuditChainVerificationDto(
            true,
            total,
            null,
            null,
            expectedPrev,
            DateTime.UtcNow);
    }

    public static string ComputeHash(AuditLog e)
    {
        var ts = e.TimestampUtc.ToUniversalTime().ToString("O", CultureInfo.InvariantCulture);
        // Canonical JSON array prevents delimiter ambiguity if fields contain '|' characters.
        var payload = JsonSerializer.Serialize(new[]
        {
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
            e.Message
        });

        return Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(payload))).ToLowerInvariant();
    }

    public static string GetClientIp(HttpContext? ctx)
    {
        // Do not blindly trust raw X-Forwarded-For headers; rely on RemoteIpAddress populated by
        // ASP.NET Core UseForwardedHeaders only when requests originate from configured trusted proxies.
        var ip = ctx?.Connection.RemoteIpAddress;
        if (ip is null) return "unknown";
        if (ip.IsIPv4MappedToIPv6) return ip.MapToIPv4().ToString();
        return ip.ToString() == "::1" ? "127.0.0.1" : ip.ToString();
    }

    private static string Truncate(string s) => s.Length > 12 ? s[..12] + "…" : s;
}
