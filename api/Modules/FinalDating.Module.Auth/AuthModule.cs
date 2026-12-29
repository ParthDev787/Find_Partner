using System.Reflection;
using FinalDating.Core.Modules;
using FinalDating.Module.Auth.Services;
using Microsoft.Extensions.DependencyInjection;

namespace FinalDating.Module.Auth;

public sealed class AuthModule : IApiModule
{
    public string ModuleCode => "auth";
    public string DisplayName => "Authentication";
    public string Icon => "shield-lock";
    public IReadOnlyList<PortalType> SupportedPortals => [PortalType.Website, PortalType.App, PortalType.Admin];
    public IReadOnlyList<ModulePermissionDescriptor> DeclaredPermissions => [];
    public IReadOnlyList<ModuleMenuDescriptor> MenuItems => [];
    public Assembly ControllerAssembly => typeof(AuthModule).Assembly;

    public void ConfigureServices(IServiceCollection services)
    {
        services.AddScoped<AuthService>();
    }
}
