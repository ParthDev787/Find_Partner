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
    private const string DefaultSecret = "FinalDating_UrlToken_AES256_Secret_Key_2026!";

    public static string EncryptGuid(Guid guid, string? secret = null)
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

    public static bool TryDecryptGuid(string? token, out Guid guid, string? secret = null)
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

    private static byte[] DeriveKey(string? secret)
    {
        var raw = string.IsNullOrWhiteSpace(secret) ? DefaultSecret : secret;
        return SHA256.HashData(Encoding.UTF8.GetBytes(raw));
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
