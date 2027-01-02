using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.WebUtilities;

namespace FinalDating.Core.Common;

public static class ParameterPolicies
{
    public const int MinAllowedAge = 18;
    public const int MaxAllowedAge = 99;
    public const int MaxPhotosPerProfile = 5;
    public const int MaxPhotosFree = 1;
    public const int MaxPhotosPlus = 3;
    public const int MaxPhotosGold = 5;

    public static int GetMaxPhotosForPlan(string? planCode) =>
        (planCode ?? "FREE").Trim().ToUpperInvariant() switch
        {
            "GOLD" => MaxPhotosGold,
            "PLUS" => MaxPhotosPlus,
            _ => MaxPhotosFree
        };
    public const int MaxFeedbackImages = 3;
    public const int MaxFeedbackImageBytes = 200 * 1024; // 200 KB
    public const long MaxFeedbackVideoBytes = 25 * 1024 * 1024; // 25 MB
    public const long MaxProfilePhotoBytes = 5 * 1024 * 1024; // 5 MB
    public const int RefreshTokenDays = 7;
}

/// <summary>Encrypts and authenticates record GUIDs into opaque URL-safe tokens using AES-256-GCM.</summary>
public static class UrlTokenProtector
{
    private const int NonceSize = 12;
    private const int TagSize = 16;

    public static string EncryptGuid(Guid guid, string? secret)
    {
        var key = DeriveKey(secret);
        var plainBytes = guid.ToByteArray();
        var nonce = RandomNumberGenerator.GetBytes(NonceSize);
        var cipherBytes = new byte[plainBytes.Length];
        var tag = new byte[TagSize];

        using var aes = new AesGcm(key, TagSize);
        aes.Encrypt(nonce, plainBytes, cipherBytes, tag);

        var combined = new byte[NonceSize + TagSize + cipherBytes.Length];
        Buffer.BlockCopy(nonce, 0, combined, 0, NonceSize);
        Buffer.BlockCopy(tag, 0, combined, NonceSize, TagSize);
        Buffer.BlockCopy(cipherBytes, 0, combined, NonceSize + TagSize, cipherBytes.Length);

        return WebEncoders.Base64UrlEncode(combined);
    }

    public static bool TryDecryptGuid(string? token, out Guid guid, string? secret)
    {
        guid = Guid.Empty;
        if (string.IsNullOrWhiteSpace(token)) return false;

        try
        {
            var combined = WebEncoders.Base64UrlDecode(token.Trim());
            if (combined.Length != NonceSize + TagSize + 16) return false;

            var nonce = combined.AsSpan(0, NonceSize);
            var tag = combined.AsSpan(NonceSize, TagSize);
            var cipherBytes = combined.AsSpan(NonceSize + TagSize, 16);
            Span<byte> plainBytes = stackalloc byte[16];

            using var aes = new AesGcm(DeriveKey(secret), TagSize);
            aes.Decrypt(nonce, cipherBytes, tag, plainBytes);

            guid = new Guid(plainBytes);
            return guid != Guid.Empty;
        }
        catch
        {
            return false;
        }
    }

    /// <summary>Derives a deterministic opaque non-login public handle for chat/presence without exposing login username or GUID.</summary>
    public static string DerivePublicHandle(Guid guid, string? secret)
    {
        var key = DeriveKey(secret);
        var input = Encoding.UTF8.GetBytes($"handle:{guid:N}");
        var mac = HMACSHA256.HashData(key, input);
        return "m_" + WebEncoders.Base64UrlEncode(mac.AsSpan(0, 12));
    }

    private static byte[] DeriveKey(string? secret)
    {
        if (string.IsNullOrWhiteSpace(secret) || secret.Trim().Length < 32)
            throw new InvalidOperationException("UrlToken:Secret must be configured with at least 32 characters.");

        return SHA256.HashData(Encoding.UTF8.GetBytes(secret));
    }
}

public static class TokenHashHelper
{
    public static string ComputeSha256(string rawToken) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(rawToken))).ToLowerInvariant();
}

public static class LogSanitizer
{
    private static readonly string[] SensitiveQueryKeys = ["access_token", "token", "refreshtoken", "password", "secret", "key", "apikey"];

    public static string CleanText(string? input, int maxLength = 500)
    {
        if (string.IsNullOrEmpty(input)) return string.Empty;
        var sb = new StringBuilder(Math.Min(input.Length, maxLength));
        foreach (var ch in input)
        {
            if (sb.Length >= maxLength) break;
            sb.Append(char.IsControl(ch) ? ' ' : ch);
        }
        return sb.ToString().Trim();
    }

    public static string RedactQueryString(string? queryString)
    {
        if (string.IsNullOrEmpty(queryString)) return string.Empty;
        var parsed = QueryHelpers.ParseQuery(queryString);
        var parts = new List<string>(parsed.Count);
        foreach (var kv in parsed)
        {
            var isSensitive = SensitiveQueryKeys.Any(k => k.Equals(kv.Key, StringComparison.OrdinalIgnoreCase));
            var safeKey = CleanText(kv.Key, 64);
            var safeVal = isSensitive ? "[REDACTED]" : CleanText(kv.Value.ToString(), 120);
            parts.Add($"{safeKey}={safeVal}");
        }
        return parts.Count == 0 ? string.Empty : "?" + string.Join("&", parts);
    }
}

public static class FileSignatureValidator
{
    private static readonly HashSet<string> AllowedImageExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        ".jpg", ".jpeg", ".png", ".webp", ".gif"
    };

    private static readonly HashSet<string> AllowedImageContentTypes = new(StringComparer.OrdinalIgnoreCase)
    {
        "image/jpeg", "image/jpg", "image/png", "image/webp", "image/gif"
    };

    private static readonly HashSet<string> AllowedVideoExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        ".mp4", ".webm", ".mov"
    };

    private static readonly HashSet<string> AllowedVideoContentTypes = new(StringComparer.OrdinalIgnoreCase)
    {
        "video/mp4", "video/webm", "video/quicktime"
    };

    public static (bool IsValid, string SafeExtension, string SafeContentType, string? Error) ValidateImage(
        string fileName,
        string? contentType,
        ReadOnlySpan<byte> headerBytes)
    {
        var ext = Path.GetExtension(fileName ?? string.Empty).ToLowerInvariant();
        if (string.IsNullOrWhiteSpace(ext) || !AllowedImageExtensions.Contains(ext))
            return (false, string.Empty, string.Empty, "Only JPG, PNG, WebP, and GIF images are allowed.");

        if (!string.IsNullOrWhiteSpace(contentType) && !AllowedImageContentTypes.Contains(contentType))
            return (false, string.Empty, string.Empty, "Unsupported image content type.");

        if (headerBytes.Length < 8)
            return (false, string.Empty, string.Empty, "Image file is invalid or too small.");

        var isJpeg = headerBytes.Length >= 3 && headerBytes[0] == 0xFF && headerBytes[1] == 0xD8 && headerBytes[2] == 0xFF;
        var isPng = headerBytes.Length >= 8 && headerBytes[0] == 0x89 && headerBytes[1] == 0x50 &&
                    headerBytes[2] == 0x4E && headerBytes[3] == 0x47 && headerBytes[4] == 0x0D &&
                    headerBytes[5] == 0x0A && headerBytes[6] == 0x1A && headerBytes[7] == 0x0A;
        var isGif = headerBytes.Length >= 6 && headerBytes[0] == 'G' && headerBytes[1] == 'I' &&
                    headerBytes[2] == 'F' && headerBytes[3] == '8' &&
                    (headerBytes[4] == '7' || headerBytes[4] == '9') && headerBytes[5] == 'a';
        var isWebp = headerBytes.Length >= 12 && headerBytes[0] == 'R' && headerBytes[1] == 'I' &&
                     headerBytes[2] == 'F' && headerBytes[3] == 'F' &&
                     headerBytes[8] == 'W' && headerBytes[9] == 'E' &&
                     headerBytes[10] == 'B' && headerBytes[11] == 'P';

        if (ext is ".jpg" or ".jpeg" && isJpeg) return (true, ".jpg", "image/jpeg", null);
        if (ext == ".png" && isPng) return (true, ".png", "image/png", null);
        if (ext == ".gif" && isGif) return (true, ".gif", "image/gif", null);
        if (ext == ".webp" && isWebp) return (true, ".webp", "image/webp", null);

        return (false, string.Empty, string.Empty, "Uploaded file content does not match a valid image signature.");
    }

    public static (bool IsValid, string SafeExtension, string SafeContentType, string? Error) ValidateVideo(
        string fileName,
        string? contentType,
        ReadOnlySpan<byte> headerBytes)
    {
        var ext = Path.GetExtension(fileName ?? string.Empty).ToLowerInvariant();
        if (string.IsNullOrWhiteSpace(ext) || !AllowedVideoExtensions.Contains(ext))
            return (false, string.Empty, string.Empty, "Only MP4, WebM, and MOV videos are allowed.");

        if (!string.IsNullOrWhiteSpace(contentType) && !AllowedVideoContentTypes.Contains(contentType))
            return (false, string.Empty, string.Empty, "Unsupported video content type.");

        if (headerBytes.Length < 12)
            return (false, string.Empty, string.Empty, "Video file is invalid or too small.");

        var isIsoMp4 = headerBytes[4] == 'f' && headerBytes[5] == 't' && headerBytes[6] == 'y' && headerBytes[7] == 'p';
        var isWebm = headerBytes[0] == 0x1A && headerBytes[1] == 0x45 && headerBytes[2] == 0xDF && headerBytes[3] == 0xA3;

        if (ext == ".mp4" && isIsoMp4) return (true, ".mp4", "video/mp4", null);
        if (ext == ".mov" && isIsoMp4) return (true, ".mov", "video/quicktime", null);
        if (ext == ".webm" && isWebm) return (true, ".webm", "video/webm", null);

        return (false, string.Empty, string.Empty, "Uploaded file content does not match a valid video signature.");
    }
}

public static class GeoDistanceHelper
{
    private const double EarthRadiusKm = 6371.0;

    public static double CalculateKm(double lat1, double lon1, double lat2, double lon2)
    {
        static double ToRad(double deg) => deg * (Math.PI / 180.0);
        var dLat = ToRad(lat2 - lat1);
        var dLon = ToRad(lon2 - lon1);
        var a = Math.Sin(dLat / 2) * Math.Sin(dLat / 2) +
                Math.Cos(ToRad(lat1)) * Math.Cos(ToRad(lat2)) *
                Math.Sin(dLon / 2) * Math.Sin(dLon / 2);
        var c = 2 * Math.Atan2(Math.Sqrt(a), Math.Sqrt(1 - a));
        return Math.Round(EarthRadiusKm * c, 1);
    }
}

public static partial class ValidationHelper
{
    [GeneratedRegex("^[a-zA-Z0-9_.]{3,30}$")]
    private static partial Regex UsernameRegex();

    [GeneratedRegex("^(?=.*[a-z])(?=.*[A-Z])(?=.*\\d)(?=.*[^a-zA-Z0-9]).{8,}$")]
    private static partial Regex StrongPasswordRegex();

    public static string NormalizeUsername(string? username) =>
        (username ?? string.Empty).Trim().ToLowerInvariant();

    public static bool IsValidUsername(string? username) =>
        !string.IsNullOrWhiteSpace(username) && UsernameRegex().IsMatch(username);

    public static bool IsStrongPassword(string? password) =>
        !string.IsNullOrWhiteSpace(password) && StrongPasswordRegex().IsMatch(password);

    public static bool IsValidAge(int age) =>
        age is >= ParameterPolicies.MinAllowedAge and <= ParameterPolicies.MaxAllowedAge;
}
