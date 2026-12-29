using FinalDating.Core.Auth;
using FinalDating.Module.Chat.Hubs;
using FinalDating.Shared.SignalR;
using Microsoft.AspNetCore.SignalR;

namespace FinalDating.Module.Chat.Services;

public sealed class SignalRRealtimeNotifier(
    IHubContext<ChatHub> chatHub,
    IHubContext<PresenceHub> presenceHub,
    PresenceTracker presenceTracker) : IRealtimeNotifier
{
    public async Task NotifyUserAsync(long userId, string eventName, object payload)
    {
        await chatHub.Clients.Group($"user-{userId}").SendAsync(eventName, payload);

        var conns = presenceTracker.GetConnectionsForUser(userId);
        if (conns.Count > 0)
            await presenceHub.Clients.Clients(conns).SendAsync(eventName, payload);
    }
}
