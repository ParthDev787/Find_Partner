# FindRightPerson

A modular full-stack dating and **end-to-end encrypted (E2EE)** real-time chat platform built with **.NET 9**, **EF Core 9**, **SignalR**, and **Angular 21**.

FindRightPerson consolidates the strongest capabilities of **find-partner**, **Learn_DatingApp**, and **Self_Host_Chat** into a single **Modular Monolith** with **zero duplicated bootstrap code**, strict **portal isolation**, **multi-layer RBAC**, and **client-side Signal-style Web Crypto E2EE**.

---

## Table of Contents

- [Key Features & Functionality](#key-features--functionality)
- [System Architecture](#system-architecture)
- [Why This Architecture](#why-this-architecture)
- [Project Structure](#project-structure)
- [How It Works](#how-it-works)
- [Security Architecture](#security-architecture)
- [Portal Matrix & API Overview](#portal-matrix--api-overview)
- [Frontend Highlights](#frontend-highlights)
- [Demo Accounts & Subscription Plans](#demo-accounts--subscription-plans)
- [Configuration](#configuration)
- [Getting Started & Testing](#getting-started--testing)
- [Production Hardening Checklist](#production-hardening-checklist)

---

## Key Features & Functionality

FindRightPerson is organized into **9 self-contained backend feature modules** (`api/Modules/`) paired with lazy-loaded **Angular 21** feature screens (`frontend/src/app/`):

| # | Module | Core Capabilities |
|---|---|---|
| 1 | **Auth** | Registration (`18–99` age gate, strong password validation, live username availability check), login by username or email, JWT access tokens, `HttpOnly` refresh token rotation, and logout revocation. |
| 2 | **Profiles** | Profile editing, interests catalog, multi-photo uploads (up to 6 photos, ≤ 5 MB each) via Cloudinary or local fallback storage, and mandatory photo moderation approval. |
| 3 | **Discovery** | Persisted discovery preferences, server-side paging/filtering, compatibility scoring, and **Haversine distance calculation** (`GeoDistanceHelper`). |
| 4 | **Matches** | Daily swipe quotas tied to subscription tier, Like / Super Like / Pass actions, Match Requests (Accept/Reject), `i-like` / `liked-me` / `mutual` views, and real-time match notifications. |
| 5 | **Chat** | Real-time SignalR messaging (`/hubs/chat`), online presence tracking (`/hubs/presence`), typing indicators, read receipts, public key exchange, and **E2EE ciphertext transport**. |
| 6 | **Subscriptions** | `FREE`, `PLUS`, and `GOLD` plans with configurable daily like limits, weekly Super Likes, "See Who Liked You" gating, and live quota tracking. |
| 7 | **Safety** | Matched-only safety reporting, user blocking, member lookup, and a dedicated Moderator/Admin report resolution queue. |
| 8 | **Feedback** | Multipart bug/feedback submission (up to 3 images ≤ 200 KB + 1 video ≤ 25 MB) with local storage backup and optional **MailKit SMTP** email notifications. |
| 9 | **AccessControl** | Dynamic **Portal × Role × User Override** RBAC matrix and Moderator/Admin pending photo approval queue. |

---

## System Architecture

FindRightPerson uses a **Modular Monolith with Multi-Portal Hosts**: business logic lives in isolated modules, shared cross-cutting concerns live in a single bootstrapper (`PortalHostExtensions`), and three thin portal executables expose only the modules appropriate for their audience.

```mermaid
flowchart TB
    subgraph Client["Frontend (Angular 21 + Tailwind CSS v4 + DaisyUI v5)"]
        UI["Lazy-Loaded Feature Routes\n(Discover, Matches, Chat, Profile, Safety, Subscriptions, Admin)"]
        Crypto["CryptoService (Web Crypto E2EE)\nECDH P-256 + HKDF-SHA256 + AES-256-CBC + HMAC-SHA256"]
        Interceptor["httpAuthInterceptor\n(X-FinalDating-Portal, X-Correlation-Id, 401 Refresh)"]
    end

    subgraph Portals["3 Isolated .NET 9 Portal Hosts (Shared PortalHostExtensions)"]
        WebAPI["FinalDating.Api.Website\nhttp://localhost:5150\n(8 modules + SignalR)"]
        AdminAPI["FinalDating.Api.Admin\nhttp://localhost:5151\n(5 modules, RBAC/Moderation)"]
        AppAPI["FinalDating.Api.App\nhttp://localhost:5152\n(8 modules + SignalR)"]
    end

    subgraph Pipeline["Shared Security & Observability Pipeline (FinalDating.Shared)"]
        MW["ExceptionHandling -> CORS -> SecurityHeaders ->\nRequestLogging (X-Correlation-Id) -> RateLimiter ->\nPortalSecurityMiddleware -> JWT AuthN/AuthZ ->\nPortalApiAccessMiddleware"]
        Hubs["SignalR Hubs\n(/hubs/chat, /hubs/presence)"]
        Media["MediaStorageService\n(Cloudinary or shared /uploads)"]
    end

    subgraph Modules["9 Self-Contained Modules (api/Modules/)"]
        M1["Auth | Profiles | Discovery | Matches"]
        M2["Chat | Subscriptions | Safety | Feedback | AccessControl"]
    end

    subgraph Data["Data Layer (FinalDating.Data)"]
        DB["EF Core 9 + ASP.NET Core Identity\nSQLite (WAL mode) + UTC Converters + Global Photo Filter"]
    end

    UI --> Crypto
    UI --> Interceptor
    Interceptor --> WebAPI
    Interceptor --> AdminAPI
    Interceptor --> AppAPI
    WebAPI --> MW
    AdminAPI --> MW
    AppAPI --> MW
    WebAPI --> Hubs
    AppAPI --> Hubs
    MW --> Modules
    Modules --> Media
    Modules --> DB
```

---

## Why This Architecture

For developers and engineering teams evaluating this codebase, these are the deliberate architectural choices and why they matter:

1. **Modular Monolith over Premature Microservices**
   - Avoids distributed-systems overhead (network latency, eventual consistency, multi-repo drift, complex local debugging) while preserving **strict module boundaries** via `IApiModule` and `AddFeatureModule<TModule>`.
   - Any module (e.g., `Chat` or `Discovery`) can be extracted into its own service later with minimal friction because controllers, services, and DI registrations are already self-contained.

2. **Single Shared Host Bootstrapper (`PortalHostExtensions`)**
   - All three portals (`Website`, `Admin`, `App`) share one pipeline definition — **zero duplicated `Program.cs` boilerplate**.
   - Security headers, rate limits, Serilog logging, JWT validation, and RBAC middleware remain 100% consistent across every entry point.

3. **Multi-Portal Isolation (Least Privilege by Deployment)**
   - Admin and moderation APIs (`AccessControl`, `AdminOnly` / `ModeratorOrAdmin` policies) are **only reachable on `FinalDating.Api.Admin` (`:5151`)**. Even an Admin JWT cannot invoke `AdminOnly` endpoints on the public `Website` or `App` portals.

4. **Centralized Package & Build Governance**
   - `Directory.Build.props` (`net9.0`, nullable enabled, implicit usings) and `Directory.Packages.props` enforce a single version of every NuGet dependency across all 15+ projects, eliminating version skew and supply-chain surprises.

5. **Standardized API Contract (`ApiResult<T>` & `ApiResponseEnvelope<T>`)**
   - Every service returns a typed `ApiResult<T>` and every controller wraps it in a consistent JSON envelope. Both backend tests and the Angular `PortalApiService` handle success/failure uniformly without ad-hoc error parsing.

6. **Zero-Config Local Development with Production Upgrade Paths**
   - SQLite in **WAL mode** (`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;`), automatic `DbSeeder`, shared local `/uploads`, and MailKit SMTP fallback mean a new developer can clone, build, and run the entire stack in minutes — while swapping in Cloudinary, SMTP, or a client-server RDBMS via configuration.

---

## Project Structure

```text
FindRightPerson/   # (repo folder)
├── api/
│   ├── Directory.Build.props           # Shared .NET 9 compiler & nullable settings
│   ├── Directory.Packages.props        # Centralized NuGet package versions
│   ├── FinalDating.sln                 # Full backend solution
│   ├── Core/
│   │   └── FinalDating.Core/           # Contracts, DTOs, ApiResult<T>, AuthContracts,
│   │                                   # UrlTokenProtector (AES-256-GCM), GeoDistanceHelper,
│   │                                   # ValidationHelper, ApiEndpoints, ModuleAbstractions
│   ├── Data/
│   │   └── FinalDating.Data/           # FinalDatingDbContext (Identity + EF Core 9),
│   │                                   # Entities, UTC converters, Photo query filter, DbSeeder
│   ├── Shared/
│   │   └── FinalDating.Shared/         # PortalHostExtensions, Security & Logging Middleware,
│   │                                   # MediaStorageService, ApiAccessControlService,
│   │                                   # PresenceHub/Tracker, LogsController
│   ├── Modules/                        # 9 independent feature modules (IApiModule)
│   │   ├── FinalDating.Module.AccessControl/
│   │   ├── FinalDating.Module.Auth/
│   │   ├── FinalDating.Module.Chat/    # Includes SignalR ChatHub & SignalRRealtimeNotifier
│   │   ├── FinalDating.Module.Discovery/
│   │   ├── FinalDating.Module.Feedback/
│   │   ├── FinalDating.Module.Matches/
│   │   ├── FinalDating.Module.Profiles/
│   │   ├── FinalDating.Module.Safety/
│   │   └── FinalDating.Module.Subscriptions/
│   ├── Portals/                        # 3 thin host apps sharing PortalHostExtensions
│   │   ├── FinalDating.Api.Website/    # http://localhost:5150 (User web + SignalR)
│   │   ├── FinalDating.Api.Admin/      # http://localhost:5151 (Admin & moderation)
│   │   └── FinalDating.Api.App/        # http://localhost:5152 (Mobile/app client + SignalR)
│   └── tests/
│       ├── FinalDating.Core.Tests/     # Unit tests (core helpers & crypto tokens)
│       └── FinalDating.Modules.Tests/  # Integration tests across modules
└── frontend/
    └── src/app/
        ├── core/                       # PortalApiService, httpAuthInterceptor, AuthStore,
        │                               # route guards, CryptoService (E2EE), RealtimeService,
        │                               # ThemeService, LoggerService, Toast/Confirm services
        ├── modules/                    # auth, discovery, matches, chat, profiles,
        │                               # subscriptions, safety
        ├── portals/admin-portal/       # AdminDashboardComponent (moderation & RBAC)
        └── shared-ui/                  # AppShell, ProfileCard, Paginator, ReportModal,
                                        # ConfirmDialog, ToastContainer, NotAuthorized
```

---

## How It Works

### 1. Request & Security Lifecycle

Every HTTP request entering a portal passes through the shared pipeline in `PortalHostExtensions.UseFinalDatingPortalPipelineAsync`:

1. **`ExceptionHandlingMiddleware`** — Catches unhandled errors and returns a standardized JSON error envelope (detailed message only in `Development`, generic message in production).
2. **`CORS` (`FrontendCors`)** — Restricts origins to configured frontends (`localhost:4200` by default), enables credentials for `HttpOnly` refresh cookies, and exposes `X-Correlation-Id`.
3. **`SecurityHeadersMiddleware`** — Adds clickjacking, MIME-sniffing, referrer, and CSP headers.
4. **`RequestLoggingMiddleware`** — Assigns or propagates `X-Correlation-Id`, attaches it to Serilog `LogContext`, and logs method, path, status, and elapsed time.
5. **`UseRateLimiter`** — Applies IP-partitioned fixed-window rate limits.
6. **`PortalSecurityMiddleware`** — Blocks direct browser navigation (`Sec-Fetch-Mode: navigate`) and rejects `/api/*` or `/openapi` requests missing a matching `X-FinalDating-Portal` header.
7. **JWT Authentication & Authorization** — Validates issuer, audience, lifetime (30s clock skew), and signing key; supports `?access_token=` on `/hubs/*` for SignalR WebSockets.
8. **`PortalApiAccessMiddleware`** — Evaluates `[RequireApiPermission]` attributes against the database **Portal Permission Rules** and **User Permission Overrides** (unless on `Admin` portal).
9. **Controller + `LogUserActivityFilter`** — Executes module logic, updates `LastActiveUtc`, and returns `ApiResponseEnvelope<T>`.

### 2. JWT & Refresh Token Rotation

```mermaid
sequenceDiagram
    participant C as Angular Client
    participant I as httpAuthInterceptor
    participant A as Auth Module (/api/auth)
    participant D as SQLite / Identity

    C->>I: API Request
    I->>A: Request + Bearer JWT + X-FinalDating-Portal + X-Correlation-Id
    A-->>I: 401 Unauthorized (Expired JWT)
    I->>A: POST /api/auth/refresh (withCredentials + refreshToken)
    A->>D: Verify active, unexpired refresh token
    D-->>A: Valid user
    A->>D: Rotate & persist new 64-byte CSPRNG refresh token
    A-->>I: New JWT (6h) + HttpOnly Refresh Cookie (7d)
    I->>A: Retry original request with new Bearer JWT
    A-->>C: 200 OK (ApiResponseEnvelope)
```

### 3. End-to-End Encrypted Chat (`CryptoService`)

Messages are encrypted **entirely in the browser** using the standard **Web Crypto API** before hitting SignalR or the database:

1. **Identity Key Generation** — On login, each user generates an **ECDH P-256** identity key pair (if not already stored).
2. **Private Key Sealing at Rest** — The private JWK is encrypted before being saved in `localStorage` using a key derived via **PBKDF2 (100,000 iterations, SHA-256)** bound to `username + window.location.origin` and sealed with **AES-256-GCM**.
3. **Public Key Exchange** — Only the public JWK is uploaded to `POST /api/chat/keys`.
4. **Per-Message Encryption (`lockMessage`)**:
   - Derives a shared secret with the recipient's public key via **ECDH P-256**.
   - Generates a fresh **ephemeral ECDH P-256 key pair** and increments the per-peer **sequence counter**.
   - Derives a 512-bit key block via **HKDF-SHA256** (split into a 256-bit **AES-CBC** encryption key and a 256-bit **HMAC-SHA256** signing key).
   - Encrypts the plaintext with a random 16-byte IV and signs `sender:recipient:sequence:iv:ciphertext` with **HMAC-SHA256**.
5. **Verification & Decryption (`unlockMessage`)** — Re-derives message keys from the sequence and ephemeral public key, verifies the HMAC **before** decrypting, and flags tampered payloads immediately.

---

## Security Architecture

FindRightPerson applies **defense-in-depth** across cryptography, identity, authorization, network hardening, and content safety:

| Layer | Security Control | Implementation Details |
|---|---|---|
| **End-to-End Encryption** | Client-side E2EE chat | Web Crypto **ECDH P-256** + **HKDF-SHA256** + **AES-256-CBC** + **HMAC-SHA256**; private keys sealed at rest with **PBKDF2 (100k, SHA-256) + AES-256-GCM**. |
| **Opaque Resource IDs** | Anti-enumeration & tamper protection | `UrlTokenProtector` encrypts GUIDs with **AES-256-GCM** (12-byte random nonce + 16-byte tag, Base64Url) so raw database IDs/GUIDs are never exposed in URLs. |
| **Authentication** | Identity + JWT + Refresh Rotation | Strong passwords (≥ 8 chars, upper, lower, digit, symbol), unique email, `18–99` age validation, **HS256 JWT** (6h expiry, 30s clock skew), **64-byte CSPRNG refresh tokens** (7d expiry, `HttpOnly`, `SameSite=Lax`, rotated on use, cleared on logout). |
| **Portal Isolation** | Dedicated hosts & policies | `PortalSecurityMiddleware` enforces `X-FinalDating-Portal` and blocks `Sec-Fetch-Mode: navigate`. `AdminOnly` and `ModeratorOrAdmin` policies evaluate to `false` outside `PortalType.Admin`. |
| **Dynamic RBAC** | Multi-layer permission matrix | `PortalPermissionRules` × `RolePermissionRules` × `UserPermissionOverrides` enforced per endpoint via `[RequireApiPermission]` and `PortalApiAccessMiddleware`. |
| **Rate Limiting & DoS** | Kestrel + Fixed-Window Limiter | Max request body **35 MB**, header timeout **30s**, keep-alive **2 min**. Rate limits (HTTP `429`): Global **3000/min**, `AuthLimiter` **60/min**, `ReportLimiter` **10 per 5 min** per IP. |
| **HTTP Security Headers** | Clickjacking & MIME protection | `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Content-Security-Policy: frame-ancestors 'none';`. |
| **API Surface Control** | OpenAPI restriction | `/openapi` endpoint requires `AdminOnly` authorization and valid `Admin` portal header. |
| **Content & Data Safety** | Moderation & upload caps | EF Core global query filter (`HasQueryFilter(p => p.IsApproved)`) ensures unapproved photos never leak into feeds. Uploads capped: **5 MB** profile photos, **200 KB** × 3 feedback images, **25 MB** feedback video. |
| **Observability & Audit** | Structured logging & tracing | Serilog daily rolling logs (7-day retention) separated into API portal logs and frontend logs (`/api/logs`), correlated via `X-Correlation-Id`. |

---

## Portal Matrix & API Overview

| Portal Project | Default URL | Role / Purpose | Registered Modules | SignalR Hubs |
|---|---|---|---|---|
| `FinalDating.Api.Website` | `http://localhost:5150` | Public web client | Auth, Profiles, Discovery, Matches, Chat, Subscriptions, Safety, Feedback | `/hubs/chat`, `/hubs/presence` |
| `FinalDating.Api.Admin` | `http://localhost:5151` | Admin & moderation | Auth, **AccessControl**, Profiles, Safety, Feedback | — |
| `FinalDating.Api.App` | `http://localhost:5152` | App/mobile client | Auth, Profiles, Discovery, Matches, Chat, Subscriptions, Safety, Feedback | `/hubs/chat`, `/hubs/presence` |

### Key Platform & Module Route Prefixes

- **Platform:** `GET /api/platform/health` (public), `GET /api/platform/modules` (auth), `POST /api/logs`
- **Auth:** `api/auth/{login, register, check-username, refresh, logout, me}`
- **Profiles:** `api/profiles`, `api/profiles/me`, `api/profiles/me/photos`, `api/profiles/catalog/interests`
- **Discovery:** `api/discovery/feed`, `api/discovery/preferences`
- **Matches:** `api/matches/swipe`, `api/matches/likes`, `api/matches/requests`, `api/matches/notifications`
- **Chat:** `api/chat/conversations`, `api/chat/keys`, SignalR `/hubs/chat` & `/hubs/presence`
- **Subscriptions:** `api/subscriptions/{plans, current, subscribe}`
- **Safety:** `api/safety/{reports, blocks, members}`, `api/safety/admin/reports`
- **Feedback:** `api/feedback`, `api/feedback/admin`
- **Admin Access:** `api/admin/access`, `api/admin/access/photos/pending`

> **Note:** Every `/api/*` request (except `/api/platform/health`) must include the matching header: `X-FinalDating-Portal: Website | Admin | App`.

---

## Frontend Highlights

- **Stack:** **Angular 21.2**, **TypeScript 5.9**, **RxJS 7.8**, **Tailwind CSS v4**, **DaisyUI v5**, **@microsoft/signalr 10**, and **Vitest 4** for unit tests.
- **UI & UX:** Responsive desktop sidebar + mobile bottom navigation, theme switcher, confirm dialogs, toast notifications, paginator, and floating bug/feedback modal.
- **Routing & Guards:** Lazy-loaded routes protected by `authGuard` and `adminGuard`, plus `*hasPermission` directive for fine-grained UI gating.
- **Routes:** `/auth/login`, `/auth/register`, `/discover`, `/matches`, `/chat`, `/profiles/me`, `/subscriptions`, `/safety`, `/admin`, `/not-authorized`.

---

## Demo Accounts & Subscription Plans

On first startup, `DbSeeder` automatically initializes roles, portal/role permissions, subscription plans, and demo accounts (with an active match and conversation between `alex` and `maya_sharma`, plus a pending Super Like request from `zara_khan`).

### Seeded Accounts

| Username | Password | Roles | Plan / Notes |
|---|---|---|---|
| `alex` | `Demo@123` | `Member` | `GOLD` plan, matched with `maya_sharma` |
| `admin` | `Admin@123` | `Admin`, `Moderator` | Full access to Admin Portal & moderation queues |
| `maya_sharma` | `Demo@123` | `Member` | `FREE` plan, matched with `alex` |
| `priya_nair` | `Demo@123` | `Member` | `FREE` plan |
| `zara_khan` | `Demo@123` | `Member` | `FREE` plan, pending Super Like to `alex` |
| `kabir_mehta` | `Demo@123` | `Member` | `FREE` plan |

### Seeded Subscription Plans

| Code | Name | Monthly Price | Daily Likes | Super Likes / Week | See Who Liked You |
|---|---|---|---|---|---|
| `FREE` | Spark Free | $0 | 25 | 1 | No |
| `PLUS` | Spark Plus | $9.99 | 100 | 5 | No |
| `GOLD` | Spark Gold | $19.99 | 1,000 | 25 | Yes |

---

## Extending FindRightPerson: Adding a New API Module & Controller

When future developers add new backend APIs, follow this modular file structure so **Portal RBAC**, **Swagger/OpenAPI**, **Audit Logging**, and **Admin Portal APIs (`/admin/apis`)** automatically recognize and control the endpoints:

### Standard Folder & File Layout

```text
api/
├── Core/FinalDating.Core/
│   ├── ApiClient/ApiEndpoints.cs             # 1. Route constants (e.g. ApiEndpoints.Events.Base = "api/events")
│   └── DTOs/AllDtos.cs                       # 2. Request / Response sealed records
└── Modules/FinalDating.Module.<Name>/
    ├── <Name>Module.cs                       # 3. IApiModule metadata + DeclaredPermissions + DI registration
    ├── Services/<Name>Service.cs             # 4. Business logic (inherit FeatureServiceBase)
    └── Controllers/<Name>Controller.cs       # 5. Endpoints (inherit EnvelopeControllerBase + [RequireApiPermission])
```

### Step-by-Step Guide

1. **Add Route Constants & DTOs** in [ApiEndpoints.cs](file:///d:/Parth/P/finle_dating_app/api/Core/FinalDating.Core/ApiClient/ApiEndpoints.cs) and [AllDtos.cs](file:///d:/Parth/P/finle_dating_app/api/Core/FinalDating.Core/DTOs/AllDtos.cs).
2. **Create `<Name>Service`** inheriting `FeatureServiceBase` and returning `ApiResult<T>`.
3. **Create `<Name>Controller`** inheriting `EnvelopeControllerBase`:
   ```csharp
   [Authorize]
   [Route(ApiEndpoints.Events.Base)]
   public sealed class EventsController(EventsService service) : EnvelopeControllerBase
   {
       [HttpGet]
       [RequireApiPermission("events.view")]
       public async Task<ActionResult<ApiResponseEnvelope<IReadOnlyList<EventDto>>>> GetAll() =>
           Envelope(await service.GetAllAsync());
   }
   ```
4. **Create `<Name>Module : IApiModule`** declaring `ModuleCode`, `SupportedPortals`, `DeclaredPermissions` (default Website/App/Admin visibility), and `ConfigureServices(...)`.
5. **Register in Portal Host(s)**: Add the `<ProjectReference>` in `FinalDating.Api.Website.csproj` (and `Admin` / `App` as needed) and chain `.AddFeatureModule<<Name>Module>(registry, mvc)` in `Program.cs`.
6. **Auto-Discovery & Admin Control**: On startup (or by clicking **↻ Sync Controllers** in `/admin/apis`), `PortalApiDiscoveryHelper` automatically scans `[RequireApiPermission]` routes, records `ControllerName` + `RoutesSummary`, and lets Admins toggle portal access live or pre-register rules via **+ Add New API**.

---

## Configuration

Each portal reads standard ASP.NET Core configuration from `appsettings.json` (or environment variables / user secrets):

| Section / Key | Purpose |
|---|---|
| `ConnectionStrings:DefaultConnection` | Optional override for the shared SQLite DB (`final_dating.db` in WAL mode by default). |
| `Jwt:Issuer`, `Jwt:Audience`, `Jwt:SigningKey` | JWT token validation & signing parameters. |
| `UrlToken:Secret` | Secret seed used by `UrlTokenProtector` to derive the AES-256-GCM key. |
| `Cors:Origins` | Array of allowed frontend origins (defaults to `localhost:4200` / `127.0.0.1:4200`). |
| `CloudinarySettings:CloudName / ApiKey / ApiSecret` | Optional cloud media storage; falls back to shared local `/uploads` when unset or placeholder. |
| `Smtp:Host / Port / Username / Password / FromName / ToEmail` | Optional MailKit SMTP configuration for feedback report emails. |

---

## Getting Started & Testing

### Prerequisites
- **.NET 9 SDK**
- **Node.js 20+** and **npm**

### Backend (Build, Test & Run)

```powershell
# Build entire solution
dotnet build api/FinalDating.sln

# Run unit & integration tests (xUnit + FluentAssertions + NSubstitute)
dotnet test api/FinalDating.sln

# Run all 3 portals (in separate terminals)
dotnet run --project api/Portals/FinalDating.Api.Website/FinalDating.Api.Website.csproj
dotnet run --project api/Portals/FinalDating.Api.Admin/FinalDating.Api.Admin.csproj
dotnet run --project api/Portals/FinalDating.Api.App/FinalDating.Api.App.csproj
```

### Frontend (Install, Run & Test)

```powershell
cd frontend
npm install
npm start                    # Serves on http://localhost:4200
npm test -- --watch=false    # Runs Vitest unit tests
npm run build                # Production build
```

---

## Production Hardening Checklist

Before deploying FindRightPerson outside local development, update the following defaults:

- [ ] Replace placeholder `Jwt:SigningKey` and `UrlToken:Secret` with cryptographically strong secrets stored in a secret manager / environment variables (never committed to source control).
- [ ] Enforce **HTTPS** and set `Secure = true` on the `refreshToken` cookie.
- [ ] Configure `Cors:Origins` with your exact production domain(s) only.
- [ ] Configure real **Cloudinary** (or object storage) and **SMTP** credentials.
- [ ] Evaluate moving from SQLite to PostgreSQL / SQL Server if running multiple horizontal API replicas.
- [ ] Add automated secret scanning, container hardening, and a reverse proxy (e.g., Nginx / Cloudflare) in front of the portals.
- [ ] Disable or restrict seeded demo accounts in non-development environments.
