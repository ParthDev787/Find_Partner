using System.Reflection;
using FinalDating.Core.Modules;
using FinalDating.Module.Matches.Services;
using Microsoft.Extensions.DependencyInjection;

namespace FinalDating.Module.Matches;

public sealed class MatchesModule : IApiModule
{
    public string ModuleCode => "matches";
    public string DisplayName => "Matches & Likes";
    public string Icon => "heart";
    public IReadOnlyList<PortalType> SupportedPortals => [PortalType.Website, PortalType.App];

    public IReadOnlyList<ModulePermissionDescriptor> DeclaredPermissions =>
    [
        new("matches.view", "View Matches & Likes", "View matches, requests, likes, and notifications.", [PortalType.Website, PortalType.App]),
        new("matches.swipe", "Swipe & Respond", "Swipe profiles and accept or reject match requests.", [PortalType.Website, PortalType.App])
    ];

    public IReadOnlyList<ModuleMenuDescriptor> MenuItems =>
    [
        new("Matches", "/matches", "heart", 2, "matches.view")
    ];

    public Assembly ControllerAssembly => typeof(MatchesModule).Assembly;

    public void ConfigureServices(IServiceCollection services)
    {
        services.AddScoped<MatchService>();
    }
}
