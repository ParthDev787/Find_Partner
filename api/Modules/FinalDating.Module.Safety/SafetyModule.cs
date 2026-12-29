using System.Reflection;
using FinalDating.Core.Modules;
using FinalDating.Module.Safety.Services;
using Microsoft.Extensions.DependencyInjection;

namespace FinalDating.Module.Safety;

public sealed class SafetyModule : IApiModule
{
    public string ModuleCode => "safety";
    public string DisplayName => "Safety Center";
    public string Icon => "shield-check";
    public IReadOnlyList<PortalType> SupportedPortals => [PortalType.Website, PortalType.App, PortalType.Admin];

    public IReadOnlyList<ModulePermissionDescriptor> DeclaredPermissions =>
    [
        new("safety.view", "View Safety & Blocks", "View blocked members and submitted safety reports.", [PortalType.Website, PortalType.App]),
        new("safety.report", "Report & Block Users", "Block members and submit matched-only safety reports.", [PortalType.Website, PortalType.App]),
        new("safety.moderate", "Moderate Safety Reports", "Review and resolve safety reports in Admin portal.", [PortalType.Admin])
    ];

    public IReadOnlyList<ModuleMenuDescriptor> MenuItems =>
    [
        new("Safety", "/safety", "shield-check", 6, "safety.view"),
        new("Safety Queue", "/admin/safety", "shield-exclamation", 22, "safety.moderate", AdminOnly: true)
    ];

    public Assembly ControllerAssembly => typeof(SafetyModule).Assembly;

    public void ConfigureServices(IServiceCollection services)
    {
        services.AddScoped<SafetyService>();
    }
}
