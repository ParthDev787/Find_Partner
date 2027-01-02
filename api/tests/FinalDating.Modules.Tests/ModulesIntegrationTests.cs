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
    internal const string TestJwtKey = "UnitTest_Only_Random_JWT_Signing_Key_Value_9876543210!";
    internal const string TestUrlSecret = "UnitTest_Only_Random_UrlToken_AES_Secret_Value_9876543210!";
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
            ["Jwt:SigningKey"] = TestJwtKey,
            ["Jwt:Issuer"] = JwtDefaults.DefaultIssuer,
            ["Jwt:Audience"] = JwtDefaults.DefaultAudience,
            ["UrlToken:Secret"] = TestUrlSecret
        }).Build();

        services.AddSingleton<IConfiguration>(config);
        services.AddLogging();
        services.AddDbContext<FinalDatingDbContext>(o => o.UseSqlite(_conn));

        services.AddIdentityCore<AppUser>()
            .AddRoles<AppRole>()
            .AddEntityFrameworkStores<FinalDatingDbContext>();

        var registry = new ModuleRegistry();
        registry.Register(new AuthModule());
        registry.Register(new ProfilesModule());
        registry.Register(new DiscoveryModule());
        registry.Register(new MatchesModule());
        registry.Register(new ChatModule());
        registry.Register(new SubscriptionsModule());
        registry.Register(new SafetyModule());
        registry.Register(new FeedbackModule());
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
        res.Data!.Items.Should().NotContain(c => c.FullName == "Alex Rivera" || c.FullName == "Platform Admin");
        res.Data!.Items.Should().OnlyContain(c => string.IsNullOrEmpty(c.Username));
    }

    [Fact]
    public async Task Chat_ShouldSupportE2EEKeyExchangeAndEncryptedMessages()
    {
        await using var fx = new TestFixture();
        fx.SignInAs("alex");

        var chat = fx.Provider.GetRequiredService<ChatService>();
        var keyRes = await chat.PublishPublicKeyAsync(new PublicKeyUploadRequest(
            """{"kty":"EC","crv":"P-256","x":"f83OJ3D2xF1Bg8vub9tLe1gHMzV76e8Tus9uPHvRVEU","y":"x_FEzRu9m36HLN_tue659LNpXW6pCyStikYjKIWI5a0"}"""));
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
            UrlTokenProtector.EncryptGuid(kabir.PublicGuid, TestFixture.TestUrlSecret), "Spam", "Unmatched test"));
        unmatched.Success.Should().BeFalse();
        unmatched.ErrorCode.Should().Be("Forbidden");

        var matched = await safety.SubmitReportAsync(new CreateSafetyReportRequest(
            UrlTokenProtector.EncryptGuid(maya.PublicGuid, TestFixture.TestUrlSecret), "Behavior", "Matched test"));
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

        var httpCtx = new DefaultHttpContext();
        var okReg = await auth.RegisterAsync(new RegisterRequest("new_user", "new@local.test", "New User", "Strong@123", 23, "Female"), httpCtx.Response);
        okReg.Success.Should().BeTrue();
        okReg.Data!.Token.Should().NotBeNullOrWhiteSpace();
        // Raw refresh token must NOT be exposed in JSON body; it is sent only via HttpOnly cookie.
        okReg.Data.RefreshToken.Should().BeEmpty();
        var setCookie = httpCtx.Response.Headers.SetCookie
            .First(c => c is not null && c.StartsWith("refreshToken_Website=", StringComparison.Ordinal))!;
        var rawCookie = Uri.UnescapeDataString(setCookie.Split(';')[0].Split('=', 2)[1]);
        rawCookie.Should().NotBeNullOrWhiteSpace();

        // DB stores only SHA-256 hash, never plaintext refresh token.
        var dbUser = await fx.Db.Users.AsNoTracking().FirstAsync(u => u.UserName == "new_user");
        dbUser.RefreshToken.Should().NotBe(rawCookie);
        dbUser.RefreshToken.Should().Be(TokenHashHelper.ComputeSha256(rawCookie));

        var refreshCtx = new DefaultHttpContext();
        var refreshed = await auth.RefreshAsync(rawCookie, null, refreshCtx.Response);
        refreshed.Success.Should().BeTrue();
        refreshed.Data!.RefreshToken.Should().BeEmpty();
        var refreshedHeader = refreshCtx.Response.Headers.SetCookie
            .First(c => c is not null && c.StartsWith("refreshToken_Website=", StringComparison.Ordinal))!;
        var refreshedCookie = Uri.UnescapeDataString(refreshedHeader.Split(';')[0].Split('=', 2)[1]);
        refreshedCookie.Should().NotBe(rawCookie);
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
    public async Task Profile_PhotoUpload_ShouldAutoApprove_AndEnforcePlanLimits_1_3_5()
    {
        await using var fx = new TestFixture();
        fx.SignInAs("priya_nair"); // seeded as FREE with 1 seeded photo
        var profiles = fx.Provider.GetRequiredService<ProfileService>();
        var subs = fx.Provider.GetRequiredService<SubscriptionService>();

        var pngBytes = new byte[] { 137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13 };
        IFormFile MakePhoto(string name) => new FormFile(new MemoryStream(pngBytes), 0, pngBytes.Length, "file", name)
        {
            Headers = new HeaderDictionary(),
            ContentType = "image/png"
        };

        // Basic (FREE) allows 1 photo max — already has 1 seeded photo
        var freeSecond = await profiles.UploadPhotoAsync(MakePhoto("p2.png"));
        freeSecond.Success.Should().BeFalse();
        freeSecond.ErrorCode.Should().Be("PhotoLimitReached");

        // Upgrade to PLUS -> allows up to 3 photos, auto-approved & can be set as Main directly
        (await subs.SubscribeAsync(new SubscribeRequest("PLUS"))).Success.Should().BeTrue();
        var plus2 = await profiles.UploadPhotoAsync(MakePhoto("p2.png"));
        plus2.Success.Should().BeTrue();
        plus2.Data!.IsApproved.Should().BeTrue();
        (await profiles.SetMainPhotoAsync(plus2.Data.EncryptedPhotoId)).Success.Should().BeTrue();

        var plus3 = await profiles.UploadPhotoAsync(MakePhoto("p3.png"));
        plus3.Success.Should().BeTrue();
        plus3.Data!.IsApproved.Should().BeTrue();

        var plus4 = await profiles.UploadPhotoAsync(MakePhoto("p4.png"));
        plus4.Success.Should().BeFalse();
        plus4.ErrorCode.Should().Be("PhotoLimitReached");

        // Upgrade to GOLD -> allows up to 5 photos
        (await subs.SubscribeAsync(new SubscribeRequest("GOLD"))).Success.Should().BeTrue();
        (await profiles.UploadPhotoAsync(MakePhoto("p4.png"))).Success.Should().BeTrue();
        (await profiles.UploadPhotoAsync(MakePhoto("p5.png"))).Success.Should().BeTrue();

        var gold6 = await profiles.UploadPhotoAsync(MakePhoto("p6.png"));
        gold6.Success.Should().BeFalse();
        gold6.ErrorCode.Should().Be("PhotoLimitReached");
    }

    [Fact]
    public async Task MultiAccount_ConcurrentMainPhotoChanges_ShouldStayStrictlyIsolatedPerUser()
    {
        await using var fx = new TestFixture();
        var profiles = fx.Provider.GetRequiredService<ProfileService>();

        var pngBytes = new byte[] { 137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13 };
        IFormFile MakePhoto(string name) => new FormFile(new MemoryStream(pngBytes), 0, pngBytes.Length, "file", name)
        {
            Headers = new HeaderDictionary(),
            ContentType = "image/png"
        };

        // 1. Capture Admin's initial Main photo on the device
        fx.SignInAs("admin");
        var adminInitial = await profiles.GetMyProfileAsync();
        adminInitial.Success.Should().BeTrue();
        var adminOriginalAvatar = adminInitial.Data!.AvatarUrl;

        // 2. Simultaneously in another account on the same device (alex, GOLD), upload and switch Main photo
        fx.SignInAs("alex");
        var alexBefore = await profiles.GetMyProfileAsync();
        var alexUploaded = await profiles.UploadPhotoAsync(MakePhoto("alex-new.png"));
        alexUploaded.Success.Should().BeTrue();

        var alexSetMain = await profiles.SetMainPhotoAsync(alexUploaded.Data!.EncryptedPhotoId);
        alexSetMain.Success.Should().BeTrue();

        var alexAfter = await profiles.GetMyProfileAsync();
        alexAfter.Data!.AvatarUrl.Should().Be(alexUploaded.Data.Url);
        alexAfter.Data.AvatarUrl.Should().NotBe(alexBefore.Data!.AvatarUrl);

        // 3. Switch back to Admin — Admin's Main photo MUST remain untouched
        fx.SignInAs("admin");
        var adminAfterAlexChange = await profiles.GetMyProfileAsync();
        adminAfterAlexChange.Data!.AvatarUrl.Should().Be(adminOriginalAvatar);
        adminAfterAlexChange.Data.AvatarUrl.Should().NotBe(alexUploaded.Data.Url);

        // 4. Admin uploads & switches Admin's own Main photo — Alex's Main photo MUST remain untouched
        var adminUploaded = await profiles.UploadPhotoAsync(MakePhoto("admin-new.png"));
        adminUploaded.Success.Should().BeTrue();
        (await profiles.SetMainPhotoAsync(adminUploaded.Data!.EncryptedPhotoId)).Success.Should().BeTrue();

        var adminAfterOwnChange = await profiles.GetMyProfileAsync();
        adminAfterOwnChange.Data!.AvatarUrl.Should().Be(adminUploaded.Data.Url);

        fx.SignInAs("alex");
        var alexFinal = await profiles.GetMyProfileAsync();
        alexFinal.Data!.AvatarUrl.Should().Be(alexUploaded.Data.Url);
    }

    [Fact]
    public async Task PlanDowngrade_ShouldKeepExtraPhotos_LockSetMain_AndUnlockAfterRemovingAll()
    {
        await using var fx = new TestFixture();
        fx.SignInAs("priya_nair"); // FREE with 1 seeded photo
        var profiles = fx.Provider.GetRequiredService<ProfileService>();
        var subs = fx.Provider.GetRequiredService<SubscriptionService>();

        var pngBytes = new byte[] { 137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13 };
        IFormFile MakePhoto(string name) => new FormFile(new MemoryStream(pngBytes), 0, pngBytes.Length, "file", name)
        {
            Headers = new HeaderDictionary(),
            ContentType = "image/png"
        };

        // 1. Upgrade FREE -> PLUS, upload 2 more (total = 3 photos)
        (await subs.SubscribeAsync(new SubscribeRequest("PLUS"))).Success.Should().BeTrue();
        var p2 = await profiles.UploadPhotoAsync(MakePhoto("plus2.png"));
        var p3 = await profiles.UploadPhotoAsync(MakePhoto("plus3.png"));
        p2.Success.Should().BeTrue();
        p3.Success.Should().BeTrue();

        // 2. Cancel plan back to FREE (Basic: 1 max) -> all 3 remain visible
        (await subs.SubscribeAsync(new SubscribeRequest("FREE"))).Success.Should().BeTrue();
        var downgraded = await profiles.GetMyProfileAsync();
        downgraded.Data!.PlanCode.Should().Be("FREE");
        downgraded.Data.MaxPhotos.Should().Be(1);
        downgraded.Data.Photos.Should().HaveCount(3);

        // 3. Uploading new photo blocked & changing Main photo LOCKED while 3 > 1
        var blockedUpload = await profiles.UploadPhotoAsync(MakePhoto("blocked.png"));
        blockedUpload.Success.Should().BeFalse();
        blockedUpload.ErrorCode.Should().Be("PhotoLimitReached");

        var lockedMain = await profiles.SetMainPhotoAsync(p2.Data!.EncryptedPhotoId);
        lockedMain.Success.Should().BeFalse();
        lockedMain.ErrorCode.Should().Be("PlanDowngradedPhotoLock");

        // 4. Remove ALL 3 photos (including Main), then upload 1 new photo -> automatically becomes Main
        foreach (var ph in downgraded.Data.Photos)
        {
            var del = await profiles.DeletePhotoAsync(ph.EncryptedPhotoId);
            del.Success.Should().BeTrue();
        }

        var emptyProfile = await profiles.GetMyProfileAsync();
        emptyProfile.Data!.Photos.Should().BeEmpty();
        emptyProfile.Data.AvatarUrl.Should().BeNull();

        var freshMain = await profiles.UploadPhotoAsync(MakePhoto("fresh-main.png"));
        freshMain.Success.Should().BeTrue();
        freshMain.Data!.IsMain.Should().BeTrue();
        freshMain.Data.IsApproved.Should().BeTrue();

        var afterFresh = await profiles.GetMyProfileAsync();
        afterFresh.Data!.AvatarUrl.Should().Be(freshMain.Data.Url);

        // 5. GOLD (5 photos) -> PLUS (3 max) keeps 5, locks Main, unlocks after removing 2
        (await subs.SubscribeAsync(new SubscribeRequest("GOLD"))).Success.Should().BeTrue();
        var g2 = await profiles.UploadPhotoAsync(MakePhoto("g2.png"));
        var g3 = await profiles.UploadPhotoAsync(MakePhoto("g3.png"));
        var g4 = await profiles.UploadPhotoAsync(MakePhoto("g4.png"));
        var g5 = await profiles.UploadPhotoAsync(MakePhoto("g5.png"));
        (await profiles.GetMyProfileAsync()).Data!.Photos.Should().HaveCount(5);

        (await subs.SubscribeAsync(new SubscribeRequest("PLUS"))).Success.Should().BeTrue();
        var goldToPlusLock = await profiles.SetMainPhotoAsync(g2.Data!.EncryptedPhotoId);
        goldToPlusLock.Success.Should().BeFalse();
        goldToPlusLock.ErrorCode.Should().Be("PlanDowngradedPhotoLock");

        (await profiles.DeletePhotoAsync(g4.Data!.EncryptedPhotoId)).Success.Should().BeTrue();
        (await profiles.DeletePhotoAsync(g5.Data!.EncryptedPhotoId)).Success.Should().BeTrue();

        // Now 3/3 -> SetMain unlocks!
        var unlockedMain = await profiles.SetMainPhotoAsync(g3.Data!.EncryptedPhotoId);
        unlockedMain.Success.Should().BeTrue();
    }

    [Fact]
    public async Task Matches_RequestAcceptAndQuotaAndSubscriptions_ShouldWorkEndToEnd()
    {
        await using var fx = new TestFixture();
        fx.SignInAs("alex");

        var matches = fx.Provider.GetRequiredService<MatchService>();
        var subs = fx.Provider.GetRequiredService<SubscriptionService>();

        // Alex has a seeded pending SuperLike request from Zara (private login username masked)
        var incoming = await matches.GetIncomingRequestsAsync();
        incoming.Success.Should().BeTrue();
        incoming.Data!.Should().Contain(r => r.SenderName == "Zara Khan" && string.IsNullOrEmpty(r.SenderUsername));

        var zaraReq = incoming.Data!.First(r => r.SenderName == "Zara Khan");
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
        var mayaToken = UrlTokenProtector.EncryptGuid(maya.PublicGuid, TestFixture.TestUrlSecret);

        var convs = await chat.GetConversationsAsync();
        var mayaConv = convs.Data!.First(c => c.PartnerName == "Maya Sharma");
        mayaConv.PartnerUsername.Should().StartWith("m_").And.NotBe("maya_sharma");
        var convToken = mayaConv.EncryptedConversationId;

        var blockRes = await safety.BlockUserAsync(new BlockUserRequest(mayaToken, "Test block"));
        blockRes.Success.Should().BeTrue();

        var blockedSend = await chat.SendMessageAsync(convToken, new SendMessageRequest("Hello?"));
        blockedSend.Success.Should().BeFalse();
        blockedSend.ErrorCode.Should().Be("Forbidden");

        var feed = await discovery.GetFeedAsync(new DiscoveryFilterDto());
        feed.Data!.Items.Should().NotContain(c => c.FullName == "Maya Sharma");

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
        var alexToken = UrlTokenProtector.EncryptGuid(alex.PublicGuid, TestFixture.TestUrlSecret);

        var assignRes = await adminSvc.AssignUserRoleAsync(new AssignUserRoleRequest(alexToken, "VIP", Assign: true));
        assignRes.Success.Should().BeTrue();

        // Revoke discovery.view specifically for alex via user override
        var revokeUser = await adminSvc.UpdateUserPermissionAsync(new UpdateUserPermissionRequest(alexToken, "discovery.view", IsGranted: false));
        revokeUser.Success.Should().BeTrue();

        (await accessControl.IsUserAllowedAsync(alex.Id, "discovery.view")).Should().BeFalse();
        (await accessControl.IsUserAllowedAsync(alex.Id, "chat.send")).Should().BeTrue();

        // Add portal rules check with fail-closed default for unknown permission codes
        (await accessControl.IsPortalAllowedAsync("unknown.never_registered", PortalType.Website)).Should().BeFalse();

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

    [Fact]
    public async Task Admin_CreateAndSyncPortalApi_ShouldPersistControllerAndGrantRoles()
    {
        await using var fx = new TestFixture();
        fx.SignInAs("admin");
        var adminSvc = fx.Provider.GetRequiredService<AdminAccessService>();

        var syncRes = await adminSvc.SyncDiscoveredApisAsync();
        syncRes.Success.Should().BeTrue();
        syncRes.Data!.TotalRules.Should().BeGreaterThanOrEqualTo(15);

        var created = await adminSvc.CreatePortalApiAsync(new CreatePortalApiRuleRequest(
            PermissionCode: "events.view",
            ModuleCode: "events",
            ControllerName: "EventsController",
            RoutesSummary: "GET /api/events · GET /api/events/{token}",
            Description: "Browse community dating events",
            WebsiteAllowed: true,
            AppAllowed: true,
            AdminAllowed: false,
            GrantRoles: ["Member", "Admin"]));

        created.Success.Should().BeTrue();
        created.Data!.ControllerName.Should().Be("EventsController");
        created.Data.RoutesSummary.Should().Contain("GET /api/events");
        created.Data.WebsiteAllowed.Should().BeTrue();

        var accessControl = fx.Provider.GetRequiredService<IApiAccessControlService>();
        (await accessControl.IsPortalAllowedAsync("events.view", PortalType.Website)).Should().BeTrue();
        (await accessControl.IsPortalAllowedAsync("events.view", PortalType.Admin)).Should().BeFalse();

        var alex = fx.Db.Users.First(u => u.UserName == "alex");
        (await accessControl.IsUserAllowedAsync(alex.Id, "events.view")).Should().BeTrue();
    }

    [Fact]
    public async Task SecurityFixes_ShouldRejectPrivateJwk_InvalidSwipeOrStatus_AndSpoofedFeedbackUsername()
    {
        await using var fx = new TestFixture();
        fx.SignInAs("alex");

        // 1. Reject JWK containing private key component 'd'
        var chat = fx.Provider.GetRequiredService<ChatService>();
        var privJwk = await chat.PublishPublicKeyAsync(new PublicKeyUploadRequest(
            """{"kty":"EC","crv":"P-256","x":"f83OJ3D2xF1Bg8vub9tLe1gHMzV76e8Tus9uPHvRVEU","y":"x_FEzRu9m36HLN_tue659LNpXW6pCyStikYjKIWI5a0","d":"secret"}"""));
        privJwk.Success.Should().BeFalse();
        privJwk.ErrorCode.Should().Be("InvalidKey");

        // 2. Reject arbitrary swipe action string
        var matches = fx.Provider.GetRequiredService<MatchService>();
        var zara = fx.Db.Users.First(u => u.UserName == "zara_khan");
        var badSwipe = await matches.SwipeAsync(new SwipeRequest(
            UrlTokenProtector.EncryptGuid(zara.PublicGuid, TestFixture.TestUrlSecret), "HackedAction"));
        badSwipe.Success.Should().BeFalse();
        badSwipe.ErrorCode.Should().Be("InvalidAction");

        // 3. Reject invalid report resolution status
        var safety = fx.Provider.GetRequiredService<SafetyService>();
        var maya = fx.Db.Users.First(u => u.UserName == "maya_sharma");
        var report = await safety.SubmitReportAsync(new CreateSafetyReportRequest(
            UrlTokenProtector.EncryptGuid(maya.PublicGuid, TestFixture.TestUrlSecret), "Spam", "Test"));
        report.Success.Should().BeTrue();
        var badStatus = await safety.ResolveReportAsync(report.Data!.EncryptedReportId, new ResolveSafetyReportRequest("FakeStatus"));
        badStatus.Success.Should().BeFalse();
        badStatus.ErrorCode.Should().Be("InvalidStatus");

        // 4. Unauthenticated feedback ignores spoofed username
        fx.TokenStore.Session = null;
        var feedback = fx.Provider.GetRequiredService<FeedbackService>();
        var fb = await feedback.SubmitAsync(new SubmitFeedbackForm
        {
            Username = "admin",
            Category = "Bug",
            Description = "Anon feedback"
        }, "127.0.0.1");
        fb.Success.Should().BeTrue();
        fb.Data!.Username.Should().Be("Anonymous");
    }
}
