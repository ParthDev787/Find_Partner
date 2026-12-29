using System.Reflection;
using FinalDating.Core.Modules;
using FinalDating.Module.Discovery.Services;
using Microsoft.Extensions.DependencyInjection;

namespace FinalDating.Module.Discovery;

public sealed class DiscoveryModule : IApiModule
{
    public string ModuleCode => "discovery";
    public string DisplayName => "Discovery";
    public string Icon => "compass";
    public IReadOnlyList<PortalType> SupportedPortals => [PortalType.Website, PortalType.App];

    public IReadOnlyList<ModulePermissionDescriptor> DeclaredPermissions =>
    [
        new("discovery.view", "Discovery Feed & Preferences", "Browse discovery deck and manage preferences.", [PortalType.Website, PortalType.App])
    ];

    public IReadOnlyList<ModuleMenuDescriptor> MenuItems =>
    [
        new("Discover", "/discover", "flame", 1, "discovery.view")
    ];

    public Assembly ControllerAssembly => typeof(DiscoveryModule).Assembly;

    public void ConfigureServices(IServiceCollection services)
    {
        services.AddScoped<DiscoveryService>();
    }
}
