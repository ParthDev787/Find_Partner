using FinalDating.Core.Auth;
using FinalDating.Core.Common;
using FinalDating.Core.DTOs;
using FinalDating.Core.Modules;
using FinalDating.Data;
using FinalDating.Data.Entities;
using FinalDating.Module.AccessControl;
using FinalDating.Module.AccessControl.Services;
using FinalDating.Module.Auth;
using FinalDating.Module.Auth.Services;
using FinalDating.Module.Chat;
using FinalDating.Module.Chat.Hubs;
using FinalDating.Module.Chat.Services;
using FinalDating.Module.Discovery;
using FinalDating.Module.Discovery.Services;
using FinalDating.Module.Feedback;
using FinalDating.Module.Feedback.Services;
using FinalDating.Module.Matches;
using FinalDating.Module.Matches.Services;
using FinalDating.Module.Profiles;
using FinalDating.Module.Profiles.Services;
using FinalDating.Module.Safety;
using FinalDating.Module.Safety.Services;
using FinalDating.Module.Subscriptions;
using FinalDating.Module.Subscriptions.Services;
using FinalDating.Shared.Services;
using FinalDating.Shared.SignalR;
using FluentAssertions;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using NSubstitute;
using Xunit;

namespace FinalDating.Modules.Tests;

internal sealed class TestTokenStore : ITokenStore
{
    public UserSession? Session { get; set; }
    public Task<UserSession?> GetUserSessionAsync() => Task.FromResult(Session);
}

internal sealed class TestFixture : IAsyncDisposable
{
    private readonly SqliteConnection _conn;
    public ServiceProvider Provider { get; }
    public FinalDatingDbContext Db { get; }
    public TestTokenStore TokenStore { get; } = new();

    public TestFixture()
    {
        _conn = new SqliteConnection("DataSource=:memory:");
        _conn.Open();

        var services = new ServiceCollection();
        var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["Jwt:SigningKey"] = JwtDefaults.DefaultSigningKey,
            ["Jwt:Issuer"] = JwtDefaults.DefaultIssuer,
            ["Jwt:Audience"] = JwtDefaults.DefaultAudience
        }).Build();

        services.AddSingleton<IConfiguration>(config);
        services.AddLogging();
        services.AddDbContext<FinalDatingDbContext>(o => o.UseSqlite(_conn));

        services.AddIdentityCore<AppUser>()
            .AddRoles<AppRole>()
            .AddEntityFrameworkStores<FinalDatingDbContext>();

        var registry = new ModuleRegistry();
        registry.Register(new AuthModule());
        registry.Register(new DiscoveryModule());
        registry.Register(new MatchesModule());
        registry.Register(new ChatModule());
        registry.Register(new SubscriptionsModule());
        registry.Register(new SafetyModule());
        registry.Register(new AccessControlModule());

        services.AddSingleton(registry);
        services.AddSingleton(new PortalContext(PortalType.Website));
        services.AddSingleton<PresenceTracker>();
        var env = Substitute.For<IHostEnvironment>();
        env.ContentRootPath.Returns(Path.Combine(Path.GetTempPath(), "FinalDatingTests", Guid.NewGuid().ToString("N")));
        services.AddSingleton(env);
        services.AddSingleton<MediaStorageService>();
        services.AddSingleton<AuditChainService>();
        services.AddScoped<IApiAccessControlService, ApiAccessControlService>();
        services.AddScoped<ITokenStore>(_ => TokenStore);
        services.AddScoped<IRealtimeNotifier>(_ => Substitute.For<IRealtimeNotifier>());

        var chatHub = Substitute.For<IHubContext<ChatHub>>();
        var clients = Substitute.For<IHubClients>();
        var proxy = Substitute.For<IClientProxy>();
        clients.Group(Arg.Any<string>()).Returns(proxy);
        chatHub.Clients.Returns(clients);
        services.AddSingleton(chatHub);

        services.AddScoped<AuthService>();
        services.AddScoped<ProfileService>();
        services.AddScoped<DiscoveryService>();
        services.AddScoped<MatchService>();
        services.AddScoped<ChatService>();
        services.AddScoped<SubscriptionService>();
        services.AddScoped<SafetyService>();
        services.AddScoped<FeedbackService>();
        services.AddScoped<AdminAccessService>();

        Provider = services.BuildServiceProvider();
        Db = Provider.GetRequiredService<FinalDatingDbContext>();
        Db.Database.EnsureCreated();

        var userMgr = Provider.GetRequiredService<UserManager<AppUser>>();
        var roleMgr = Provider.GetRequiredService<RoleManager<AppRole>>();
        DbSeeder.SeedAsync(Db, userMgr, roleMgr, registry).GetAwaiter().GetResult();
    }

    public void SignInAs(string username)
    {
        var user = Db.Users.AsNoTracking().First(u => u.UserName == username);
        TokenStore.Session = new UserSession(
            user.Id, user.PublicGuid, user.UserName!, user.FullName, ["Member"], DbSeeder.DefaultMemberPermissions);
    }

    public ValueTask DisposeAsync()
    {
        Provider.Dispose();
        _conn.Dispose();
        return ValueTask.CompletedTask;
    }
}

public sealed class ModulesIntegrationTests
{
    [Fact]
    public async Task DiscoveryFeed_ShouldExcludeSelfAndAdmin()
    {
        await using var fx = new TestFixture();
        fx.SignInAs("alex");

        var discovery = fx.Provider.GetRequiredService<DiscoveryService>();
        var res = await discovery.GetFeedAsync(new DiscoveryFilterDto());

        res.Success.Should().BeTrue();
        res.Data!.Items.Should().NotContain(c => c.Username == "alex" || c.Username == "admin");
    }

    [Fact]
    public async Task Chat_ShouldSupportE2EEKeyExchangeAndEncryptedMessages()
    {
        await using var fx = new TestFixture();
        fx.SignInAs("alex");

        var chat = fx.Provider.GetRequiredService<ChatService>();
        var keyRes = await chat.PublishPublicKeyAsync(new PublicKeyUploadRequest("""{"kty":"EC","crv":"P-256"}"""));
        keyRes.Success.Should().BeTrue();

        var convs = await chat.GetConversationsAsync();
        convs.Success.Should().BeTrue();
        convs.Data.Should().NotBeEmpty();

        var convToken = convs.Data![0].EncryptedConversationId;
        var sent = await chat.SendMessageAsync(convToken, new SendMessageRequest(
            Body: "",
            IsEncrypted: true,
            Ciphertext: "base64ciphertext==",
            Iv: "base64iv==",
            Mac: "base64mac==",
            Sequence: 1));

        sent.Success.Should().BeTrue();
        sent.Data!.IsEncrypted.Should().BeTrue();
        sent.Data.Ciphertext.Should().Be("base64ciphertext==");
    }

    [Fact]
    public async Task SafetyReport_ShouldFailForUnmatchedUsers_AndSucceedForMatchedUsers()
    {
        await using var fx = new TestFixture();
        fx.SignInAs("alex");

        var safety = fx.Provider.GetRequiredService<SafetyService>();
        var kabir = fx.Db.Users.First(u => u.UserName == "kabir_mehta");
        var maya = fx.Db.Users.First(u => u.UserName == "maya_sharma");

        var unmatched = await safety.SubmitReportAsync(new CreateSafetyReportRequest(
            UrlTokenProtector.EncryptGuid(kabir.PublicGuid), "Spam", "Unmatched test"));
        unmatched.Success.Should().BeFalse();
        unmatched.ErrorCode.Should().Be("Forbidden");

        var matched = await safety.SubmitReportAsync(new CreateSafetyReportRequest(
            UrlTokenProtector.EncryptGuid(maya.PublicGuid), "Behavior", "Matched test"));
        matched.Success.Should().BeTrue();
    }

    [Fact]
    public async Task LikesEndpoint_LikedMe_ShouldRequireGoldPlan()
    {
        await using var fx = new TestFixture();
        fx.SignInAs("priya_nair"); // seeded as FREE

        var matches = fx.Provider.GetRequiredService<MatchService>();
        var res = await matches.GetLikesAsync("liked-me");

        res.Success.Should().BeFalse();
        res.ErrorCode.Should().Be("Forbidden");
    }

    [Fact]
    public async Task Auth_RegisterLoginRefresh_ShouldValidateAgeAndRotateTokens()
    {
        await using var fx = new TestFixture();
        var auth = fx.Provider.GetRequiredService<AuthService>();

        var underage = await auth.RegisterAsync(new RegisterRequest("teen_01", "teen@local.test", "Teen", "Strong@123", 16, "Other"));
        underage.Success.Should().BeFalse();
        underage.ErrorCode.Should().Be("InvalidAge");

        var okReg = await auth.RegisterAsync(new RegisterRequest("new_user", "new@local.test", "New User", "Strong@123", 23, "Female"));
        okReg.Success.Should().BeTrue();
        okReg.Data!.Token.Should().NotBeNullOrWhiteSpace();
        okReg.Data.RefreshToken.Should().NotBeNullOrWhiteSpace();

        var refreshed = await auth.RefreshAsync(okReg.Data.RefreshToken, null, null);
        refreshed.Success.Should().BeTrue();
        refreshed.Data!.RefreshToken.Should().NotBe(okReg.Data.RefreshToken);
    }

    [Fact]
    public async Task Feedback_ShouldRejectOversizedImage_AndPersistValidReportLocally()
    {
        await using var fx = new TestFixture();
        fx.SignInAs("alex");
        var feedback = fx.Provider.GetRequiredService<FeedbackService>();

        var bigBytes = new byte[250 * 1024];
        var bigImg = new FormFile(new MemoryStream(bigBytes), 0, bigBytes.Length, "images", "big.png")
        {
            Headers = new HeaderDictionary(),
            ContentType = "image/png"
        };

        var tooBig = await feedback.SubmitAsync(new SubmitFeedbackForm
        {
            Category = "Bug",
            Description = "Too big image",
            Images = [bigImg]
        }, "127.0.0.1");
        tooBig.Success.Should().BeFalse();
        tooBig.ErrorCode.Should().Be("InvalidAttachment");

        var valid = await feedback.SubmitAsync(new SubmitFeedbackForm
        {
            Category = "Feature",
            Description = "Add dark neon theme"
        }, "127.0.0.1");
        valid.Success.Should().BeTrue();
        valid.Data!.Status.Should().Be("SavedLocally");
    }

    [Fact]
    public async Task Admin_PhotoModeration_ShouldApprovePendingPhoto()
    {
        await using var fx = new TestFixture();
        fx.SignInAs("priya_nair");
        var profiles = fx.Provider.GetRequiredService<ProfileService>();

        var pngBytes = new byte[] { 137, 80, 78, 71, 13, 10, 26, 10 };
        var photoFile = new FormFile(new MemoryStream(pngBytes), 0, pngBytes.Length, "file", "second.png")
        {
            Headers = new HeaderDictionary(),
            ContentType = "image/png"
        };

        var uploaded = await profiles.UploadPhotoAsync(photoFile);
        uploaded.Success.Should().BeTrue();
        uploaded.Data!.IsApproved.Should().BeFalse();

        fx.SignInAs("admin");
        var admin = fx.Provider.GetRequiredService<AdminAccessService>();
        var pending = await admin.GetPendingPhotosAsync();
        pending.Data!.Should().Contain(p => p.OwnerUsername == "priya_nair");

        UrlTokenProtector.TryDecryptGuid(uploaded.Data.EncryptedPhotoId, out var expectedGuid).Should().BeTrue();
        var matchingPending = pending.Data!.First(p =>
            UrlTokenProtector.TryDecryptGuid(p.EncryptedPhotoId, out var g) && g == expectedGuid);

        var approved = await admin.ApprovePhotoAsync(matchingPending.EncryptedPhotoId);
        approved.Success.Should().BeTrue();

        var afterPending = await admin.GetPendingPhotosAsync();
        afterPending.Data!.Select(p =>
        {
            UrlTokenProtector.TryDecryptGuid(p.EncryptedPhotoId, out var g);
            return g;
        }).Should().NotContain(expectedGuid);
    }

    [Fact]
    public async Task Matches_RequestAcceptAndQuotaAndSubscriptions_ShouldWorkEndToEnd()
    {
        await using var fx = new TestFixture();
        fx.SignInAs("alex");

        var matches = fx.Provider.GetRequiredService<MatchService>();
        var subs = fx.Provider.GetRequiredService<SubscriptionService>();

        // Alex has a seeded pending SuperLike request from Zara
        var incoming = await matches.GetIncomingRequestsAsync();
        incoming.Success.Should().BeTrue();
        incoming.Data!.Should().Contain(r => r.SenderUsername == "zara_khan");

        var zaraReq = incoming.Data!.First(r => r.SenderUsername == "zara_khan");
        var accepted = await matches.RespondToRequestAsync(zaraReq.EncryptedRequestId, accept: true);
        accepted.Success.Should().BeTrue();
        accepted.Data!.IsMatch.Should().BeTrue();
        accepted.Data.EncryptedConversationId.Should().NotBeNullOrWhiteSpace();

        // Check subscription plans and subscribe priya_nair from FREE to PLUS
        fx.SignInAs("priya_nair");
        var current = await subs.GetCurrentAsync();
        current.Data!.PlanCode.Should().Be("FREE");
        current.Data.DailyLikesLimit.Should().Be(25);

        var upgraded = await subs.SubscribeAsync(new SubscribeRequest("PLUS"));
        upgraded.Success.Should().BeTrue();
        upgraded.Data!.PlanCode.Should().Be("PLUS");
        upgraded.Data.DailyLikesLimit.Should().Be(100);
    }

    [Fact]
    public async Task Safety_BlockAndUnblock_ShouldPreventChatAndFilterDiscovery()
    {
        await using var fx = new TestFixture();
        fx.SignInAs("alex");

        var safety = fx.Provider.GetRequiredService<SafetyService>();
        var chat = fx.Provider.GetRequiredService<ChatService>();
        var discovery = fx.Provider.GetRequiredService<DiscoveryService>();

        var maya = fx.Db.Users.First(u => u.UserName == "maya_sharma");
        var mayaToken = UrlTokenProtector.EncryptGuid(maya.PublicGuid);

        var convs = await chat.GetConversationsAsync();
        var convToken = convs.Data!.First(c => c.PartnerUsername == "maya_sharma").EncryptedConversationId;

        var blockRes = await safety.BlockUserAsync(new BlockUserRequest(mayaToken, "Test block"));
        blockRes.Success.Should().BeTrue();

        var blockedSend = await chat.SendMessageAsync(convToken, new SendMessageRequest("Hello?"));
        blockedSend.Success.Should().BeFalse();
        blockedSend.ErrorCode.Should().Be("Forbidden");

        var feed = await discovery.GetFeedAsync(new DiscoveryFilterDto());
        feed.Data!.Items.Should().NotContain(c => c.Username == "maya_sharma");

        var unblock = await safety.UnblockUserAsync(mayaToken);
        unblock.Success.Should().BeTrue();

        var unblockedSend = await chat.SendMessageAsync(convToken, new SendMessageRequest("Welcome back!"));
        unblockedSend.Success.Should().BeTrue();
    }

    [Fact]
    public async Task AccessControl_PortalAndRoleAndUserOverrides_ShouldEnforcePermissions()
    {
        await using var fx = new TestFixture();
        fx.SignInAs("admin");

        var adminSvc = fx.Provider.GetRequiredService<AdminAccessService>();
        var accessControl = fx.Provider.GetRequiredService<IApiAccessControlService>();

        var createdRole = await adminSvc.CreateRoleAsync(new CreateRoleRequest("VIP", ["discovery.view", "chat.send"]));
        createdRole.Success.Should().BeTrue();

        var alex = fx.Db.Users.First(u => u.UserName == "alex");
        var alexToken = UrlTokenProtector.EncryptGuid(alex.PublicGuid);

        var assignRes = await adminSvc.AssignUserRoleAsync(new AssignUserRoleRequest(alexToken, "VIP", Assign: true));
        assignRes.Success.Should().BeTrue();

        // Revoke discovery.view specifically for alex via user override
        var revokeUser = await adminSvc.UpdateUserPermissionAsync(new UpdateUserPermissionRequest(alexToken, "discovery.view", IsGranted: false));
        revokeUser.Success.Should().BeTrue();

        (await accessControl.IsUserAllowedAsync(alex.Id, "discovery.view")).Should().BeFalse();
        (await accessControl.IsUserAllowedAsync(alex.Id, "chat.send")).Should().BeTrue();

        // Toggle portal rule for Website
        var portalToggle = await adminSvc.UpdatePortalPermissionAsync(new UpdatePortalPermissionRequest("subscriptions.manage", "Website", IsAllowed: false));
        portalToggle.Success.Should().BeTrue();
        (await accessControl.IsPortalAllowedAsync("subscriptions.manage", PortalType.Website)).Should().BeFalse();
        (await accessControl.IsPortalAllowedAsync("subscriptions.manage", PortalType.App)).Should().BeTrue();
    }

    [Fact]
    public async Task AuditChain_ShouldVerifyIntegrity_AndDetectTampering()
    {
        await using var fx = new TestFixture();
        var chain = fx.Provider.GetRequiredService<AuditChainService>();

        await chain.AppendAsync("Info", "Website", "Auth", "alex", "10.0.0.5", "POST", "/api/auth/login", 200, "c1", "Login succeeded");
        await chain.AppendAsync("Security", "Website", "Auth", "mallory", "192.168.1.99", "POST", "/api/auth/login", 401, "c2", "Failed login attempt");

        var valid = await chain.VerifyChainAsync();
        valid.IsValid.Should().BeTrue();
        valid.TotalBlocks.Should().Be(2);

        // Tamper directly with row #2 message -> hash chain verification MUST fail!
        var second = await fx.Db.AuditLogs.OrderByDescending(x => x.Id).FirstAsync();
        second.Message = "Tampered message!";
        await fx.Db.SaveChangesAsync();

        var tampered = await chain.VerifyChainAsync();
        tampered.IsValid.Should().BeFalse();
        tampered.BrokenAtBlockId.Should().Be(second.Id);
    }
}
