using System.Collections.Concurrent;
using FinalDating.Core.Auth;
using FinalDating.Core.Common;
using FinalDating.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;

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
public sealed class PresenceHub(
    PresenceTracker tracker,
    FinalDatingDbContext db,
    IConfiguration config) : Hub
{
    public override async Task OnConnectedAsync()
    {
        var userId = Context.User?.GetUserId() ?? 0;
        var guid = Context.User?.GetPublicGuid() ?? Guid.Empty;
        if (userId > 0 && guid != Guid.Empty)
        {
            var handle = UrlTokenProtector.DerivePublicHandle(guid, config["UrlToken:Secret"]);
            await Groups.AddToGroupAsync(Context.ConnectionId, $"user-{userId}");

            if (tracker.UserConnected(userId, Context.ConnectionId))
            {
                var excluded = await GetBlockedConnectionIdsAsync(userId);
                await Clients.AllExcept(excluded).SendAsync("UserOnline", handle);
            }

            // Never send raw internal numeric database UserIds; return opaque handles for non-blocked online peers.
            var onlineHandles = await GetVisibleOnlineHandlesAsync(userId);
            await Clients.Caller.SendAsync("OnlineUsers", onlineHandles);
        }

        await base.OnConnectedAsync();
    }

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        var userId = Context.User?.GetUserId() ?? 0;
        var guid = Context.User?.GetPublicGuid() ?? Guid.Empty;
        if (userId > 0 && guid != Guid.Empty && tracker.UserDisconnected(userId, Context.ConnectionId))
        {
            var handle = UrlTokenProtector.DerivePublicHandle(guid, config["UrlToken:Secret"]);
            var excluded = await GetBlockedConnectionIdsAsync(userId);
            await Clients.AllExcept(excluded).SendAsync("UserOffline", handle);
        }

        await base.OnDisconnectedAsync(exception);
    }

    private async Task<List<string>> GetBlockedConnectionIdsAsync(long userId)
    {
        var blockedIds = await db.Blocks.AsNoTracking()
            .Where(b => b.BlockerUserId == userId || b.BlockedUserId == userId)
            .Select(b => b.BlockerUserId == userId ? b.BlockedUserId : b.BlockerUserId)
            .ToListAsync();

        var excluded = new List<string> { Context.ConnectionId };
        foreach (var bid in blockedIds)
            excluded.AddRange(tracker.GetConnectionsForUser(bid));
        return excluded;
    }

    private async Task<IReadOnlyList<string>> GetVisibleOnlineHandlesAsync(long userId)
    {
        var onlineIds = tracker.GetOnlineUserIds();
        if (onlineIds.Count == 0) return [];

        var blockedIds = await db.Blocks.AsNoTracking()
            .Where(b => b.BlockerUserId == userId || b.BlockedUserId == userId)
            .Select(b => b.BlockerUserId == userId ? b.BlockedUserId : b.BlockerUserId)
            .ToHashSetAsync();

        var visibleIds = onlineIds.Where(id => id != userId && !blockedIds.Contains(id)).ToList();
        if (visibleIds.Count == 0) return [];

        var guids = await db.Users.AsNoTracking()
            .Where(u => visibleIds.Contains(u.Id))
            .Select(u => u.PublicGuid)
            .ToListAsync();

        var secret = config["UrlToken:Secret"];
        return guids.Select(g => UrlTokenProtector.DerivePublicHandle(g, secret)).ToList();
    }
}
