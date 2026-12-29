using FinalDating.Core.Auth;
using FinalDating.Core.Modules;
using Microsoft.Extensions.DependencyInjection;

namespace FinalDating.Core.Extensions;

public static class CoreModuleExtensions
{
    public static IServiceCollection AddFeatureModule<TModule>(
        this IServiceCollection services,
        ModuleRegistry registry,
        IMvcBuilder? mvcBuilder = null)
        where TModule : class, IApiModule, new()
    {
        var module = new TModule();
        module.ConfigureServices(services);
        registry.Register(module);
        mvcBuilder?.AddApplicationPart(module.ControllerAssembly);
        return services;
    }

    public static IServiceCollection AddPortalAuthorizationPolicies(
        this IServiceCollection services,
        PortalType portalType)
    {
        services.AddAuthorizationBuilder()
            .AddPolicy(ApiPolicies.AuthenticatedUser, policy => policy.RequireAuthenticatedUser())
            .AddPolicy(ApiPolicies.AdminOnly, policy =>
            {
                if (portalType == PortalType.Admin)
                    policy.RequireRole("Admin");
                else
                    policy.RequireAssertion(_ => false);
            })
            .AddPolicy(ApiPolicies.ModeratorOrAdmin, policy =>
            {
                if (portalType == PortalType.Admin)
                    policy.RequireRole("Admin", "Moderator");
                else
                    policy.RequireAssertion(_ => false);
            })
            .AddPolicy(ApiPolicies.ClientPortal, policy =>
            {
                if (portalType is PortalType.Website or PortalType.App)
                    policy.RequireAuthenticatedUser();
                else
                    policy.RequireAssertion(_ => false);
            });

        return services;
    }
}
