using System.Collections.Concurrent;
using FinalDating.Core.Auth;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;

namespace FinalDating.Shared.SignalR;

public sealed class PresenceTracker
{
    private readonly ConcurrentDictionary<long, ConcurrentDictionary<string, byte>> _onlineUsers = new();

    public bool UserConnected(long userId, string connectionId)
    {
        var connections = _onlineUsers.GetOrAdd(userId, _ => new ConcurrentDictionary<string, byte>());
        var wasEmpty = connections.IsEmpty;
        connections.TryAdd(connectionId, 0);
        return wasEmpty;
    }

    public bool UserDisconnected(long userId, string connectionId)
    {
        if (!_onlineUsers.TryGetValue(userId, out var connections)) return false;

        connections.TryRemove(connectionId, out _);
        if (!connections.IsEmpty) return false;

        _onlineUsers.TryRemove(userId, out _);
        return true;
    }

    public bool IsOnline(long userId) => _onlineUsers.ContainsKey(userId);

    public IReadOnlyList<long> GetOnlineUserIds() => _onlineUsers.Keys.OrderBy(k => k).ToList();

    public IReadOnlyList<string> GetConnectionsForUser(long userId) =>
        _onlineUsers.TryGetValue(userId, out var connections)
            ? connections.Keys.ToList()
            : [];
}

[Authorize]
public sealed class PresenceHub(PresenceTracker tracker) : Hub
{
    public override async Task OnConnectedAsync()
    {
        var userId = Context.User?.GetUserId() ?? 0;
        var guid = Context.User?.GetPublicGuid() ?? Guid.Empty;
        if (userId > 0)
        {
            await Groups.AddToGroupAsync(Context.ConnectionId, $"user-{userId}");
            if (tracker.UserConnected(userId, Context.ConnectionId))
                await Clients.Others.SendAsync("UserOnline", guid);

            await Clients.Caller.SendAsync("OnlineUsers", tracker.GetOnlineUserIds());
        }

        await base.OnConnectedAsync();
    }

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        var userId = Context.User?.GetUserId() ?? 0;
        var guid = Context.User?.GetPublicGuid() ?? Guid.Empty;
        if (userId > 0 && tracker.UserDisconnected(userId, Context.ConnectionId))
            await Clients.Others.SendAsync("UserOffline", guid);

        await base.OnDisconnectedAsync(exception);
    }
}
