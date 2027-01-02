using FinalDating.Core.ApiClient;
using FinalDating.Core.Auth;
using FinalDating.Core.DTOs;
using FinalDating.Data;
using FinalDating.Data.Entities;
using FinalDating.Shared.Services;
using FinalDating.Shared.SignalR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;

namespace FinalDating.Module.Matches.Services;

public sealed class MatchService(
    FinalDatingDbContext db,
    ITokenStore tokenStore,
    PresenceTracker presenceTracker,
    IRealtimeNotifier realtime,
    IConfiguration config) : FeatureServiceBase(tokenStore, config)
{
    public async Task<ApiResult<SwipeResultDto>> SwipeAsync(SwipeRequest request)
    {
        var session = await GetSessionAsync();
        if (session is null) return NoSession<SwipeResultDto>();

        if (!TryDecryptToken(request.TargetUserToken, out var targetGuid))
            return InvalidToken<SwipeResultDto>("Target profile token is invalid.");

        var targetUser = await db.Users.Include(u => u.Profile).FirstOrDefaultAsync(u => u.PublicGuid == targetGuid);
        if (targetUser is null || targetUser.Id == session.UserId)
            return ApiResult<SwipeResultDto>.Fail("InvalidTarget", "Target profile does not exist.");

        var isBlocked = await db.Blocks.AsNoTracking().AnyAsync(b =>
            (b.BlockerUserId == session.UserId && b.BlockedUserId == targetUser.Id) ||
            (b.BlockerUserId == targetUser.Id && b.BlockedUserId == session.UserId));
        if (isBlocked)
            return Forbidden<SwipeResultDto>("Interaction disabled because a block exists between users.");

        var isTargetAdmin = await (
            from ur in db.UserRoles
            join r in db.Roles on ur.RoleId equals r.Id
            where ur.UserId == targetUser.Id && r.Name == "Admin"
            select ur.UserId
        ).AnyAsync();
        if (isTargetAdmin)
            return ApiResult<SwipeResultDto>.Fail("InvalidTarget", "Target profile does not exist.");

        var rawAction = string.IsNullOrWhiteSpace(request.Action) ? "Like" : request.Action.Trim();
        var action = rawAction.ToLowerInvariant() switch
        {
            "like" => "Like",
            "superlike" => "SuperLike",
            "pass" => "Pass",
            _ => string.Empty
        };
        if (string.IsNullOrEmpty(action))
            return ApiResult<SwipeResultDto>.Fail("InvalidAction", "Swipe action must be Like, SuperLike, or Pass.");

        var isPass = action == "Pass";
        var isSuper = action == "SuperLike";

        if (!isPass)
        {
            var quotaError = await ValidateSwipeQuotaAsync(session.UserId, isSuper);
            if (quotaError is not null)
                return ApiResult<SwipeResultDto>.Fail("QuotaExceeded", quotaError);
        }

        var existingSwipe = await db.Swipes.FirstOrDefaultAsync(s => s.FromUserId == session.UserId && s.ToUserId == targetUser.Id);
        if (existingSwipe is not null) db.Swipes.Remove(existingSwipe);

        db.Swipes.Add(new SwipeAction { FromUserId = session.UserId, ToUserId = targetUser.Id, Action = action });

        if (isPass)
        {
            var pendingFromTarget = await db.MatchRequests.FirstOrDefaultAsync(
                r => r.SenderUserId == targetUser.Id && r.TargetUserId == session.UserId && r.Status == "Pending");
            if (pendingFromTarget is not null) pendingFromTarget.Status = "Rejected";

            await db.SaveChangesAsync();
            return ApiResult<SwipeResultDto>.Ok(new SwipeResultDto(false, false, null, null, null, "Passed."));
        }

        var reciprocal = await db.Swipes.AnyAsync(s =>
            s.FromUserId == targetUser.Id && s.ToUserId == session.UserId &&
            (s.Action == "Like" || s.Action == "SuperLike"));

        if (!reciprocal)
        {
            var req = await db.MatchRequests.FirstOrDefaultAsync(
                r => r.SenderUserId == session.UserId && r.TargetUserId == targetUser.Id);

            if (req is null)
            {
                req = new MatchRequest
                {
                    SenderUserId = session.UserId,
                    TargetUserId = targetUser.Id,
                    IsSuperLike = isSuper,
                    Status = "Pending"
                };
                db.MatchRequests.Add(req);
            }
            else
            {
                req.IsSuperLike = isSuper;
                req.Status = "Pending";
                req.CreatedAtUtc = DateTime.UtcNow;
            }

            var verb = isSuper ? "sent you a Super Like match request" : "wants to match with you";
            var notif = new MatchNotification
            {
                RecipientUserId = targetUser.Id,
                ActorUserId = session.UserId,
                RelatedRequestGuid = req.PublicGuid,
                Type = "MatchRequest",
                Title = isSuper ? "Super Like Match Request" : "New Match Request",
                Message = $"{session.FullName} {verb}."
            };
            db.MatchNotifications.Add(notif);
            await db.SaveChangesAsync();

            await realtime.NotifyUserAsync(targetUser.Id, "MatchRequestReceived", new
            {
                title = notif.Title,
                message = notif.Message
            });

            return ApiResult<SwipeResultDto>.Ok(
                new SwipeResultDto(false, true, null, null, EncryptToken(req.PublicGuid), $"Match request sent to {targetUser.FullName}."),
                "Match request sent.");
        }

        var incoming = await db.MatchRequests.FirstOrDefaultAsync(
            r => r.SenderUserId == targetUser.Id && r.TargetUserId == session.UserId && r.Status == "Pending");
        if (incoming is not null) incoming.Status = "Accepted";

        var (match, conv, newlyCreated) = await EnsureMatchAndConversationAsync(session.UserId, targetUser.Id, isSuper);

        if (newlyCreated)
        {
            var notif = new MatchNotification
            {
                RecipientUserId = targetUser.Id,
                ActorUserId = session.UserId,
                Type = "MatchAccepted",
                Title = "It's a Match!",
                Message = $"{session.FullName} matched with you! Start chatting now."
            };
            db.MatchNotifications.Add(notif);
            await db.SaveChangesAsync();

            await realtime.NotifyUserAsync(targetUser.Id, "MatchCreated", new
            {
                title = notif.Title,
                message = notif.Message,
                encryptedConversationId = EncryptToken(conv.PublicGuid)
            });
        }
        else
        {
            await db.SaveChangesAsync();
        }

        return ApiResult<SwipeResultDto>.Ok(new SwipeResultDto(
            true,
            false,
            EncryptToken(match.PublicGuid),
            EncryptToken(conv.PublicGuid),
            null,
            newlyCreated ? $"It's a Match with {targetUser.FullName}!" : "Already matched!"));
    }

    public async Task<ApiResult<IReadOnlyList<MatchItemDto>>> GetMatchesAsync()
    {
        var session = await GetSessionAsync();
        if (session is null) return NoSession<IReadOnlyList<MatchItemDto>>();

        var blockedIds = await db.Blocks.AsNoTracking()
            .Where(b => b.BlockerUserId == session.UserId || b.BlockedUserId == session.UserId)
            .Select(b => b.BlockerUserId == session.UserId ? b.BlockedUserId : b.BlockerUserId)
            .ToHashSetAsync();

        var matches = await db.Matches.AsNoTracking()
            .Where(m => m.UserAId == session.UserId || m.UserBId == session.UserId)
            .OrderByDescending(m => m.MatchedAtUtc)
            .ToListAsync();

        var partnerIds = matches
            .Select(m => m.UserAId == session.UserId ? m.UserBId : m.UserAId)
            .Where(id => !blockedIds.Contains(id))
            .Distinct()
            .ToList();
        var profiles = await db.Profiles.Include(p => p.User).AsNoTracking()
            .Where(p => partnerIds.Contains(p.UserId))
            .ToDictionaryAsync(p => p.UserId);

        var convs = await db.Conversations.AsNoTracking()
            .Where(c => c.UserAId == session.UserId || c.UserBId == session.UserId)
            .ToListAsync();

        var items = new List<MatchItemDto>();
        foreach (var m in matches)
        {
            var pid = m.UserAId == session.UserId ? m.UserBId : m.UserAId;
            if (!profiles.TryGetValue(pid, out var p)) continue;
            var conv = convs.FirstOrDefault(c => (c.UserAId == m.UserAId && c.UserBId == m.UserBId) || (c.UserAId == m.UserBId && c.UserBId == m.UserAId));
            if (conv is null) continue;

            items.Add(new MatchItemDto(
                EncryptToken(m.PublicGuid),
                EncryptToken(conv.PublicGuid),
                EncryptToken(p.User.PublicGuid),
                string.Empty,
                p.User.FullName,
                p.Age,
                p.City,
                p.AvatarUrl,
                m.IsSuperLike,
                presenceTracker.IsOnline(pid),
                m.MatchedAtUtc));
        }

        return ApiResult<IReadOnlyList<MatchItemDto>>.Ok(items);
    }

    public async Task<ApiResult<IReadOnlyList<DiscoveryCardDto>>> GetLikesAsync(string predicate)
    {
        var session = await GetSessionAsync();
        if (session is null) return NoSession<IReadOnlyList<DiscoveryCardDto>>();

        var pred = string.IsNullOrWhiteSpace(predicate) ? "i-like" : predicate.Trim().ToLowerInvariant();
        if (pred == "liked-me")
        {
            var now = DateTime.UtcNow;
            var planCode = await db.UserSubscriptions.AsNoTracking()
                .Where(s => s.UserId == session.UserId && s.Status == "Active" && (s.ExpiresAtUtc == null || s.ExpiresAtUtc > now))
                .Select(s => s.PlanCode)
                .FirstOrDefaultAsync() ?? "FREE";

            var canSee = await db.SubscriptionPlans.AsNoTracking()
                .Where(p => p.Code == planCode)
                .Select(p => p.SeeWhoLikedYou)
                .FirstOrDefaultAsync();

            if (!canSee && !session.IsAdmin)
                return Forbidden<IReadOnlyList<DiscoveryCardDto>>("Upgrade to Spark Gold to see everyone who liked you.");
        }

        var blockedIds = await db.Blocks.AsNoTracking()
            .Where(b => b.BlockerUserId == session.UserId || b.BlockedUserId == session.UserId)
            .Select(b => b.BlockerUserId == session.UserId ? b.BlockedUserId : b.BlockerUserId)
            .ToHashSetAsync();

        var iLiked = await db.Swipes.AsNoTracking()
            .Where(s => s.FromUserId == session.UserId && (s.Action == "Like" || s.Action == "SuperLike"))
            .Select(s => s.ToUserId)
            .ToHashSetAsync();

        var likedMe = await db.Swipes.AsNoTracking()
            .Where(s => s.ToUserId == session.UserId && (s.Action == "Like" || s.Action == "SuperLike"))
            .Select(s => s.FromUserId)
            .ToHashSetAsync();

        HashSet<long> targetIds = pred switch
        {
            "liked-me" => likedMe,
            "mutual" => iLiked.Intersect(likedMe).ToHashSet(),
            _ => iLiked
        };
        targetIds.ExceptWith(blockedIds);

        var profiles = await db.Profiles
            .Include(p => p.User)
            .Include(p => p.Photos)
            .AsNoTracking()
            .Where(p => targetIds.Contains(p.UserId))
            .ToListAsync();

        var cards = profiles.Select(p => new DiscoveryCardDto(
            EncryptToken(p.User.PublicGuid),
            string.Empty,
            p.User.FullName,
            p.Age,
            p.Gender,
            p.City,
            p.Occupation,
            p.LookingFor,
            p.Bio,
            0,
            p.IsVerified,
            presenceTracker.IsOnline(p.UserId),
            p.User.LastActiveUtc,
            p.AvatarUrl,
            p.Photos.Select(ph => ph.Url).ToList(),
            [],
            90,
            p.Country)).ToList();

        return ApiResult<IReadOnlyList<DiscoveryCardDto>>.Ok(cards);
    }

    public async Task<ApiResult<IReadOnlyList<MatchRequestItemDto>>> GetIncomingRequestsAsync()
    {
        var session = await GetSessionAsync();
        if (session is null) return NoSession<IReadOnlyList<MatchRequestItemDto>>();

        var blockedIds = await db.Blocks.AsNoTracking()
            .Where(b => b.BlockerUserId == session.UserId || b.BlockedUserId == session.UserId)
            .Select(b => b.BlockerUserId == session.UserId ? b.BlockedUserId : b.BlockerUserId)
            .ToHashSetAsync();

        var requests = await db.MatchRequests.AsNoTracking()
            .Where(r => r.TargetUserId == session.UserId && r.Status == "Pending" && !blockedIds.Contains(r.SenderUserId))
            .OrderByDescending(r => r.CreatedAtUtc)
            .ToListAsync();

        var senderIds = requests.Select(r => r.SenderUserId).Distinct().ToList();
        var profiles = await db.Profiles.Include(p => p.User).AsNoTracking()
            .Where(p => senderIds.Contains(p.UserId))
            .ToDictionaryAsync(p => p.UserId);

        var list = requests
            .Where(r => profiles.ContainsKey(r.SenderUserId))
            .Select(r =>
            {
                var p = profiles[r.SenderUserId];
                return new MatchRequestItemDto(
                    EncryptToken(r.PublicGuid),
                    EncryptToken(p.User.PublicGuid),
                    string.Empty,
                    p.User.FullName,
                    p.Age,
                    p.City,
                    p.AvatarUrl,
                    r.IsSuperLike,
                    r.Status,
                    r.CreatedAtUtc);
            }).ToList();

        return ApiResult<IReadOnlyList<MatchRequestItemDto>>.Ok(list);
    }

    public async Task<ApiResult<SwipeResultDto>> RespondToRequestAsync(string requestToken, bool accept)
    {
        var session = await GetSessionAsync();
        if (session is null) return NoSession<SwipeResultDto>();

        if (!TryDecryptToken(requestToken, out var reqGuid))
            return InvalidToken<SwipeResultDto>();

        var req = await db.MatchRequests.FirstOrDefaultAsync(r => r.PublicGuid == reqGuid && r.TargetUserId == session.UserId);
        if (req is null)
            return ApiResult<SwipeResultDto>.Fail("RequestNotFound", "Match request not found.");

        if (accept)
        {
            var isBlocked = await db.Blocks.AsNoTracking().AnyAsync(b =>
                (b.BlockerUserId == session.UserId && b.BlockedUserId == req.SenderUserId) ||
                (b.BlockerUserId == req.SenderUserId && b.BlockedUserId == session.UserId));
            if (isBlocked)
                return Forbidden<SwipeResultDto>("Cannot accept request because a block exists between users.");
        }

        req.Status = accept ? "Accepted" : "Rejected";

        if (!accept)
        {
            await db.SaveChangesAsync();
            return ApiResult<SwipeResultDto>.Ok(new SwipeResultDto(false, false, null, null, null, "Request declined."));
        }

        var existingSwipe = await db.Swipes.FirstOrDefaultAsync(s => s.FromUserId == session.UserId && s.ToUserId == req.SenderUserId);
        if (existingSwipe is null)
            db.Swipes.Add(new SwipeAction { FromUserId = session.UserId, ToUserId = req.SenderUserId, Action = "Like" });

        var (match, conv, _) = await EnsureMatchAndConversationAsync(req.SenderUserId, session.UserId, req.IsSuperLike);
        await db.SaveChangesAsync();

        await realtime.NotifyUserAsync(req.SenderUserId, "MatchCreated", new
        {
            title = "Match Request Accepted!",
            message = $"{session.FullName} accepted your match request.",
            encryptedConversationId = EncryptToken(conv.PublicGuid)
        });

        return ApiResult<SwipeResultDto>.Ok(new SwipeResultDto(
            true, false, EncryptToken(match.PublicGuid), EncryptToken(conv.PublicGuid), EncryptToken(req.PublicGuid),
            "Match request accepted!"));
    }

    public async Task<ApiResult<bool>> UnmatchAsync(string matchToken)
    {
        var session = await GetSessionAsync();
        if (session is null) return NoSession<bool>();

        if (!TryDecryptToken(matchToken, out var guid))
            return InvalidToken<bool>();

        var match = await db.Matches.FirstOrDefaultAsync(m =>
            m.PublicGuid == guid && (m.UserAId == session.UserId || m.UserBId == session.UserId));
        if (match is null)
            return ApiResult<bool>.Fail("MatchNotFound", "Match not found.");

        db.Matches.Remove(match);
        await db.SaveChangesAsync();
        return ApiResult<bool>.Ok(true, "Unmatched successfully.");
    }

    public async Task<ApiResult<IReadOnlyList<MatchNotificationDto>>> GetNotificationsAsync()
    {
        var session = await GetSessionAsync();
        if (session is null) return NoSession<IReadOnlyList<MatchNotificationDto>>();

        var rows = await db.MatchNotifications.AsNoTracking()
            .Where(n => n.RecipientUserId == session.UserId)
            .OrderByDescending(n => n.CreatedAtUtc)
            .Take(50)
            .ToListAsync();

        var items = rows
            .Select(n => new MatchNotificationDto(
                EncryptToken(n.PublicGuid),
                n.Type,
                n.Title,
                n.Message,
                n.IsRead,
                n.CreatedAtUtc))
            .ToList();

        return ApiResult<IReadOnlyList<MatchNotificationDto>>.Ok(items);
    }

    public async Task<ApiResult<bool>> MarkNotificationReadAsync(string notificationToken)
    {
        var session = await GetSessionAsync();
        if (session is null) return NoSession<bool>();

        if (!TryDecryptToken(notificationToken, out var guid))
            return InvalidToken<bool>();

        await db.MatchNotifications
            .Where(n => n.RecipientUserId == session.UserId && n.PublicGuid == guid)
            .ExecuteUpdateAsync(s => s.SetProperty(n => n.IsRead, true));

        return ApiResult<bool>.Ok(true);
    }

    public async Task<ApiResult<bool>> MarkAllNotificationsReadAsync()
    {
        var session = await GetSessionAsync();
        if (session is null) return NoSession<bool>();

        await db.MatchNotifications
            .Where(n => n.RecipientUserId == session.UserId && !n.IsRead)
            .ExecuteUpdateAsync(s => s.SetProperty(n => n.IsRead, true));

        return ApiResult<bool>.Ok(true);
    }

    public async Task<ApiResult<bool>> ClearNotificationsAsync()
    {
        var session = await GetSessionAsync();
        if (session is null) return NoSession<bool>();

        await db.MatchNotifications
            .Where(n => n.RecipientUserId == session.UserId)
            .ExecuteDeleteAsync();

        return ApiResult<bool>.Ok(true, "Notifications cleared.");
    }

    private async Task<string?> ValidateSwipeQuotaAsync(long userId, bool isSuperLike)
    {
        var now = DateTime.UtcNow;
        var planCode = await db.UserSubscriptions.AsNoTracking()
            .Where(s => s.UserId == userId && s.Status == "Active" && (s.ExpiresAtUtc == null || s.ExpiresAtUtc > now))
            .Select(s => s.PlanCode)
            .FirstOrDefaultAsync() ?? "FREE";

        var plan = await db.SubscriptionPlans.AsNoTracking().FirstOrDefaultAsync(p => p.Code == planCode);
        if (plan is null) return null;

        var todayStart = DateTime.UtcNow.Date;
        var dailyLikes = await db.Swipes.CountAsync(s =>
            s.FromUserId == userId && s.Action != "Pass" && s.CreatedAtUtc >= todayStart);

        if (dailyLikes >= plan.DailyLikesLimit)
            return $"Daily swipe limit ({plan.DailyLikesLimit}) reached for your {plan.Name} plan.";

        if (isSuperLike)
        {
            var weekStart = DateTime.UtcNow.AddDays(-7);
            var weeklySupers = await db.Swipes.CountAsync(s =>
                s.FromUserId == userId && s.Action == "SuperLike" && s.CreatedAtUtc >= weekStart);

            if (weeklySupers >= plan.SuperLikesPerWeek)
                return $"Weekly Super Like limit ({plan.SuperLikesPerWeek}) reached for your {plan.Name} plan.";
        }

        return null;
    }

    private async Task<(UserMatch Match, Conversation Conversation, bool NewlyCreated)> EnsureMatchAndConversationAsync(
        long user1, long user2, bool isSuperLike)
    {
        var a = Math.Min(user1, user2);
        var b = Math.Max(user1, user2);

        var match = await db.Matches.FirstOrDefaultAsync(m => m.UserAId == a && m.UserBId == b);
        var newlyCreated = false;
        if (match is null)
        {
            match = new UserMatch { UserAId = a, UserBId = b, IsSuperLike = isSuperLike };
            db.Matches.Add(match);
            newlyCreated = true;
        }

        var conv = await db.Conversations.FirstOrDefaultAsync(c => c.UserAId == a && c.UserBId == b);
        if (conv is null)
        {
            conv = new Conversation { UserAId = a, UserBId = b, LastActivityUtc = DateTime.UtcNow };
            db.Conversations.Add(conv);
        }

        await db.SaveChangesAsync();
        return (match, conv, newlyCreated);
    }
}
