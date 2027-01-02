using FinalDating.Core.Auth;
using FinalDating.Core.Common;
using FinalDating.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;

namespace FinalDating.Module.Chat.Hubs;

[Authorize]
public sealed class ChatHub(
    FinalDatingDbContext db,
    IApiAccessControlService accessControl,
    IConfiguration config) : Hub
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
        var groupName = await AuthorizeConversationGroupAsync(encryptedConversationId, "chat.view");
        if (groupName is not null)
            await Groups.AddToGroupAsync(Context.ConnectionId, groupName);
    }

    public async Task LeaveConversation(string encryptedConversationId)
    {
        var groupName = await AuthorizeConversationGroupAsync(encryptedConversationId, "chat.view");
        if (groupName is not null)
            await Groups.RemoveFromGroupAsync(Context.ConnectionId, groupName);
    }

    public async Task Typing(string encryptedConversationId, bool isTyping)
    {
        var groupName = await AuthorizeConversationGroupAsync(encryptedConversationId, "chat.send");
        if (groupName is null) return;

        var guid = Context.User?.GetPublicGuid() ?? Guid.Empty;
        if (guid == Guid.Empty) return;

        // Emit opaque public handle instead of private login username.
        var handle = UrlTokenProtector.DerivePublicHandle(guid, config["UrlToken:Secret"]);
        await Clients.OthersInGroup(groupName)
            .SendAsync("TypingState", new { encryptedConversationId, username = handle, isTyping });
    }

    private async Task<string?> AuthorizeConversationGroupAsync(string encryptedConversationId, string requiredPermission)
    {
        if (string.IsNullOrWhiteSpace(encryptedConversationId)) return null;

        var userId = Context.User?.GetUserId() ?? 0;
        if (userId <= 0) return null;

        if (!await accessControl.IsPortalAllowedAsync(requiredPermission, accessControl.CurrentPortal) ||
            !await accessControl.IsUserAllowedAsync(userId, requiredPermission))
        {
            return null;
        }

        if (!UrlTokenProtector.TryDecryptGuid(encryptedConversationId, out var convGuid, config["UrlToken:Secret"]))
            return null;

        var conv = await db.Conversations.AsNoTracking()
            .FirstOrDefaultAsync(c => c.PublicGuid == convGuid && (c.UserAId == userId || c.UserBId == userId));
        if (conv is null) return null;

        var otherUserId = conv.UserAId == userId ? conv.UserBId : conv.UserAId;
        var blocked = await db.Blocks.AsNoTracking().AnyAsync(b =>
            (b.BlockerUserId == userId && b.BlockedUserId == otherUserId) ||
            (b.BlockerUserId == otherUserId && b.BlockedUserId == userId));
        if (blocked) return null;

        return $"conv-{convGuid:N}";
    }
}
