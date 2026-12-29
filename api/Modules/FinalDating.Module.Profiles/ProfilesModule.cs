using System.Reflection;
using FinalDating.Core.Modules;
using FinalDating.Module.Profiles.Services;
using Microsoft.Extensions.DependencyInjection;

namespace FinalDating.Module.Profiles;

public sealed class ProfilesModule : IApiModule
{
    public string ModuleCode => "profiles";
    public string DisplayName => "Profiles";
    public string Icon => "person-badge";
    public IReadOnlyList<PortalType> SupportedPortals => [PortalType.Website, PortalType.App, PortalType.Admin];

    public IReadOnlyList<ModulePermissionDescriptor> DeclaredPermissions =>
    [
        new("profiles.view", "View Profiles", "View dating member profiles and search directory.", [PortalType.Website, PortalType.App, PortalType.Admin]),
        new("profiles.edit", "Edit Own Profile", "Edit bio, interests, and upload profile photos.", [PortalType.Website, PortalType.App])
    ];

    public IReadOnlyList<ModuleMenuDescriptor> MenuItems =>
    [
        new("My Profile", "/profiles/me", "person", 5, "profiles.view")
    ];

    public Assembly ControllerAssembly => typeof(ProfilesModule).Assembly;

    public void ConfigureServices(IServiceCollection services)
    {
        services.AddScoped<ProfileService>();
    }
}
