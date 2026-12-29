using FinalDating.Core.Extensions;
using FinalDating.Core.Modules;
using FinalDating.Module.Auth;
using FinalDating.Module.Chat;
using FinalDating.Module.Chat.Hubs;
using FinalDating.Module.Discovery;
using FinalDating.Module.Feedback;
using FinalDating.Module.Matches;
using FinalDating.Module.Profiles;
using FinalDating.Module.Safety;
using FinalDating.Module.Subscriptions;
using FinalDating.Shared.Extensions;
using FinalDating.Shared.SignalR;

var builder = WebApplication.CreateBuilder(args);

var (registry, mvc) = builder.AddFinalDatingPortalCore(PortalType.Website, enableSignalR: true);
builder.Services
    .AddFeatureModule<AuthModule>(registry, mvc)
    .AddFeatureModule<ProfilesModule>(registry, mvc)
    .AddFeatureModule<DiscoveryModule>(registry, mvc)
    .AddFeatureModule<MatchesModule>(registry, mvc)
    .AddFeatureModule<ChatModule>(registry, mvc)
    .AddFeatureModule<SubscriptionsModule>(registry, mvc)
    .AddFeatureModule<SafetyModule>(registry, mvc)
    .AddFeatureModule<FeedbackModule>(registry, mvc);

var app = builder.Build();
await app.UseFinalDatingPortalPipelineAsync("FinalDating.Api.Website", PortalType.Website, registry, webApp =>
{
    webApp.MapHub<ChatHub>("/hubs/chat");
    webApp.MapHub<PresenceHub>("/hubs/presence");
});

app.Run();
