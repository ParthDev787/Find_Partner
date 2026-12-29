using System.Reflection;
using FinalDating.Core.Modules;
using FinalDating.Module.Subscriptions.Services;
using Microsoft.Extensions.DependencyInjection;

namespace FinalDating.Module.Subscriptions;

public sealed class SubscriptionsModule : IApiModule
{
    public string ModuleCode => "subscriptions";
    public string DisplayName => "Subscriptions";
    public string Icon => "gem";
    public IReadOnlyList<PortalType> SupportedPortals => [PortalType.Website, PortalType.App];

    public IReadOnlyList<ModulePermissionDescriptor> DeclaredPermissions =>
    [
        new("subscriptions.view", "View Plans", "View available subscription tiers.", [PortalType.Website, PortalType.App]),
        new("subscriptions.manage", "Manage Subscription", "Upgrade or change active membership plan.", [PortalType.Website, PortalType.App])
    ];

    public IReadOnlyList<ModuleMenuDescriptor> MenuItems =>
    [
        new("Plans", "/subscriptions", "gem", 4, "subscriptions.view")
    ];

    public Assembly ControllerAssembly => typeof(SubscriptionsModule).Assembly;

    public void ConfigureServices(IServiceCollection services)
    {
        services.AddScoped<SubscriptionService>();
    }
}
