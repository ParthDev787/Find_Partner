using FinalDating.Core.ApiClient;
using FinalDating.Core.Auth;
using FinalDating.Core.DTOs;
using FinalDating.Data;
using FinalDating.Data.Entities;
using FinalDating.Module.Chat.Hubs;
using FinalDating.Shared.Services;
using FinalDating.Shared.SignalR;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;

namespace FinalDating.Module.Chat.Services;

public sealed class ChatService(
    FinalDatingDbContext db,
    ITokenStore tokenStore,
    PresenceTracker presenceTracker,
    IHubContext<ChatHub> chatHub,
    IRealtimeNotifier realtime,
    IConfiguration config) : FeatureServiceBase(tokenStore, config)
{
    public async Task<ApiResult<IReadOnlyList<ConversationSummaryDto>>> GetConversationsAsync()
    {
        var session = await GetSessionAsync();
        if (session is null) return NoSession<IReadOnlyList<ConversationSummaryDto>>();

        var blockedIds = await db.Blocks.AsNoTracking()
            .Where(b => b.BlockerUserId == session.UserId || b.BlockedUserId == session.UserId)
            .Select(b => b.BlockerUserId == session.UserId ? b.BlockedUserId : b.BlockerUserId)
            .ToHashSetAsync();

        var convs = await db.Conversations.AsNoTracking()
            .Where(c => c.UserAId == session.UserId || c.UserBId == session.UserId)
            .OrderByDescending(c => c.LastActivityUtc)
            .ToListAsync();

        var partnerIds = convs
            .Select(c => c.UserAId == session.UserId ? c.UserBId : c.UserAId)
            .Where(id => !blockedIds.Contains(id))
            .Distinct()
            .ToList();

        var profiles = await db.Profiles.Include(p => p.User).AsNoTracking()
            .Where(p => partnerIds.Contains(p.UserId))
            .ToDictionaryAsync(p => p.UserId);

        var convIds = convs.Select(c => c.Id).ToList();
        var latestByConv = await db.ChatMessages.AsNoTracking()
            .Where(m => convIds.Contains(m.ConversationId))
            .GroupBy(m => m.ConversationId)
            .Select(g => g.OrderByDescending(m => m.SentAtUtc).ThenByDescending(m => m.Id).First())
            .ToDictionaryAsync(m => m.ConversationId);

        var unreadCounts = await db.ChatMessages.AsNoTracking()
            .Where(m => convIds.Contains(m.ConversationId) && m.RecipientUserId == session.UserId && !m.IsRead)
            .GroupBy(m => m.ConversationId)
            .Select(g => new { ConversationId = g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.ConversationId, x => x.Count);

        var result = new List<ConversationSummaryDto>();
        foreach (var conv in convs)
        {
            var partnerId = conv.UserAId == session.UserId ? conv.UserBId : conv.UserAId;
            if (!profiles.TryGetValue(partnerId, out var partner)) continue;

            latestByConv.TryGetValue(conv.Id, out var last);
            unreadCounts.TryGetValue(conv.Id, out var unread);

            var preview = last is null
                ? "Say hi to your match!"
                : last.IsEncrypted ? "🔒 Encrypted message" : last.Body;

            result.Add(new ConversationSummaryDto(
                EncryptToken(conv.PublicGuid),
                EncryptToken(partner.User.PublicGuid),
                DeriveHandle(partner.User.PublicGuid),
                partner.User.FullName,
                partner.AvatarUrl,
                presenceTracker.IsOnline(partnerId),
                preview,
                last?.IsEncrypted ?? false,
                conv.LastActivityUtc,
                unread));
        }

        return ApiResult<IReadOnlyList<ConversationSummaryDto>>.Ok(result);
    }

    public async Task<ApiResult<PagedResult<ChatMessageDto>>> GetMessagesAsync(string convToken, int page = 1, int pageSize = 50)
    {
        var session = await GetSessionAsync();
        if (session is null) return NoSession<PagedResult<ChatMessageDto>>();

        if (!TryDecryptToken(convToken, out var convGuid))
            return InvalidToken<PagedResult<ChatMessageDto>>();

        var conv = await db.Conversations.FirstOrDefaultAsync(c =>
            c.PublicGuid == convGuid && (c.UserAId == session.UserId || c.UserBId == session.UserId));
        if (conv is null)
            return ApiResult<PagedResult<ChatMessageDto>>.Fail("ConversationNotFound", "Conversation not found.");

        var otherUserId = conv.UserAId == session.UserId ? conv.UserBId : conv.UserAId;
        var blocked = await db.Blocks.AsNoTracking().AnyAsync(b =>
            (b.BlockerUserId == session.UserId && b.BlockedUserId == otherUserId) ||
            (b.BlockerUserId == otherUserId && b.BlockedUserId == session.UserId));
        if (blocked)
            return Forbidden<PagedResult<ChatMessageDto>>("Conversation unavailable because a block exists between users.");

        await MarkConversationReadInternalAsync(conv, session.UserId, convToken);

        var total = await db.ChatMessages.CountAsync(m => m.ConversationId == conv.Id);
        var safeSize = Math.Clamp(pageSize, 1, 100);
        var safePage = Math.Max(1, page);

        var pageItems = await db.ChatMessages.AsNoTracking()
            .Where(m => m.ConversationId == conv.Id)
            .OrderByDescending(m => m.SentAtUtc)
            .ThenByDescending(m => m.Id)
            .Skip((safePage - 1) * safeSize)
            .Take(safeSize)
            .ToListAsync();

        pageItems.Reverse();

        var senderIds = pageItems.Select(m => m.SenderUserId).Distinct().ToList();
        var users = await db.Users.AsNoTracking()
            .Where(u => senderIds.Contains(u.Id))
            .ToDictionaryAsync(u => u.Id);

        var dtos = pageItems.Select(m =>
        {
            users.TryGetValue(m.SenderUserId, out var u);
            return ToDto(m, conv.PublicGuid, u?.PublicGuid ?? Guid.Empty, u?.UserName ?? string.Empty, u?.FullName ?? string.Empty, session.UserId);
        }).ToList();

        return ApiResult<PagedResult<ChatMessageDto>>.Ok(new PagedResult<ChatMessageDto>
        {
            Items = dtos,
            TotalCount = total,
            Page = safePage,
            PageSize = safeSize
        });
    }

    public async Task<ApiResult<ChatMessageDto>> SendMessageAsync(string convToken, SendMessageRequest request)
    {
        var session = await GetSessionAsync();
        if (session is null) return NoSession<ChatMessageDto>();

        if (!TryDecryptToken(convToken, out var convGuid))
            return InvalidToken<ChatMessageDto>();

        if (!request.IsEncrypted && string.IsNullOrWhiteSpace(request.Body))
            return ApiResult<ChatMessageDto>.Fail("EmptyMessage", "Message cannot be empty.");

        if (request.IsEncrypted && (string.IsNullOrWhiteSpace(request.Ciphertext) || string.IsNullOrWhiteSpace(request.Iv) || string.IsNullOrWhiteSpace(request.Mac)))
            return ApiResult<ChatMessageDto>.Fail("InvalidCipherPayload", "Encrypted payload requires ciphertext, iv, and mac.");

        var conv = await db.Conversations.FirstOrDefaultAsync(c =>
            c.PublicGuid == convGuid && (c.UserAId == session.UserId || c.UserBId == session.UserId));
        if (conv is null)
            return ApiResult<ChatMessageDto>.Fail("ConversationNotFound", "Conversation not found.");

        var recipientId = conv.UserAId == session.UserId ? conv.UserBId : conv.UserAId;
        var blocked = await db.Blocks.AnyAsync(b =>
            (b.BlockerUserId == session.UserId && b.BlockedUserId == recipientId) ||
            (b.BlockerUserId == recipientId && b.BlockedUserId == session.UserId));
        if (blocked)
            return Forbidden<ChatMessageDto>("Messaging is disabled because a block exists between users.");

        var msg = new ChatMessage
        {
            ConversationId = conv.Id,
            SenderUserId = session.UserId,
            RecipientUserId = recipientId,
            Body = request.IsEncrypted ? "[Encrypted Message]" : request.Body.Trim(),
            IsEncrypted = request.IsEncrypted,
            Ciphertext = request.Ciphertext,
            Iv = request.Iv,
            Mac = request.Mac,
            EphemeralPublicKey = request.EphemeralPublicKey,
            Sequence = request.Sequence,
            SentAtUtc = DateTime.UtcNow
        };

        db.ChatMessages.Add(msg);
        conv.LastActivityUtc = msg.SentAtUtc;
        await db.SaveChangesAsync();

        var senderDto = ToDto(msg, conv.PublicGuid, session.PublicGuid, session.Username, session.FullName, session.UserId);
        var recipientDto = ToDto(msg, conv.PublicGuid, session.PublicGuid, session.Username, session.FullName, recipientId);

        // Send directly to the recipient's personal user group so:
        // 1) Sender never receives an inverted duplicate copy (isOwnMessage=false) of their own message.
        // 2) Recipient always gets real-time delivery even across different random-nonce conversation tokens.
        await chatHub.Clients.Group($"user-{recipientId}").SendAsync("ReceiveMessage", recipientDto);
        await realtime.NotifyUserAsync(recipientId, "NewMessageNotification", new
        {
            encryptedConversationId = convToken,
            senderUsername = DeriveHandle(session.PublicGuid),
            senderName = session.FullName,
            preview = msg.IsEncrypted ? "🔒 Encrypted message" : msg.Body
        });

        return ApiResult<ChatMessageDto>.Ok(senderDto);
    }

    public async Task<ApiResult<bool>> MarkReadAsync(string convToken)
    {
        var session = await GetSessionAsync();
        if (session is null) return NoSession<bool>();

        if (!TryDecryptToken(convToken, out var convGuid))
            return InvalidToken<bool>();

        var conv = await db.Conversations.FirstOrDefaultAsync(c =>
            c.PublicGuid == convGuid && (c.UserAId == session.UserId || c.UserBId == session.UserId));
        if (conv is null) return ApiResult<bool>.Fail("ConversationNotFound", "Conversation not found.");

        var otherUserId = conv.UserAId == session.UserId ? conv.UserBId : conv.UserAId;
        var blocked = await db.Blocks.AsNoTracking().AnyAsync(b =>
            (b.BlockerUserId == session.UserId && b.BlockedUserId == otherUserId) ||
            (b.BlockerUserId == otherUserId && b.BlockedUserId == session.UserId));
        if (blocked)
            return Forbidden<bool>("Conversation unavailable because a block exists between users.");

        await MarkConversationReadInternalAsync(conv, session.UserId, convToken);
        return ApiResult<bool>.Ok(true);
    }

    public async Task<ApiResult<UserPublicKeyDto>> PublishPublicKeyAsync(PublicKeyUploadRequest request)
    {
        var session = await GetSessionAsync();
        if (session is null) return NoSession<UserPublicKeyDto>();

        if (!IsValidPublicEcdhJwk(request.PublicKeyJwk))
            return ApiResult<UserPublicKeyDto>.Fail("InvalidKey", "PublicKeyJwk must be a valid EC P-256 public key without private key fields.");

        var keyEntity = await db.UserPublicKeys.FirstOrDefaultAsync(k => k.UserId == session.UserId);
        if (keyEntity is null)
        {
            keyEntity = new UserPublicKey { UserId = session.UserId };
            db.UserPublicKeys.Add(keyEntity);
        }

        keyEntity.PublicKeyJwk = request.PublicKeyJwk;
        keyEntity.UpdatedAtUtc = DateTime.UtcNow;
        await db.SaveChangesAsync();

        return ApiResult<UserPublicKeyDto>.Ok(new UserPublicKeyDto(
            EncryptToken(session.PublicGuid), DeriveHandle(session.PublicGuid), keyEntity.PublicKeyJwk, keyEntity.UpdatedAtUtc));
    }

    public async Task<ApiResult<UserPublicKeyDto>> GetPublicKeyByUserTokenAsync(string userToken)
    {
        var session = await GetSessionAsync();
        if (session is null) return NoSession<UserPublicKeyDto>();

        if (!TryDecryptToken(userToken, out var guid))
            return InvalidToken<UserPublicKeyDto>();

        var keyEntity = await db.UserPublicKeys.Include(k => k.User).AsNoTracking()
            .FirstOrDefaultAsync(k => k.User.PublicGuid == guid);

        if (keyEntity is null)
            return ApiResult<UserPublicKeyDto>.Fail("KeyNotFound", "User has not published an E2EE public key yet.");

        return ApiResult<UserPublicKeyDto>.Ok(new UserPublicKeyDto(
            EncryptToken(keyEntity.User.PublicGuid),
            DeriveHandle(keyEntity.User.PublicGuid),
            keyEntity.PublicKeyJwk,
            keyEntity.UpdatedAtUtc));
    }

    private async Task MarkConversationReadInternalAsync(Conversation conv, long readerUserId, string convToken)
    {
        var now = DateTime.UtcNow;
        var updated = await db.ChatMessages
            .Where(m => m.ConversationId == conv.Id && m.RecipientUserId == readerUserId && !m.IsRead)
            .ExecuteUpdateAsync(s => s
                .SetProperty(m => m.IsRead, true)
                .SetProperty(m => m.ReadAtUtc, now));

        if (updated > 0)
        {
            var otherUserId = conv.UserAId == readerUserId ? conv.UserBId : conv.UserAId;
            var readerGuid = await db.Users.AsNoTracking()
                .Where(u => u.Id == readerUserId)
                .Select(u => u.PublicGuid)
                .FirstOrDefaultAsync();

            await chatHub.Clients.Group($"user-{otherUserId}").SendAsync("MessagesRead", new
            {
                encryptedConversationId = convToken,
                readerUsername = readerGuid == Guid.Empty ? string.Empty : DeriveHandle(readerGuid),
                readAtUtc = now
            });
        }
    }

    private ChatMessageDto ToDto(
        ChatMessage m,
        Guid convGuid,
        Guid senderGuid,
        string senderUsername,
        string senderName,
        long viewerUserId) => new(
            EncryptToken(m.PublicGuid),
            EncryptToken(convGuid),
            EncryptToken(senderGuid),
            senderGuid == Guid.Empty ? string.Empty : DeriveHandle(senderGuid),
            senderName,
            m.SenderUserId == viewerUserId,
            m.IsEncrypted,
            m.Body,
            m.Ciphertext,
            m.Iv,
            m.Mac,
            m.EphemeralPublicKey,
            m.Sequence,
            m.IsRead,
            m.ReadAtUtc,
            m.SentAtUtc);

    private static bool IsValidPublicEcdhJwk(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw) || raw.Length > 4096) return false;
        try
        {
            using var doc = System.Text.Json.JsonDocument.Parse(raw);
            var root = doc.RootElement;
            if (root.ValueKind != System.Text.Json.JsonValueKind.Object) return false;
            // Reject any JWK containing private key component 'd'.
            if (root.TryGetProperty("d", out _)) return false;
            if (!root.TryGetProperty("kty", out var kty) || kty.GetString() != "EC") return false;
            if (!root.TryGetProperty("crv", out var crv) || crv.GetString() != "P-256") return false;
            if (!root.TryGetProperty("x", out var x) || string.IsNullOrWhiteSpace(x.GetString())) return false;
            if (!root.TryGetProperty("y", out var y) || string.IsNullOrWhiteSpace(y.GetString())) return false;
            return true;
        }
        catch
        {
            return false;
        }
    }
}
