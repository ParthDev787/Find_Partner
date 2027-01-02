using FinalDating.Core.Common;
using FluentAssertions;
using Xunit;

namespace FinalDating.Core.Tests;

public sealed class CoreHelpersTests
{
    private const string TestSecret = "UnitTest_Only_Ephemeral_UrlToken_Secret_Value_123456!";

    [Fact]
    public void UrlTokenProtector_RoundTrip_ShouldRestoreOriginalGuid()
    {
        var original = Guid.NewGuid();
        var token = UrlTokenProtector.EncryptGuid(original, TestSecret);

        token.Should().NotBeNullOrWhiteSpace();
        token.Should().NotContain(original.ToString());

        var ok = UrlTokenProtector.TryDecryptGuid(token, out var decoded, TestSecret);
        ok.Should().BeTrue();
        decoded.Should().Be(original);
    }

    [Fact]
    public void UrlTokenProtector_TamperedToken_ShouldFail()
    {
        var token = UrlTokenProtector.EncryptGuid(Guid.NewGuid(), TestSecret);
        var tampered = token[..^2] + "AA";

        UrlTokenProtector.TryDecryptGuid(tampered, out _, TestSecret).Should().BeFalse();
    }

    [Fact]
    public void UrlTokenProtector_MissingSecret_ShouldThrow()
    {
        var act = () => UrlTokenProtector.EncryptGuid(Guid.NewGuid(), "");
        act.Should().Throw<InvalidOperationException>();
    }

    [Fact]
    public void FileSignatureValidator_ShouldRejectSpoofedSvgOrHtml()
    {
        var svgBytes = System.Text.Encoding.UTF8.GetBytes("<svg xmlns='http://www.w3.org/2000/svg'></svg>");
        FileSignatureValidator.ValidateImage("avatar.svg", "image/svg+xml", svgBytes).IsValid.Should().BeFalse();
        FileSignatureValidator.ValidateImage("avatar.png", "image/png", svgBytes).IsValid.Should().BeFalse();

        var pngBytes = new byte[] { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D };
        FileSignatureValidator.ValidateImage("avatar.png", "image/png", pngBytes).IsValid.Should().BeTrue();
    }

    [Fact]
    public void LogSanitizer_ShouldRedactAccessTokenAndControlChars()
    {
        var redacted = LogSanitizer.RedactQueryString("?access_token=secret.jwt.here&page=2");
        redacted.Should().Contain("[REDACTED]");
        redacted.Should().NotContain("secret.jwt.here");
        redacted.Should().Contain("page=2");

        LogSanitizer.CleanText("hello\r\nforged").Should().Be("hello  forged");
    }

    [Theory]
    [InlineData("alex_01", true)]
    [InlineData("ab", false)]
    [InlineData("bad name!", false)]
    public void ValidationHelper_Username_ShouldEnforceFormat(string input, bool expected) =>
        ValidationHelper.IsValidUsername(input).Should().Be(expected);

    [Theory]
    [InlineData(18, true)]
    [InlineData(17, false)]
    [InlineData(99, true)]
    [InlineData(100, false)]
    public void ValidationHelper_Age_ShouldEnforceAdultRange(int age, bool expected) =>
        ValidationHelper.IsValidAge(age).Should().Be(expected);

    [Fact]
    public void GeoDistanceHelper_SamePoint_ShouldBeZero() =>
        GeoDistanceHelper.CalculateKm(19.0760, 72.8777, 19.0760, 72.8777).Should().Be(0);
}
