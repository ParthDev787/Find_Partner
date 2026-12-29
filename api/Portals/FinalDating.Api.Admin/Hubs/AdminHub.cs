using FinalDating.Core.Auth;
using FinalDating.Module.AccessControl.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;

namespace FinalDating.Api.Admin.Hubs;

[Authorize(Policy = ApiPolicies.ModeratorOrAdmin)]
public sealed class AdminHub(AdminAccessService accessService) : Hub
{
    private static int _connectedClients;

    public static int ConnectedClients => Volatile.Read(ref _connectedClients);

    public override async Task OnConnectedAsync()
    {
        Interlocked.Increment(ref _connectedClients);
        await Groups.AddToGroupAsync(Context.ConnectionId, "admins");

        var stats = await accessService.GetDashboardStatsAsync();
        if (stats.Success && stats.Data is not null)
        {
            await Clients.Caller.SendAsync("AdminDataChanged", new
            {
                stats = stats.Data,
                changedScopes = Array.Empty<string>(),
                timestampUtc = DateTime.UtcNow
            });
        }

        await base.OnConnectedAsync();
    }

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        var count = Interlocked.Decrement(ref _connectedClients);
        if (count < 0) Interlocked.Exchange(ref _connectedClients, 0);
        await base.OnDisconnectedAsync(exception);
    }
}
