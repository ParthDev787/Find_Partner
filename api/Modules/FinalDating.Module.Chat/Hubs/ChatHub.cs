using FinalDating.Core.Auth;
using FinalDating.Core.Common;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.Configuration;

namespace FinalDating.Module.Chat.Hubs;

[Authorize]
public sealed class ChatHub(IConfiguration config) : Hub
{
    public override async Task OnConnectedAsync()
    {
        var userId = Context.User?.GetUserId() ?? 0;
        if (userId > 0)
            await Groups.AddToGroupAsync(Context.ConnectionId, $"user-{userId}");

        await base.OnConnectedAsync();
    }

    public async Task JoinConversation(string encryptedConversationId)
    {
        if (TryResolveGroupName(encryptedConversationId, out var groupName))
            await Groups.AddToGroupAsync(Context.ConnectionId, groupName);
    }

    public async Task LeaveConversation(string encryptedConversationId)
    {
        if (TryResolveGroupName(encryptedConversationId, out var groupName))
            await Groups.RemoveFromGroupAsync(Context.ConnectionId, groupName);
    }

    public async Task Typing(string encryptedConversationId, bool isTyping)
    {
        var username = Context.User?.Identity?.Name ?? "Partner";
        if (TryResolveGroupName(encryptedConversationId, out var groupName))
        {
            await Clients.OthersInGroup(groupName)
                .SendAsync("TypingState", new { encryptedConversationId, username, isTyping });
        }
    }

    private bool TryResolveGroupName(string encryptedConversationId, out string groupName)
    {
        groupName = string.Empty;
        if (string.IsNullOrWhiteSpace(encryptedConversationId)) return false;

        if (!UrlTokenProtector.TryDecryptGuid(encryptedConversationId, out var convGuid, config["UrlToken:Secret"]))
            return false;

        groupName = $"conv-{convGuid:N}";
        return true;
    }
}
