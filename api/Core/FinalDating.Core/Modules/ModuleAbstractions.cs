using System.Reflection;
using Microsoft.Extensions.DependencyInjection;

namespace FinalDating.Core.Modules;

public enum PortalType
{
    Website = 1,
    Admin = 2,
    App = 3
}

public sealed record ModulePermissionDescriptor(
    string Code,
    string Name,
    string Description,
    PortalType[] DefaultPortals);

public sealed record ModuleMenuDescriptor(
    string Title,
    string Route,
    string Icon,
    int Order,
    string? RequiredPermission = null,
    bool AdminOnly = false);

public interface IApiModule
{
    string ModuleCode { get; }
    string DisplayName { get; }
    string Icon { get; }
    IReadOnlyList<PortalType> SupportedPortals { get; }
    IReadOnlyList<ModulePermissionDescriptor> DeclaredPermissions { get; }
    IReadOnlyList<ModuleMenuDescriptor> MenuItems { get; }
    Assembly ControllerAssembly { get; }
    void ConfigureServices(IServiceCollection services);
}

public sealed class ModuleRegistry
{
    private readonly List<IApiModule> _modules = [];
    public IReadOnlyList<IApiModule> Modules => _modules;

    public void Register(IApiModule module)
    {
        if (_modules.All(m => !m.ModuleCode.Equals(module.ModuleCode, StringComparison.OrdinalIgnoreCase)))
            _modules.Add(module);
    }

    public IReadOnlyList<ModulePermissionDescriptor> GetAllPermissions() =>
        _modules.SelectMany(m => m.DeclaredPermissions).ToList();

    public IReadOnlyList<ModuleMenuDescriptor> GetMenuItems() =>
        _modules.SelectMany(m => m.MenuItems).OrderBy(m => m.Order).ToList();
}
