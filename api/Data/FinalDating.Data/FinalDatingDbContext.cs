using FinalDating.Data.Entities;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;

namespace FinalDating.Data;

public sealed class FinalDatingDbContext(DbContextOptions<FinalDatingDbContext> options)
    : IdentityDbContext<AppUser, AppRole, long>(options)
{
    public DbSet<UserProfile> Profiles => Set<UserProfile>();
    public DbSet<ProfilePhoto> Photos => Set<ProfilePhoto>();
    public DbSet<SwipeAction> Swipes => Set<SwipeAction>();
    public DbSet<UserMatch> Matches => Set<UserMatch>();
    public DbSet<MatchRequest> MatchRequests => Set<MatchRequest>();
    public DbSet<MatchNotification> MatchNotifications => Set<MatchNotification>();
    public DbSet<Conversation> Conversations => Set<Conversation>();
    public DbSet<ChatMessage> ChatMessages => Set<ChatMessage>();
    public DbSet<UserPublicKey> UserPublicKeys => Set<UserPublicKey>();
    public DbSet<SubscriptionPlan> SubscriptionPlans => Set<SubscriptionPlan>();
    public DbSet<UserSubscription> UserSubscriptions => Set<UserSubscription>();
    public DbSet<UserBlock> Blocks => Set<UserBlock>();
    public DbSet<SafetyReport> SafetyReports => Set<SafetyReport>();
    public DbSet<IssueReport> IssueReports => Set<IssueReport>();
    public DbSet<PortalPermissionRule> PortalPermissionRules => Set<PortalPermissionRule>();
    public DbSet<RolePermissionRule> RolePermissionRules => Set<RolePermissionRule>();
    public DbSet<UserPermissionOverride> UserPermissionOverrides => Set<UserPermissionOverride>();

    protected override void OnModelCreating(ModelBuilder builder)
    {
        base.OnModelCreating(builder);

        builder.Entity<AppUser>()
            .HasIndex(u => u.PublicGuid)
            .IsUnique();

        builder.Entity<UserProfile>(e =>
        {
            e.HasKey(p => p.UserId);
            e.HasOne(p => p.User)
                .WithOne(u => u.Profile)
                .HasForeignKey<UserProfile>(p => p.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        builder.Entity<ProfilePhoto>(e =>
        {
            e.HasQueryFilter(p => p.IsApproved);
            e.HasIndex(p => p.PublicGuid).IsUnique();
            e.HasOne(p => p.Profile)
                .WithMany(u => u.Photos)
                .HasForeignKey(p => p.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        builder.Entity<SwipeAction>()
            .HasIndex(s => new { s.FromUserId, s.ToUserId })
            .IsUnique();

        builder.Entity<UserMatch>()
            .HasIndex(m => new { m.UserAId, m.UserBId })
            .IsUnique();

        builder.Entity<UserBlock>()
            .HasIndex(b => new { b.BlockerUserId, b.BlockedUserId })
            .IsUnique();

        builder.Entity<Conversation>(e =>
        {
            e.HasIndex(c => c.PublicGuid).IsUnique();
            e.HasIndex(c => new { c.UserAId, c.UserBId }).IsUnique();
        });

        builder.Entity<ChatMessage>(e =>
        {
            e.HasIndex(m => m.PublicGuid).IsUnique();
            e.HasOne(m => m.Conversation)
                .WithMany(c => c.Messages)
                .HasForeignKey(m => m.ConversationId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        builder.Entity<UserPublicKey>(e =>
        {
            e.HasIndex(k => k.UserId).IsUnique();
            e.HasOne(k => k.User)
                .WithOne(u => u.PublicKey)
                .HasForeignKey<UserPublicKey>(k => k.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        builder.Entity<SubscriptionPlan>()
            .HasIndex(p => p.Code)
            .IsUnique();

        builder.Entity<UserSubscription>()
            .HasIndex(s => s.UserId)
            .IsUnique();

        builder.Entity<PortalPermissionRule>()
            .HasIndex(p => p.PermissionCode)
            .IsUnique();

        builder.Entity<RolePermissionRule>()
            .HasIndex(r => new { r.RoleName, r.PermissionCode })
            .IsUnique();

        builder.Entity<UserPermissionOverride>()
            .HasIndex(o => new { o.UserId, o.PermissionCode })
            .IsUnique();

        ApplyUtcDateTimeConverters(builder);
    }

    private static void ApplyUtcDateTimeConverters(ModelBuilder builder)
    {
        var dtConverter = new ValueConverter<DateTime, DateTime>(
            v => v.Kind == DateTimeKind.Utc ? v : v.ToUniversalTime(),
            v => DateTime.SpecifyKind(v, DateTimeKind.Utc));

        var nullableDtConverter = new ValueConverter<DateTime?, DateTime?>(
            v => v.HasValue ? (v.Value.Kind == DateTimeKind.Utc ? v.Value : v.Value.ToUniversalTime()) : null,
            v => v.HasValue ? DateTime.SpecifyKind(v.Value, DateTimeKind.Utc) : null);

        foreach (var entityType in builder.Model.GetEntityTypes())
        {
            foreach (var prop in entityType.GetProperties())
            {
                if (prop.ClrType == typeof(DateTime))
                    prop.SetValueConverter(dtConverter);
                else if (prop.ClrType == typeof(DateTime?))
                    prop.SetValueConverter(nullableDtConverter);
            }
        }
    }

    public async Task EnableWalModeAsync(CancellationToken ct = default)
    {
        if (Database.IsSqlite())
        {
            await Database.ExecuteSqlRawAsync("PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;", ct);
        }
    }
}
