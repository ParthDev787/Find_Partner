using System.Text;
using System.Threading.RateLimiting;
using FinalDating.Core.Auth;
using FinalDating.Core.Extensions;
using FinalDating.Core.Modules;
using FinalDating.Data;
using FinalDating.Data.Entities;
using FinalDating.Shared.Middleware;
using FinalDating.Shared.Services;
using FinalDating.Shared.SignalR;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.StaticFiles;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Hosting;
using Microsoft.IdentityModel.Tokens;
using Serilog;
using Serilog.Filters;

namespace FinalDating.Shared.Extensions;

/// <summary>Single shared host bootstrapper used by Website, Admin, and App portals — zero duplicated Program.cs setup.</summary>
public static class PortalHostExtensions
{
    public static (ModuleRegistry Registry, IMvcBuilder Mvc) AddFinalDatingPortalCore(
        this WebApplicationBuilder builder,
        PortalType portalType,
        bool enableSignalR = false)
    {
        ConfigureSerilog(builder, portalType);
        ConfigureKestrelLimits(builder);

        var registry = new ModuleRegistry();
        builder.Services.AddSingleton(registry);
        builder.Services.AddSingleton(new PortalContext(portalType));
        builder.Services.AddSingleton<PresenceTracker>();
        builder.Services.AddSingleton<MediaStorageService>();
        builder.Services.AddSingleton<AuditChainService>();
        builder.Services.AddScoped<LogUserActivityFilter>();
        builder.Services.AddHttpContextAccessor();
        builder.Services.AddScoped<IApiAccessControlService, ApiAccessControlService>();
        builder.Services.AddScoped<ITokenStore, HttpContextTokenStore>();
        builder.Services.TryAddScoped<IRealtimeNotifier, NullRealtimeNotifier>();

        // SQLite shared path across portals unless explicitly overridden
        var defaultDbPath = Path.GetFullPath(Path.Combine(builder.Environment.ContentRootPath, "..", "..", "final_dating.db"));
        var connStr = builder.Configuration.GetConnectionString("DefaultConnection")
                      ?? $"Data Source={defaultDbPath};Cache=Shared";

        builder.Services.AddDbContext<FinalDatingDbContext>(opt => opt.UseSqlite(connStr));

        builder.Services.AddIdentityCore<AppUser>(opt =>
        {
            opt.Password.RequireDigit = true;
            opt.Password.RequireLowercase = true;
            opt.Password.RequireUppercase = true;
            opt.Password.RequireNonAlphanumeric = true;
            opt.Password.RequiredLength = 8;
            opt.Lockout.AllowedForNewUsers = true;
            opt.Lockout.MaxFailedAccessAttempts = 5;
            opt.Lockout.DefaultLockoutTimeSpan = TimeSpan.FromMinutes(15);
            // Email is optional for user privacy; non-empty email uniqueness is enforced via unique filtered index + app checks.
            opt.User.RequireUniqueEmail = false;
        })
        .AddRoles<AppRole>()
        .AddEntityFrameworkStores<FinalDatingDbContext>()
        .AddDefaultTokenProviders();

        var mvcBuilder = builder.Services.AddControllers(opt =>
        {
            opt.Filters.AddService<LogUserActivityFilter>();
        }).AddApplicationPart(typeof(PortalHostExtensions).Assembly);

        if (enableSignalR)
            builder.Services.AddSignalR();

        builder.Services.AddOpenApi();
        ConfigureJwtAndAuth(builder, portalType);
        ConfigureRateLimiting(builder);
        ConfigureCors(builder);

        return (registry, mvcBuilder);
    }

    public static async Task<WebApplication> UseFinalDatingPortalPipelineAsync(
        this WebApplication app,
        string serviceName,
        PortalType portalType,
        ModuleRegistry registry,
        Action<WebApplication>? configureEndpoints = null)
    {
        app.UseForwardedHeaders(new ForwardedHeadersOptions
        {
            ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto
        });
        app.UseMiddleware<ExceptionHandlingMiddleware>();
        if (!app.Environment.IsDevelopment())
        {
            app.UseHsts();
            app.UseHttpsRedirection();
        }
        app.UseCors("FrontendCors");
        app.UseMiddleware<SecurityHeadersMiddleware>();
        app.UseMiddleware<RequestLoggingMiddleware>();
        app.UseRateLimiter();
        var uploadsRoot = MediaStorageService.GetSharedUploadsRoot(app.Environment);
        Directory.CreateDirectory(uploadsRoot);
        var imageContentTypes = new FileExtensionContentTypeProvider();
        imageContentTypes.Mappings.Clear();
        imageContentTypes.Mappings[".jpg"] = "image/jpeg";
        imageContentTypes.Mappings[".jpeg"] = "image/jpeg";
        imageContentTypes.Mappings[".png"] = "image/png";
        imageContentTypes.Mappings[".webp"] = "image/webp";
        imageContentTypes.Mappings[".gif"] = "image/gif";
        app.UseStaticFiles(new StaticFileOptions
        {
            FileProvider = new Microsoft.Extensions.FileProviders.PhysicalFileProvider(uploadsRoot),
            RequestPath = "/uploads",
            ContentTypeProvider = imageContentTypes,
            ServeUnknownFileTypes = false,
            OnPrepareResponse = ctx =>
            {
                ctx.Context.Response.Headers["X-Content-Type-Options"] = "nosniff";
                ctx.Context.Response.Headers["Content-Security-Policy"] = "default-src 'none'; sandbox;";
                ctx.Context.Response.Headers["Content-Disposition"] = "inline";
            }
        });
        app.UseMiddleware<PortalSecurityMiddleware>();

        app.MapOpenApi().RequireAuthorization(ApiPolicies.AdminOnly);
        app.UseAuthentication();
        app.UseAuthorization();
        app.UseMiddleware<PortalApiAccessMiddleware>();

        app.MapControllers();
        configureEndpoints?.Invoke(app);

        MapPlatformEndpoints(app, serviceName, portalType, registry);

        await InitializeDatabaseAsync(app, registry);
        return app;
    }

    private static void ConfigureSerilog(WebApplicationBuilder builder, PortalType portalType)
    {
        var logDir = Path.Combine(builder.Environment.ContentRootPath, "Logs");
        Log.Logger = new LoggerConfiguration()
            .MinimumLevel.Information()
            .Enrich.FromLogContext()
            .WriteTo.Console()
            .WriteTo.Logger(lc => lc
                .Filter.ByExcluding(Matching.WithProperty("Source", "Frontend"))
                .WriteTo.File(Path.Combine(logDir, $"api_{portalType.ToString().ToLowerInvariant()}_.log"),
                    rollingInterval: RollingInterval.Day,
                    retainedFileCountLimit: 7,
                    outputTemplate: "{Timestamp:yyyy-MM-dd HH:mm:ss} [{Level:u3}] [{CorrelationId}] {Message:lj}{NewLine}{Exception}"))
            .WriteTo.Logger(lc => lc
                .Filter.ByIncludingOnly(Matching.WithProperty("Source", "Frontend"))
                .WriteTo.File(Path.Combine(logDir, "frontend_.log"),
                    rollingInterval: RollingInterval.Day,
                    retainedFileCountLimit: 7,
                    outputTemplate: "{Timestamp:yyyy-MM-dd HH:mm:ss} [{Level:u3}] [{CorrelationId}] {Message:lj}{NewLine}"))
            .CreateLogger();

        builder.Host.UseSerilog();
    }

    private static void ConfigureKestrelLimits(WebApplicationBuilder builder)
    {
        builder.WebHost.ConfigureKestrel(options =>
        {
            // Keep global JSON body limit tight; large upload endpoints opt in via [RequestSizeLimit].
            options.Limits.MaxRequestBodySize = 2 * 1024 * 1024;
            options.Limits.RequestHeadersTimeout = TimeSpan.FromSeconds(30);
            options.Limits.KeepAliveTimeout = TimeSpan.FromMinutes(2);
        });
    }

    private static void ConfigureJwtAndAuth(WebApplicationBuilder builder, PortalType portalType)
    {
        var signingKey = JwtDefaults.RequireStrongSecret(builder.Configuration["Jwt:SigningKey"], "Jwt:SigningKey");
        JwtDefaults.RequireStrongSecret(builder.Configuration["UrlToken:Secret"], "UrlToken:Secret");
        var issuer = builder.Configuration["Jwt:Issuer"] ?? JwtDefaults.DefaultIssuer;
        var audience = builder.Configuration["Jwt:Audience"] ?? JwtDefaults.DefaultAudience;

        builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
            .AddJwtBearer(options =>
            {
                options.TokenValidationParameters = new TokenValidationParameters
                {
                    ValidateIssuer = true,
                    ValidateAudience = true,
                    ValidateLifetime = true,
                    ValidateIssuerSigningKey = true,
                    ValidIssuer = issuer,
                    ValidAudience = audience,
                    IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(signingKey)),
                    ClockSkew = TimeSpan.FromSeconds(30)
                };

                options.Events = new JwtBearerEvents
                {
                    OnMessageReceived = context =>
                    {
                        var accessToken = context.Request.Query["access_token"];
                        if (!string.IsNullOrEmpty(accessToken) && context.HttpContext.Request.Path.StartsWithSegments("/hubs"))
                            context.Token = accessToken;
                        return Task.CompletedTask;
                    },
                    OnTokenValidated = async context =>
                    {
                        var userId = context.Principal?.GetUserId() ?? 0;
                        if (userId <= 0)
                        {
                            context.Fail("Invalid user identifier.");
                            return;
                        }

                        var stampClaim = context.Principal?.FindFirst(JwtDefaults.SecurityStampClaim)?.Value;
                        if (string.IsNullOrEmpty(stampClaim))
                        {
                            context.Fail("Missing security stamp claim.");
                            return;
                        }

                        var db = context.HttpContext.RequestServices.GetRequiredService<FinalDatingDbContext>();
                        var currentStamp = await db.Users.AsNoTracking()
                            .Where(u => u.Id == userId)
                            .Select(u => u.SecurityStamp)
                            .FirstOrDefaultAsync();

                        if (string.IsNullOrEmpty(currentStamp) ||
                            !string.Equals(currentStamp, stampClaim, StringComparison.Ordinal))
                        {
                            context.Fail("Session has been revoked.");
                        }
                    }
                };
            });

        builder.Services.AddPortalAuthorizationPolicies(portalType);
    }

    private static void ConfigureRateLimiting(WebApplicationBuilder builder)
    {
        builder.Services.AddRateLimiter(options =>
        {
            options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            options.OnRejected = async (ctx, _) =>
                await MiddlewareJsonHelper.WriteErrorAsync(
                    ctx.HttpContext,
                    StatusCodes.Status429TooManyRequests,
                    "RateLimited",
                    "Too many requests. Please wait a moment and try again.");

            options.GlobalLimiter = PartitionedRateLimiter.Create<HttpContext, string>(ctx =>
                RateLimitPartition.GetFixedWindowLimiter(
                    ctx.Connection.RemoteIpAddress?.ToString() ?? "anon",
                    _ => new FixedWindowRateLimiterOptions { PermitLimit = 300, Window = TimeSpan.FromMinutes(1) }));

            options.AddPolicy("AuthLimiter", ctx =>
                RateLimitPartition.GetFixedWindowLimiter(
                    ctx.Connection.RemoteIpAddress?.ToString() ?? "anon",
                    _ => new FixedWindowRateLimiterOptions { PermitLimit = 15, Window = TimeSpan.FromMinutes(1) }));

            options.AddPolicy("UsernameCheckLimiter", ctx =>
                RateLimitPartition.GetFixedWindowLimiter(
                    ctx.Connection.RemoteIpAddress?.ToString() ?? "anon",
                    _ => new FixedWindowRateLimiterOptions { PermitLimit = 15, Window = TimeSpan.FromMinutes(1) }));

            options.AddPolicy("LogsLimiter", ctx =>
                RateLimitPartition.GetFixedWindowLimiter(
                    ctx.Connection.RemoteIpAddress?.ToString() ?? "anon",
                    _ => new FixedWindowRateLimiterOptions { PermitLimit = 10, Window = TimeSpan.FromMinutes(1) }));

            options.AddPolicy("UploadLimiter", ctx =>
                RateLimitPartition.GetFixedWindowLimiter(
                    ctx.Connection.RemoteIpAddress?.ToString() ?? "anon",
                    _ => new FixedWindowRateLimiterOptions { PermitLimit = 15, Window = TimeSpan.FromMinutes(5) }));

            options.AddPolicy("ChatSendLimiter", ctx =>
                RateLimitPartition.GetFixedWindowLimiter(
                    ctx.Connection.RemoteIpAddress?.ToString() ?? "anon",
                    _ => new FixedWindowRateLimiterOptions { PermitLimit = 60, Window = TimeSpan.FromMinutes(1) }));

            options.AddPolicy("SwipeLimiter", ctx =>
                RateLimitPartition.GetFixedWindowLimiter(
                    ctx.Connection.RemoteIpAddress?.ToString() ?? "anon",
                    _ => new FixedWindowRateLimiterOptions { PermitLimit = 60, Window = TimeSpan.FromMinutes(1) }));

            options.AddPolicy("ReportLimiter", ctx =>
                RateLimitPartition.GetFixedWindowLimiter(
                    ctx.Connection.RemoteIpAddress?.ToString() ?? "anon",
                    _ => new FixedWindowRateLimiterOptions { PermitLimit = 10, Window = TimeSpan.FromMinutes(5) }));
        });
    }

    private static void ConfigureCors(WebApplicationBuilder builder)
    {
        var origins = builder.Configuration.GetSection("Cors:Origins").Get<string[]>()
                      ?? ["http://localhost:4200", "https://localhost:4200", "http://127.0.0.1:4200"];

        builder.Services.AddCors(options =>
        {
            options.AddPolicy("FrontendCors", policy =>
                policy.WithOrigins(origins)
                    .AllowAnyHeader()
                    .AllowAnyMethod()
                    .AllowCredentials()
                    .WithExposedHeaders("X-Correlation-Id"));
        });
    }

    private static void MapPlatformEndpoints(
        WebApplication app,
        string serviceName,
        PortalType portalType,
        ModuleRegistry registry)
    {
        app.MapGet("/", () => Results.Ok(new
        {
            service = serviceName,
            portal = portalType.ToString(),
            status = "Running",
            health = "/api/platform/health"
        }));

        app.MapGet("/api/platform/health", () => Results.Ok(new
        {
            status = "Healthy",
            portal = portalType.ToString()
        }));

        app.MapGet("/api/platform/modules", async (IApiAccessControlService accessControl) =>
        {
            var allowedPerms = new List<ModulePermissionDescriptor>();
            foreach (var p in registry.GetAllPermissions())
            {
                if (await accessControl.IsPortalAllowedAsync(p.Code, portalType))
                    allowedPerms.Add(p);
            }

            var allowedMenu = new List<ModuleMenuDescriptor>();
            foreach (var m in registry.GetMenuItems())
            {
                if (m.RequiredPermission is null || await accessControl.IsPortalAllowedAsync(m.RequiredPermission, portalType))
                    allowedMenu.Add(m);
            }

            return Results.Ok(new { portal = portalType.ToString(), menu = allowedMenu, permissions = allowedPerms });
        }).RequireAuthorization(ApiPolicies.AdminOnly);

        app.MapGet("/api/platform/features", async (HttpContext ctx, FinalDatingDbContext db) =>
        {
            var isStaff = ctx.User.IsInRole("Admin") || ctx.User.IsInRole("Moderator");
            var flags = await db.FeatureFlags.AsNoTracking()
                .OrderBy(f => f.Name)
                .ToListAsync();

            var visible = flags
                .Where(f => isStaff
                    ? !string.Equals(f.Stage, "Disabled", StringComparison.OrdinalIgnoreCase)
                    : string.Equals(f.Stage, "Beta", StringComparison.OrdinalIgnoreCase) ||
                      string.Equals(f.Stage, "Live", StringComparison.OrdinalIgnoreCase))
                .Select(f => new FinalDating.Core.DTOs.FeatureFlagDto(
                    f.Key, f.Name, f.Description, f.Stage, isStaff ? f.UpdatedBy : null, f.UpdatedAtUtc))
                .ToList();

            return Results.Ok(FinalDating.Core.ApiClient.ApiResponseEnvelope<IReadOnlyList<FinalDating.Core.DTOs.FeatureFlagDto>>
                .FromResult(FinalDating.Core.ApiClient.ApiResult<IReadOnlyList<FinalDating.Core.DTOs.FeatureFlagDto>>.Ok(visible)));
        }).RequireAuthorization();
    }

    private static async Task InitializeDatabaseAsync(WebApplication app, ModuleRegistry registry)
    {
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<FinalDatingDbContext>();
        await db.Database.EnsureCreatedAsync();
        await db.EnableWalModeAsync();

        var userManager = scope.ServiceProvider.GetRequiredService<UserManager<AppUser>>();
        var roleManager = scope.ServiceProvider.GetRequiredService<RoleManager<AppRole>>();
        var seedDemoUsers = app.Environment.IsDevelopment() ||
                            app.Configuration.GetValue<bool>("Seed:DemoUsers");
        await DbSeeder.SeedAsync(
            db,
            userManager,
            roleManager,
            registry,
            seedDemoUsers: seedDemoUsers,
            adminPasswordOverride: app.Configuration["Seed:AdminPassword"],
            demoPasswordOverride: app.Configuration["Seed:DemoPassword"]);
        await PortalApiDiscoveryHelper.SyncAsync(db, registry);
    }

    private sealed class NullRealtimeNotifier : IRealtimeNotifier
    {
        public Task NotifyUserAsync(long userId, string eventName, object payload) => Task.CompletedTask;
    }
}
