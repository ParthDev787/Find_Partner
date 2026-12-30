using System.Reflection;
using FinalDating.Core.Auth;
using FinalDating.Core.Modules;
using FinalDating.Data;
using FinalDating.Data.Entities;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Routing;
using Microsoft.EntityFrameworkCore;

namespace FinalDating.Shared.Services;

/// <summary>
/// Discovers MVC controllers and [RequireApiPermission] endpoints from loaded IApiModules
/// and keeps PortalPermissionRules enriched with ControllerName and RoutesSummary.
/// </summary>
public static class PortalApiDiscoveryHelper
{
    public static async Task<(int AddedCount, int UpdatedCount, int TotalRules)> SyncAsync(
        FinalDatingDbContext db,
        ModuleRegistry registry,
        CancellationToken ct = default)
    {
        var discoveredByPerm = new Dictionary<string, (HashSet<string> Controllers, List<string> Routes, IApiModule Module)>(
            StringComparer.OrdinalIgnoreCase);

        foreach (var module in registry.Modules)
        {
            var controllers = module.ControllerAssembly
                .GetTypes()
                .Where(t => t.IsClass && !t.IsAbstract && typeof(ControllerBase).IsAssignableFrom(t));

            foreach (var ctrl in controllers)
            {
                var baseRoute = ctrl.GetCustomAttribute<RouteAttribute>()?.Template?.Trim('/') ?? string.Empty;
                var classPerms = ctrl.GetCustomAttributes<RequireApiPermissionAttribute>(true).ToList();

                var methods = ctrl.GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly);
                foreach (var method in methods)
                {
                    var httpAttrs = method.GetCustomAttributes<HttpMethodAttribute>(true).ToList();
                    if (httpAttrs.Count == 0) continue;

                    var perms = method.GetCustomAttributes<RequireApiPermissionAttribute>(true).ToList();
                    if (perms.Count == 0) perms = classPerms;
                    if (perms.Count == 0) continue;

                    foreach (var httpAttr in httpAttrs)
                    {
                        var verb = httpAttr.HttpMethods.FirstOrDefault() ?? "GET";
                        var actionTemplate = httpAttr.Template?.Trim('/') ?? string.Empty;
                        var fullRoute = string.IsNullOrEmpty(actionTemplate)
                            ? baseRoute
                            : string.IsNullOrEmpty(baseRoute) ? actionTemplate : $"{baseRoute}/{actionTemplate}";
                        var routeText = $"{verb} /{fullRoute}";

                        foreach (var perm in perms)
                        {
                            if (!discoveredByPerm.TryGetValue(perm.PermissionCode, out var entry))
                            {
                                entry = (new HashSet<string>(StringComparer.OrdinalIgnoreCase), new List<string>(), module);
                                discoveredByPerm[perm.PermissionCode] = entry;
                            }

                            entry.Controllers.Add(ctrl.Name);
                            if (!entry.Routes.Contains(routeText, StringComparer.OrdinalIgnoreCase))
                                entry.Routes.Add(routeText);
                        }
                    }
                }
            }
        }

        var existingRules = await db.PortalPermissionRules.ToListAsync(ct);
        var byCode = existingRules.ToDictionary(r => r.PermissionCode, StringComparer.OrdinalIgnoreCase);

        var added = 0;
        var updated = 0;

        // First ensure every DeclaredPermission in registry has Controller/Route metadata when present
        foreach (var decl in registry.GetAllPermissions())
        {
            discoveredByPerm.TryGetValue(decl.Code, out var disc);
            var ctrlName = disc.Controllers is { Count: > 0 } ? string.Join(", ", disc.Controllers.OrderBy(x => x)) : string.Empty;
            var routes = disc.Routes is { Count: > 0 } ? string.Join(" · ", disc.Routes) : string.Empty;

            if (!byCode.TryGetValue(decl.Code, out var rule))
            {
                rule = new PortalPermissionRule
                {
                    PermissionCode = decl.Code,
                    ModuleCode = decl.Code.Split('.')[0],
                    ControllerName = ctrlName,
                    RoutesSummary = routes,
                    Description = decl.Description,
                    WebsiteAllowed = decl.DefaultPortals.Contains(PortalType.Website),
                    AppAllowed = decl.DefaultPortals.Contains(PortalType.App),
                    AdminAllowed = decl.DefaultPortals.Contains(PortalType.Admin)
                };
                db.PortalPermissionRules.Add(rule);
                byCode[decl.Code] = rule;
                added++;
            }
            else if ((!string.IsNullOrEmpty(ctrlName) && rule.ControllerName != ctrlName) ||
                     (!string.IsNullOrEmpty(routes) && rule.RoutesSummary != routes))
            {
                if (!string.IsNullOrEmpty(ctrlName)) rule.ControllerName = ctrlName;
                if (!string.IsNullOrEmpty(routes)) rule.RoutesSummary = routes;
                updated++;
            }
        }

        // Also auto-register any brand-new [RequireApiPermission] code added directly on a controller
        foreach (var (code, disc) in discoveredByPerm)
        {
            var ctrlName = string.Join(", ", disc.Controllers.OrderBy(x => x));
            var routes = string.Join(" · ", disc.Routes);

            if (!byCode.TryGetValue(code, out var rule))
            {
                var modulePrefix = code.Contains('.') ? code.Split('.')[0] : disc.Module.ModuleCode;
                var isAdminOnly = disc.Module.SupportedPortals.Count == 1 && disc.Module.SupportedPortals[0] == PortalType.Admin;

                rule = new PortalPermissionRule
                {
                    PermissionCode = code,
                    ModuleCode = modulePrefix,
                    ControllerName = ctrlName,
                    RoutesSummary = routes,
                    Description = $"Auto-discovered endpoint(s) in {ctrlName}.",
                    WebsiteAllowed = !isAdminOnly && disc.Module.SupportedPortals.Contains(PortalType.Website),
                    AppAllowed = !isAdminOnly && disc.Module.SupportedPortals.Contains(PortalType.App),
                    AdminAllowed = isAdminOnly || disc.Module.SupportedPortals.Contains(PortalType.Admin)
                };
                db.PortalPermissionRules.Add(rule);
                byCode[code] = rule;
                added++;
            }
            else if ((string.IsNullOrWhiteSpace(rule.ControllerName) && !string.IsNullOrEmpty(ctrlName)) ||
                     (string.IsNullOrWhiteSpace(rule.RoutesSummary) && !string.IsNullOrEmpty(routes)))
            {
                if (string.IsNullOrWhiteSpace(rule.ControllerName)) rule.ControllerName = ctrlName;
                if (string.IsNullOrWhiteSpace(rule.RoutesSummary)) rule.RoutesSummary = routes;
                updated++;
            }
        }

        if (added > 0 || updated > 0)
            await db.SaveChangesAsync(ct);

        return (added, updated, byCode.Count);
    }
}
