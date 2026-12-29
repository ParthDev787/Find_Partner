# FindRightPerson — Test Accounts & QA Credentials

> **Local Development / QA Only:** These accounts are strictly for local testing on `http://localhost:4200`. Sign in using each account's unique **`@username`** (not email). Email is optional and **hidden from other users by default** (toggle visibility ON/OFF in **My Profile**). Disable or remove seeded/QA accounts before deploying to production.

## Local URLs

| Service | URL |
|---|---|
| **Frontend Website** | `http://localhost:4200` |
| **Website API Portal** | `http://localhost:5150` |
| **Admin API Portal** | `http://localhost:5151` |
| **App API Portal** | `http://localhost:5152` *(stopped when running Website + Admin only)* |

---

## 1. Default Seeded Accounts (`DbSeeder`)

| Username | Email | Password | Role(s) | Plan | Notes |
|---|---|---|---|---|---|
| `admin` | `admin@finaldating.local` | `Admin@123` | `Admin`, `Moderator` | `GOLD` | Full access to Admin & Moderation Portal (`/admin`) |
| `alex` | `alex@finaldating.local` | `Demo@123` | `Member` | `GOLD` | Matched with `maya_sharma`; pending Super Like from `zara_khan` |
| `maya_sharma` | `maya@finaldating.local` | `Demo@123` | `Member` | `FREE` | Matched with `alex` |
| `priya_nair` | `priya@finaldating.local` | `Demo@123` | `Member` | `FREE` | Seeded profile (Navi Mumbai) |
| `zara_khan` | `zara@finaldating.local` | `Demo@123` | `Member` | `FREE` | Sent Super Like request to `alex` (Pune) |
| `kabir_mehta` | `kabir@finaldating.local` | `Demo@123` | `Member` | `FREE` | Seeded profile (Mumbai) |

---

## 2. QA Test Accounts (10 Created — Kept in DB)

All 10 QA accounts use role **`Member`** and password **`QaTest@123`**.

| # | Username | Full Name | Email | Password | Role | Plan | City | Matches / QA State |
|---|---|---|---|---|---|---|---|---|
| 1 | `qa_arjun` | Arjun Patel | `qa_arjun@test.local` | `QaTest@123` | `Member` | `GOLD` | Mumbai | Matched with `qa_neha` & `qa_ananya`; custom interest `Cricket`; SignalR chat & E2EE key; submitted Feedback ticket |
| 2 | `qa_neha` | Neha Verma | `qa_neha@test.local` | `QaTest@123` | `Member` | `PLUS` | Mumbai | Matched with `qa_arjun`; live SignalR chat & stress test |
| 3 | `qa_rohan` | Rohan Desai | `qa_rohan@test.local` | `QaTest@123` | `Member` | `FREE` | Pune | Matched with `qa_diya`; filed **Spam** report against `qa_diya` (`Pending`); SignalR stress test |
| 4 | `qa_ananya` | Ananya Rao | `qa_ananya@test.local` | `QaTest@123` | `Member` | `FREE` | Mumbai | Matched with `qa_arjun` (Super Like); chat seeded |
| 5 | `qa_vikram` | Vikram Singh | `qa_vikram@test.local` | `QaTest@123` | `Member` | `FREE` | Delhi | Matched with `qa_meera`; filed **Other** report (`Mismatch in age/city details`, `Pending`); blocked by `qa_sidd` |
| 6 | `qa_diya` | Diya Kapoor | `qa_diya@test.local` | `QaTest@123` | `Member` | `FREE` | Bengaluru | Matched with `qa_rohan`; pending Super Like from `qa_sidd`; SignalR stress test |
| 7 | `qa_karan` | Karan Joshi | `qa_karan@test.local` | `QaTest@123` | `Member` | `FREE` | Ahmedabad | Matched with `qa_tara` (Super Like); filed **Harassment** report (`Resolved` by Admin) |
| 8 | `qa_meera` | Meera Iyer | `qa_meera@test.local` | `QaTest@123` | `Member` | `FREE` | Chennai | Matched with `qa_vikram`; custom interest `Dancing` |
| 9 | `qa_sidd` | Siddharth Shah | `qa_sidd@test.local` | `QaTest@123` | `Member` | `FREE` | Surat | Sent Super Like to `qa_diya`; active **Block** on `qa_vikram` (unblocked `qa_rohan`) |
| 10 | `qa_tara` | Tara Malhotra | `qa_tara@test.local` | `QaTest@123` | `Member` | `FREE` | Jaipur | Matched with `qa_karan`; chat seeded |

---

## 3. Quick Test Scenarios

1. **Multi-Account Theme Isolation:** Log in as `qa_arjun` → pick `dark` theme → Log out (login screen stays `popglass`) → Log in as `qa_neha` (stays `popglass`, pick `valentine`) → Log back in as `qa_arjun` (restores `dark`).
2. **Real-Time SignalR Chat:** Open two browser windows (`qa_arjun` and `qa_neha`), go to `/chat`, and send rapid messages back and forth — verify instant delivery, zero duplicates, typing indicator, and `✓✓ Read` ticks.
3. **Safety Report (`Other` Issue) → Admin Portal:** In `/chat`, click **Report** → choose **Other (specify issue)** → enter issue + description → submit. Then log in as `admin` / `Admin@123` at `/admin` → **Safety** tab to review & resolve/dismiss.
4. **Custom Interests:** Go to `/profiles/me` → click **`+ Add`** next to Interests → type any new interest → **Save Changes**.
5. **Discover Filters & Clear:** On `/discover`, adjust Age / Gender / Distance → **Apply**, then click **`Clear Filters`** to reset to defaults.
6. **Sidebar Features:** Test **Search** (`/search`), **Visit** (`/visits`), **Favourite** (`/favourites`), **Cams** (`/cams`), live unread **Message** badge, and **VIP Members** quick preview.
