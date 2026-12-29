# SparkMatch (`finle_dating_app`)

Modular full-stack dating and end-to-end encrypted real-time chat platform built by combining the best capabilities of **find-partner**, **Learn_DatingApp**, and **Self_Host_Chat** with zero duplicated code.

## Architecture Highlights

### Modular .NET 9 Backend (`api/`)
- **Centralized Build & Package Management:** `Directory.Build.props` & `Directory.Packages.props`
- **`FinalDating.Core`:** Contracts, DTOs, `ApiResult<T>`, `UrlTokenProtector` (AES-256-GCM GUID URL tokens), `GeoDistanceHelper`, `ValidationHelper`
- **`FinalDating.Data`:** **EF Core 9 + ASP.NET Core Identity + SQLite (WAL mode)** with unified UTC conversions, photo moderation query filter, and automatic `DbSeeder`
- **`FinalDating.Shared`:** Single shared `PortalHostExtensions` bootstrapper (eliminating duplicated `Program.cs` code), Serilog rolling logs (`X-Correlation-Id`), Kestrel DoS caps, Rate Limiting (`Global`/`Auth`/`Report`), Security Headers, SignalR `PresenceHub` + `PresenceTracker`, `MediaStorageService` (Cloudinary + shared local `/uploads`), and `LogsController`
- **9 Self-Contained Modules (`api/Modules/`):**
  1. `Auth` — Identity registration (`18+`, strong password), JWT + `HttpOnly` refresh token rotation
  2. `Profiles` — Profile management, interests, multi-photo upload (with moderation approval), server-side paging/filtering
  3. `Discovery` — Persisted discovery preferences, Haversine distance & compatibility feed
  4. `Matches` — Swipe quotas by subscription plan, match requests (Accept/Reject), likes (`i-like`/`liked-me`/`mutual`), notifications
  5. `Chat` — SignalR real-time `ChatHub` + typing/read receipts + **E2EE public key exchange & ciphertext payload support**
  6. `Subscriptions` — `FREE`, `PLUS`, `GOLD` plans & live quota tracking
  7. `Safety` — Matched-only safety reporting, user blocking, moderator resolution queue
  8. `Feedback` — Multipart bug/feedback reports (≤3 images ≤200 KB + 1 video ≤25 MB), local backup + MailKit SMTP
  9. `AccessControl` — Portal/Role/User RBAC matrix + Admin/Moderator photo approval queue
- **3 Portal Hosts (`api/Portals/`):**
  - `FinalDating.Api.Website` (`http://localhost:5150`)
  - `FinalDating.Api.Admin` (`http://localhost:5151`)
  - `FinalDating.Api.App` (`http://localhost:5152`)

### Modular Angular 21 Frontend (`frontend/`)
- **Angular 21.2 + Tailwind CSS v4 + DaisyUI v5** (22 themes switcher, responsive desktop sidebar + mobile bottom bar)
- **Single Shared `PortalApiService`** + automatic JWT `401` refresh interceptor + correlation logging
- **Signal-style Web Crypto E2EE (`CryptoService`):** ECDH P-256 + HKDF-SHA256 + AES-256-CBC + HMAC-SHA256 over live SignalR `/hubs/chat` and `/hubs/presence`
- **Floating Bug/Feedback Modal** & **Admin Moderation Portal**

## Demo Seed Accounts
| Username | Password | Role |
|---|---|---|
| `alex` | `Demo@123` | `Member` (Gold plan, matched with `maya_sharma`) |
| `admin` | `Admin@123` | `Admin`, `Moderator` |
| `maya_sharma`, `priya_nair`, `zara_khan`, `kabir_mehta` | `Demo@123` | `Member` |

## Running Locally

### Backend
```powershell
dotnet build api/FinalDating.sln
dotnet test api/FinalDating.sln
dotnet run --project api/Portals/FinalDating.Api.Website/FinalDating.Api.Website.csproj
dotnet run --project api/Portals/FinalDating.Api.Admin/FinalDating.Api.Admin.csproj
dotnet run --project api/Portals/FinalDating.Api.App/FinalDating.Api.App.csproj
```

### Frontend
```powershell
cd frontend
npm install
npm start
npm test -- --watch=false
```
