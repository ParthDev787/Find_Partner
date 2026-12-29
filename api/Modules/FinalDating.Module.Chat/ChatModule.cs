using System.Reflection;
using FinalDating.Core.Auth;
using FinalDating.Core.Modules;
using FinalDating.Module.Chat.Services;
using Microsoft.Extensions.DependencyInjection;

namespace FinalDating.Module.Chat;

public sealed class ChatModule : IApiModule
{
    public string ModuleCode => "chat";
    public string DisplayName => "Encrypted Chat";
    public string Icon => "chat-dots";
    public IReadOnlyList<PortalType> SupportedPortals => [PortalType.Website, PortalType.App];

    public IReadOnlyList<ModulePermissionDescriptor> DeclaredPermissions =>
    [
        new("chat.view", "View Conversations & Keys", "Open match conversations and fetch E2EE public keys.", [PortalType.Website, PortalType.App]),
        new("chat.send", "Send Messages", "Send real-time encrypted or standard chat messages.", [PortalType.Website, PortalType.App])
    ];

    public IReadOnlyList<ModuleMenuDescriptor> MenuItems =>
    [
        new("Chat", "/chat", "chat-dots", 3, "chat.view")
    ];

    public Assembly ControllerAssembly => typeof(ChatModule).Assembly;

    public void ConfigureServices(IServiceCollection services)
    {
        services.AddScoped<ChatService>();
        services.AddScoped<IRealtimeNotifier, SignalRRealtimeNotifier>();
    }
}
