using FinalDating.Core.Auth;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;

namespace FinalDating.Module.Chat.Hubs;

[Authorize]
public sealed class ChatHub : Hub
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
        if (!string.IsNullOrWhiteSpace(encryptedConversationId))
            await Groups.AddToGroupAsync(Context.ConnectionId, $"conv-{encryptedConversationId}");
    }

    public async Task LeaveConversation(string encryptedConversationId)
    {
        if (!string.IsNullOrWhiteSpace(encryptedConversationId))
            await Groups.RemoveFromGroupAsync(Context.ConnectionId, $"conv-{encryptedConversationId}");
    }

    public async Task Typing(string encryptedConversationId, bool isTyping)
    {
        var username = Context.User?.Identity?.Name ?? "Partner";
        if (!string.IsNullOrWhiteSpace(encryptedConversationId))
        {
            await Clients.OthersInGroup($"conv-{encryptedConversationId}")
                .SendAsync("TypingState", new { encryptedConversationId, username, isTyping });
        }
    }
}
