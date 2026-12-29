using FinalDating.Api.Admin.Hubs;
using FinalDating.Api.Admin.Services;
using FinalDating.Core.Extensions;
using FinalDating.Core.Modules;
using FinalDating.Module.AccessControl;
using FinalDating.Module.Auth;
using FinalDating.Module.Feedback;
using FinalDating.Module.Profiles;
using FinalDating.Module.Safety;
using FinalDating.Shared.Extensions;

var builder = WebApplication.CreateBuilder(args);

var (registry, mvc) = builder.AddFinalDatingPortalCore(PortalType.Admin, enableSignalR: true);
builder.Services
    .AddFeatureModule<AuthModule>(registry, mvc)
    .AddFeatureModule<AccessControlModule>(registry, mvc)
    .AddFeatureModule<ProfilesModule>(registry, mvc)
    .AddFeatureModule<SafetyModule>(registry, mvc)
    .AddFeatureModule<FeedbackModule>(registry, mvc);
builder.Services.AddHostedService<AdminLiveWatcherService>();

var app = builder.Build();
await app.UseFinalDatingPortalPipelineAsync(
    "FinalDating.Api.Admin",
    PortalType.Admin,
    registry,
    configureEndpoints: endpoints =>
    {
        endpoints.MapHub<AdminHub>("/hubs/admin");
    });

app.Run();
