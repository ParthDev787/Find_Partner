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
    public DbSet<FeatureFlag> FeatureFlags => Set<FeatureFlag>();
    public DbSet<AuditLog> AuditLogs => Set<AuditLog>();

    protected override void OnModelCreating(ModelBuilder builder)
    {
        base.OnModelCreating(builder);

        builder.Entity<AppUser>(e =>
        {
            e.HasIndex(u => u.PublicGuid).IsUnique();
            e.HasIndex(u => u.NormalizedEmail)
                .IsUnique()
                .HasFilter("\"NormalizedEmail\" IS NOT NULL");
        });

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

        builder.Entity<FeatureFlag>()
            .HasIndex(f => f.Key)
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
            await Database.ExecuteSqlRawAsync("""
                CREATE UNIQUE INDEX IF NOT EXISTS "IX_AspNetUsers_NormalizedEmail_Unique"
                ON "AspNetUsers" ("NormalizedEmail")
                WHERE "NormalizedEmail" IS NOT NULL;
                """, ct);

            // Safe idempotent schema upgrade for existing local SQLite databases
            var conn = Database.GetDbConnection();
            var shouldClose = conn.State != System.Data.ConnectionState.Open;
            if (shouldClose) await conn.OpenAsync(ct);
            try
            {
                await using var cmd = conn.CreateCommand();
                cmd.CommandText = "PRAGMA table_info('Profiles');";
                await using var reader = await cmd.ExecuteReaderAsync(ct);
                var hasShowEmail = false;
                while (await reader.ReadAsync(ct))
                {
                    if (string.Equals(reader.GetString(1), "ShowEmailToOthers", StringComparison.OrdinalIgnoreCase))
                    {
                        hasShowEmail = true;
                        break;
                    }
                }
                await reader.DisposeAsync();

                if (!hasShowEmail)
                {
                    await Database.ExecuteSqlRawAsync(
                        "ALTER TABLE \"Profiles\" ADD COLUMN \"ShowEmailToOthers\" INTEGER NOT NULL DEFAULT 0;", ct);
                }

                await EnsureColumnAsync(conn, "PortalPermissionRules", "ControllerName",
                    "ALTER TABLE \"PortalPermissionRules\" ADD COLUMN \"ControllerName\" TEXT NOT NULL DEFAULT '';", ct);
                await EnsureColumnAsync(conn, "PortalPermissionRules", "RoutesSummary",
                    "ALTER TABLE \"PortalPermissionRules\" ADD COLUMN \"RoutesSummary\" TEXT NOT NULL DEFAULT '';", ct);

                await Database.ExecuteSqlRawAsync("""
                    CREATE TABLE IF NOT EXISTS "FeatureFlags" (
                        "Id" INTEGER NOT NULL CONSTRAINT "PK_FeatureFlags" PRIMARY KEY AUTOINCREMENT,
                        "PublicGuid" TEXT NOT NULL,
                        "Key" TEXT NOT NULL,
                        "Name" TEXT NOT NULL,
                        "Description" TEXT NOT NULL,
                        "Stage" TEXT NOT NULL,
                        "UpdatedBy" TEXT NULL,
                        "UpdatedAtUtc" TEXT NOT NULL
                    );
                    CREATE UNIQUE INDEX IF NOT EXISTS "IX_FeatureFlags_Key" ON "FeatureFlags" ("Key");
                    CREATE TABLE IF NOT EXISTS "AuditLogs" (
                        "Id" INTEGER NOT NULL CONSTRAINT "PK_AuditLogs" PRIMARY KEY AUTOINCREMENT,
                        "TimestampUtc" TEXT NOT NULL,
                        "Level" TEXT NOT NULL,
                        "Source" TEXT NOT NULL,
                        "Category" TEXT NOT NULL,
                        "Username" TEXT NOT NULL,
                        "IpAddress" TEXT NOT NULL,
                        "Method" TEXT NOT NULL,
                        "Path" TEXT NOT NULL,
                        "StatusCode" INTEGER NOT NULL,
                        "CorrelationId" TEXT NOT NULL,
                        "Message" TEXT NOT NULL,
                        "PreviousHash" TEXT NOT NULL,
                        "EntryHash" TEXT NOT NULL
                    );
                    """, ct);
            }
            finally
            {
                if (shouldClose) await conn.CloseAsync();
            }
        }
    }

    private async Task EnsureColumnAsync(
        System.Data.Common.DbConnection conn,
        string tableName,
        string columnName,
        string alterSql,
        CancellationToken ct)
    {
        if (!System.Text.RegularExpressions.Regex.IsMatch(tableName, "^[a-zA-Z0-9_]+$") ||
            !System.Text.RegularExpressions.Regex.IsMatch(columnName, "^[a-zA-Z0-9_]+$"))
        {
            throw new ArgumentException("Invalid SQL identifier.");
        }

        await using var cmd = conn.CreateCommand();
        cmd.CommandText = "PRAGMA table_info('" + tableName + "');";
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct))
        {
            if (string.Equals(reader.GetString(1), columnName, StringComparison.OrdinalIgnoreCase))
                return;
        }
        await reader.DisposeAsync();
        await using var alterCmd = conn.CreateCommand();
        alterCmd.CommandText = alterSql;
        await alterCmd.ExecuteNonQueryAsync(ct);
    }
}
