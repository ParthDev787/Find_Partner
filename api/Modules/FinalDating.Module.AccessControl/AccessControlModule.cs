using System.Reflection;
using FinalDating.Core.Modules;
using FinalDating.Module.AccessControl.Services;
using Microsoft.Extensions.DependencyInjection;

namespace FinalDating.Module.AccessControl;

public sealed class AccessControlModule : IApiModule
{
    public string ModuleCode => "access-control";
    public string DisplayName => "Access & Moderation";
    public string Icon => "shield-shaded";
    public IReadOnlyList<PortalType> SupportedPortals => [PortalType.Admin, PortalType.Website, PortalType.App];

    public IReadOnlyList<ModulePermissionDescriptor> DeclaredPermissions =>
    [
        new("admin.permissions", "Manage RBAC & Portal Access", "Configure portal rules, custom roles, and user overrides.", [PortalType.Admin]),
        new("photos.moderate", "Moderate Profile Photos", "Approve or reject newly uploaded user photos.", [PortalType.Admin])
    ];

    public IReadOnlyList<ModuleMenuDescriptor> MenuItems =>
    [
        new("Access Matrix", "/admin/access", "key", 20, "admin.permissions", AdminOnly: true),
        new("Roles & Users", "/admin/roles", "people", 21, "admin.permissions", AdminOnly: true),
        new("Photo Moderation", "/admin/photos", "images", 24, "photos.moderate", AdminOnly: true)
    ];

    public Assembly ControllerAssembly => typeof(AccessControlModule).Assembly;

    public void ConfigureServices(IServiceCollection services)
    {
        services.AddScoped<AdminAccessService>();
    }
}
