using System.Text.Json;
using FinalDating.Core.Modules;
using FinalDating.Data.Entities;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace FinalDating.Data;

public static class DbSeeder
{
    public static readonly string[] DefaultMemberPermissions =
    [
        "profiles.view", "profiles.edit", "discovery.view", "matches.view", "matches.swipe",
        "chat.view", "chat.send", "subscriptions.view", "subscriptions.manage",
        "safety.view", "safety.report", "feedback.view", "feedback.submit"
    ];

    public static readonly string[] DefaultModeratorPermissions =
    [
        .. DefaultMemberPermissions,
        "admin.dashboard",
        "safety.moderate",
        "feedback.moderate"
    ];

    public static readonly string[] DefaultAdminPermissions =
    [
        .. DefaultModeratorPermissions,
        "admin.permissions"
    ];

    public static async Task SeedAsync(
        FinalDatingDbContext db,
        UserManager<AppUser> userManager,
        RoleManager<AppRole> roleManager,
        ModuleRegistry registry,
        bool seedDemoUsers = true,
        string? adminPasswordOverride = null,
        string? demoPasswordOverride = null)
    {
        await SeedRolesAsync(roleManager);
        await SeedPermissionsAsync(db, registry);
        await SeedSubscriptionPlansAsync(db);
        await SeedFeatureFlagsAsync(db);
        if (seedDemoUsers)
            await SeedUsersAndSocialGraphAsync(db, userManager, adminPasswordOverride, demoPasswordOverride);
    }

    private static async Task SeedFeatureFlagsAsync(FinalDatingDbContext db)
    {
        var defaults = new[]
        {
            new FeatureFlag
            {
                Key = "nearby_map",
                Name = "Nearby Radar Map",
                Description = "Interactive radius radar map showing nearby members around you.",
                Stage = "Alpha",
                UpdatedBy = "system"
            },
            new FeatureFlag
            {
                Key = "live_cams",
                Name = "Live Cams & Video Lounge",
                Description = "Online verified members lounge for upcoming WebRTC video dates.",
                Stage = "Beta",
                UpdatedBy = "system"
            }
        };

        foreach (var flag in defaults)
        {
            if (!await db.FeatureFlags.AnyAsync(f => f.Key == flag.Key))
                db.FeatureFlags.Add(flag);
        }

        await db.SaveChangesAsync();
    }

    private static async Task SeedRolesAsync(RoleManager<AppRole> roleManager)
    {
        foreach (var role in new[] { "Admin", "Moderator", "Member" })
        {
            if (!await roleManager.RoleExistsAsync(role))
                await roleManager.CreateAsync(new AppRole(role));
        }
    }

    private static async Task SeedPermissionsAsync(FinalDatingDbContext db, ModuleRegistry registry)
    {
        foreach (var perm in registry.GetAllPermissions())
        {
            if (!await db.PortalPermissionRules.AnyAsync(p => p.PermissionCode == perm.Code))
            {
                db.PortalPermissionRules.Add(new PortalPermissionRule
                {
                    PermissionCode = perm.Code,
                    ModuleCode = perm.Code.Split('.')[0],
                    Description = perm.Description,
                    WebsiteAllowed = perm.DefaultPortals.Contains(PortalType.Website),
                    AppAllowed = perm.DefaultPortals.Contains(PortalType.App),
                    AdminAllowed = perm.DefaultPortals.Contains(PortalType.Admin)
                });
            }
        }

        await EnsureRolePermsAsync(db, "Member", DefaultMemberPermissions);
        await EnsureRolePermsAsync(db, "Moderator", DefaultModeratorPermissions);
        await EnsureRolePermsAsync(db, "Admin", DefaultAdminPermissions);

        await db.SaveChangesAsync();

        // Clean up retired admin photo moderation rule (concurrency-safe atomic delete)
        await db.PortalPermissionRules.Where(p => p.PermissionCode == "photos.moderate").ExecuteDeleteAsync();
        await db.RolePermissionRules.Where(r => r.PermissionCode == "photos.moderate").ExecuteDeleteAsync();
    }

    private static async Task EnsureRolePermsAsync(FinalDatingDbContext db, string role, IEnumerable<string> codes)
    {
        var existing = await db.RolePermissionRules
            .Where(r => r.RoleName == role)
            .Select(r => r.PermissionCode)
            .ToListAsync();

        foreach (var code in codes.Except(existing, StringComparer.OrdinalIgnoreCase))
        {
            db.RolePermissionRules.Add(new RolePermissionRule { RoleName = role, PermissionCode = code });
        }
    }

    private static async Task SeedSubscriptionPlansAsync(FinalDatingDbContext db)
    {
        if (await db.SubscriptionPlans.AnyAsync()) return;

        db.SubscriptionPlans.AddRange(
            new SubscriptionPlan
            {
                Code = "FREE",
                Name = "Spark Free",
                MonthlyPrice = 0,
                DailyLikesLimit = 25,
                SuperLikesPerWeek = 1,
                SeeWhoLikedYou = false,
                FeaturesJson = JsonSerializer.Serialize(new[]
                {
                    "1 profile photo upload",
                    "25 daily swipes",
                    "1 Super Like per week",
                    "E2EE real-time SignalR chat",
                    "Verified Safety Center reporting"
                })
            },
            new SubscriptionPlan
            {
                Code = "PLUS",
                Name = "Spark Plus",
                MonthlyPrice = 9.99m,
                DailyLikesLimit = 100,
                SuperLikesPerWeek = 5,
                SeeWhoLikedYou = false,
                FeaturesJson = JsonSerializer.Serialize(new[]
                {
                    "Up to 3 profile photo uploads",
                    "100 daily swipes",
                    "5 Super Likes per week",
                    "Extended distance & interest filters",
                    "Priority discovery visibility"
                })
            },
            new SubscriptionPlan
            {
                Code = "GOLD",
                Name = "Spark Gold",
                MonthlyPrice = 19.99m,
                DailyLikesLimit = 1000,
                SuperLikesPerWeek = 25,
                SeeWhoLikedYou = true,
                FeaturesJson = JsonSerializer.Serialize(new[]
                {
                    "Up to 5 profile photo uploads",
                    "Unlimited daily swipes",
                    "25 Super Likes per week",
                    "See Who Liked You unlocked",
                    "Priority match alerts & read receipts"
                })
            });

        await db.SaveChangesAsync();
    }

    private static async Task SeedUsersAndSocialGraphAsync(
        FinalDatingDbContext db,
        UserManager<AppUser> userManager,
        string? adminPasswordOverride = null,
        string? demoPasswordOverride = null)
    {
        if (await db.Users.AnyAsync()) return;

        var demoPassword = string.IsNullOrWhiteSpace(demoPasswordOverride) ? "Demo@123" : demoPasswordOverride;
        var adminPassword = string.IsNullOrWhiteSpace(adminPasswordOverride) ? "Admin@123" : adminPasswordOverride;

        var alex = await CreateUserAsync(userManager, db,
            "alex", "alex@finaldating.local", demoPassword, "Alex Rivera", ["Member"],
            27, "Male", "Female", "Long-term relationship", "Mumbai", "Product Designer",
            "Coffee lover, weekend hiker, and design geek looking for genuine connections.",
            ["Travel", "Coffee", "Hiking", "Photography", "Music"],
            "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=600",
            19.0760, 72.8777, isVerified: true, planCode: "GOLD");

        await CreateUserAsync(userManager, db,
            "admin", "admin@finaldating.local", adminPassword, "Platform Admin", ["Admin", "Moderator"],
            31, "Other", "Everyone", "Platform Administration", "Mumbai", "Trust & Safety Lead",
            "Platform administrator overseeing safety, moderation, and role access.",
            ["Safety", "Community"],
            "https://images.unsplash.com/photo-1560250097-0b93528c311a?w=600",
            19.0760, 72.8777, isVerified: true, planCode: "GOLD");

        var maya = await CreateUserAsync(userManager, db,
            "maya_sharma", "maya@finaldating.local", demoPassword, "Maya Sharma", ["Member"],
            25, "Female", "Male", "Long-term relationship", "Mumbai", "UX Researcher",
            "Sunset chaser, indie playlists, and always down for filter coffee & street food.",
            ["Coffee", "Music", "Art", "Travel", "Books"],
            "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=600",
            19.0896, 72.8656, isVerified: true);

        await CreateUserAsync(userManager, db,
            "priya_nair", "priya@finaldating.local", demoPassword, "Priya Nair", ["Member"],
            26, "Female", "Male", "Serious dating", "Navi Mumbai", "Architect",
            "Sketching cafes, marathon training, and adopting every stray dog I meet.",
            ["Fitness", "Art", "Pets", "Photography", "Cooking"],
            "https://images.unsplash.com/photo-1524504388940-b1c1722653e1?w=600",
            19.0330, 73.0297, isVerified: true);

        var zara = await CreateUserAsync(userManager, db,
            "zara_khan", "zara@finaldating.local", demoPassword, "Zara Khan", ["Member"],
            24, "Female", "Everyone", "Casual & fun", "Pune", "Data Scientist",
            "Board games, late-night ramen, and spontaneous road trips.",
            ["Gaming", "Foodie", "Travel", "Hiking", "Tech"],
            "https://images.unsplash.com/photo-1517841905240-472988babdf9?w=600",
            18.5204, 73.8567, isVerified: false);

        await CreateUserAsync(userManager, db,
            "kabir_mehta", "kabir@finaldating.local", demoPassword, "Kabir Mehta", ["Member"],
            28, "Male", "Female", "Meaningful connection", "Mumbai", "Software Architect",
            "Marathon runner, jazz vinyl collector, and weekend sourdough baker.",
            ["Music", "Cooking", "Fitness", "Coffee", "Tech"],
            "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=600",
            19.1136, 72.8697, isVerified: true);

        // Seed one active match & conversation between alex and maya_sharma
        db.Swipes.AddRange(
            new SwipeAction { FromUserId = alex.Id, ToUserId = maya.Id, Action = "Like" },
            new SwipeAction { FromUserId = maya.Id, ToUserId = alex.Id, Action = "Like" },
            new SwipeAction { FromUserId = zara.Id, ToUserId = alex.Id, Action = "SuperLike" }
        );

        db.Matches.Add(new UserMatch { UserAId = alex.Id, UserBId = maya.Id, IsSuperLike = false });

        db.MatchRequests.Add(new MatchRequest
        {
            SenderUserId = zara.Id,
            TargetUserId = alex.Id,
            IsSuperLike = true,
            Status = "Pending"
        });

        db.MatchNotifications.Add(new MatchNotification
        {
            RecipientUserId = alex.Id,
            ActorUserId = zara.Id,
            Type = "MatchRequest",
            Title = "Super Like Match Request",
            Message = "Zara Khan (@zara_khan) sent you a Super Like match request."
        });

        var conv = new Conversation { UserAId = alex.Id, UserBId = maya.Id, LastActivityUtc = DateTime.UtcNow };
        db.Conversations.Add(conv);
        await db.SaveChangesAsync();

        db.ChatMessages.AddRange(
            new ChatMessage
            {
                ConversationId = conv.Id,
                SenderUserId = maya.Id,
                RecipientUserId = alex.Id,
                Body = "Hey Alex! Loved your coffee & hiking picks.",
                IsRead = true,
                ReadAtUtc = DateTime.UtcNow.AddMinutes(-12),
                SentAtUtc = DateTime.UtcNow.AddMinutes(-15)
            },
            new ChatMessage
            {
                ConversationId = conv.Id,
                SenderUserId = alex.Id,
                RecipientUserId = maya.Id,
                Body = "Hey Maya! Same here — toggle E2EE lock above anytime for encrypted chat!",
                IsRead = false,
                SentAtUtc = DateTime.UtcNow.AddMinutes(-5)
            });

        await db.SaveChangesAsync();
    }

    private static async Task<AppUser> CreateUserAsync(
        UserManager<AppUser> userManager,
        FinalDatingDbContext db,
        string username,
        string email,
        string password,
        string fullName,
        string[] roles,
        int age,
        string gender,
        string interestedIn,
        string lookingFor,
        string city,
        string occupation,
        string bio,
        string[] interests,
        string avatarUrl,
        double lat,
        double lon,
        bool isVerified,
        string planCode = "FREE")
    {
        var user = new AppUser
        {
            UserName = username,
            Email = email,
            FullName = fullName,
            EmailConfirmed = true
        };

        var result = await userManager.CreateAsync(user, password);
        if (!result.Succeeded)
            throw new InvalidOperationException(string.Join("; ", result.Errors.Select(e => e.Description)));

        await userManager.AddToRolesAsync(user, roles);

        var profile = new UserProfile
        {
            UserId = user.Id,
            Age = age,
            Gender = gender,
            InterestedIn = interestedIn,
            LookingFor = lookingFor,
            City = city,
            Country = "India",
            Occupation = occupation,
            Bio = bio,
            Latitude = lat,
            Longitude = lon,
            IsVerified = isVerified,
            AvatarUrl = avatarUrl,
            InterestsJson = JsonSerializer.Serialize(interests),
            DiscoveryPreferredGender = interestedIn
        };

        profile.Photos.Add(new ProfilePhoto
        {
            UserId = user.Id,
            Url = avatarUrl,
            IsMain = true,
            IsApproved = true
        });

        db.Profiles.Add(profile);
        db.UserSubscriptions.Add(new UserSubscription
        {
            UserId = user.Id,
            PlanCode = planCode,
            Status = "Active",
            ExpiresAtUtc = planCode == "FREE" ? null : DateTime.UtcNow.AddMonths(1)
        });

        await db.SaveChangesAsync();
        return user;
    }
}
