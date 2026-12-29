using FinalDating.Core.Common;
using FluentAssertions;
using Xunit;

namespace FinalDating.Core.Tests;

public sealed class CoreHelpersTests
{
    [Fact]
    public void UrlTokenProtector_RoundTrip_ShouldRestoreOriginalGuid()
    {
        var original = Guid.NewGuid();
        var token = UrlTokenProtector.EncryptGuid(original);

        token.Should().NotBeNullOrWhiteSpace();
        token.Should().NotContain(original.ToString());

        var ok = UrlTokenProtector.TryDecryptGuid(token, out var decoded);
        ok.Should().BeTrue();
        decoded.Should().Be(original);
    }

    [Fact]
    public void UrlTokenProtector_TamperedToken_ShouldFail()
    {
        var token = UrlTokenProtector.EncryptGuid(Guid.NewGuid());
        var tampered = token[..^2] + "AA";

        UrlTokenProtector.TryDecryptGuid(tampered, out _).Should().BeFalse();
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
