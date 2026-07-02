# Springs Cup · springscup.com

Cross-church dodgeball tournament signup site for middle and high school students.
Single-file site, GitHub Pages deploy, optional Google Sheet backend, **$25 cash at the door** (no online payment).

```
springs-cup/
├── index.html      ← the entire website (1 file)
├── backend.gs      ← Google Apps Script code for the backend (optional)
├── CNAME           ← tells GitHub Pages to use springscup.com
└── README.md       ← you are here
```

**Event:** Saturday · August 22 · Springs Church · Doors 9A · First whistle 10A · Entry $25 cash at the door.

---

## Phase 1 · Get the site live (10 min)

Deploy to GitHub Pages with browser-only storage. Fully playable, but data only
persists in the visitor's browser until Phase 2.

1. **Create the repo.** Go to <https://github.com/new>:
   - Name: `springs-cup`
   - Public
   - Don't add a README (we already have one)
   - Create repository

2. **Upload these files.** From this folder:
   - `index.html`
   - `backend.gs`
   - `CNAME`
   - `README.md`

   Drop them into the repo via `Upload files` on the GitHub web UI, or:

   ```bash
   cd ~/Desktop/springs-cup
   git init -b main
   git remote add origin git@github.com:joshuagarner11/springs-cup.git
   git add .
   git commit -m "Initial Springs Cup site"
   git push -u origin main
   ```

3. **Turn on Pages.** Repo → Settings → Pages:
   - Source: `Deploy from a branch`
   - Branch: `main` / root (`/`)
   - Save

4. **Wait ~1 minute,** then visit `https://joshuagarner11.github.io/springs-cup/`.
   You should see the site. The custom domain comes online in Phase 3.

---

## Phase 2 · Wire up the real backend (20 min, optional)

Connect a Google Sheet so registrations from any device show up for everyone.
Skip this if you're fine collecting registrations only in the captain's browser
and using a paper roster on game day.

1. **Create a Google Sheet** named `Springs Cup Registrations`.
2. In that Sheet: **Extensions → Apps Script**.
3. Delete the default code. Paste the entire contents of `backend.gs`.
4. At the top of the script, edit:
   - `SITE_URL` — leave as `https://springscup.com/` (or set to your `*.github.io` URL if the custom domain isn't live yet).
   - `SHEET_NAME` — only change if you want a different tab name.
5. Click **Save**.
6. **In the function dropdown** at the top of the editor, **select `setupSheet`**, then click **Run**. Authorize when prompted. This creates the header row.
7. Click **Deploy → New deployment**:
   - Gear icon → **Web app**
   - Description: `Springs Cup backend`
   - Execute as: **Me**
   - Who has access: **Anyone**
   - Click **Deploy**, then copy the **Web app URL**.
8. In `index.html`, find:
   ```js
   BACKEND_URL: '',
   ```
   Paste your Web app URL between the quotes.
9. Commit and push. Wait ~1 min for Pages to rebuild.

**Verify:** Open your site, register a test squad, then check the Sheet — the row should appear.
Open the site in a different browser; the squad should show on the **Squads** page.
The captain address should also receive a confirmation email (check spam the first time).

### Updating the backend later (URL stays the same)

When `backend.gs` changes in this repo, saved edits in the Apps Script editor do
**not** go live until you deploy a new *version*:

1. Open the Sheet → Extensions → Apps Script. Paste the new `backend.gs`. Save.
2. **Deploy → Manage deployments → ✏️ Edit → Version: "New version" → Deploy.**
3. Re-authorize if prompted (the confirmation email needs Mail permission).
4. Verify: open `YOUR_WEB_APP_URL?action=ping` — it should return the new version number.

Do **not** use "New deployment" for updates — that creates a *different* URL and
the site will keep talking to the old one.

---

## Phase 3 · Point springscup.com at the site (10 min)

You bought the domain through Namecheap. Here's how to wire DNS to GitHub Pages.

### A · Set Namecheap DNS records

1. Log into <https://ap.www.namecheap.com> → **Domain List** → click **Manage** next to `springscup.com`.
2. Tab: **Advanced DNS**.
3. **Delete any existing records** that point the apex (`@`) or `www` somewhere
   (Namecheap default parking page, URL redirects, etc).
4. **Add these 5 records:**

   | Type      | Host  | Value                  | TTL       |
   | --------- | ----- | ---------------------- | --------- |
   | A Record  | `@`   | `185.199.108.153`      | Automatic |
   | A Record  | `@`   | `185.199.109.153`      | Automatic |
   | A Record  | `@`   | `185.199.110.153`      | Automatic |
   | A Record  | `@`   | `185.199.111.153`      | Automatic |
   | CNAME     | `www` | `joshuagarner11.github.io.` | Automatic |

   > Those four IPs are GitHub's official Pages anycast addresses. Don't substitute.
   > The CNAME value must end with the trailing dot if Namecheap shows one.

5. Save. DNS usually propagates in 5–30 minutes.

### B · Tell GitHub about the domain

1. Repo → **Settings → Pages**.
2. Under **Custom domain**, enter `springscup.com` → **Save**.
3. Wait until GitHub shows a green ✓ next to the domain.
4. Tick **Enforce HTTPS** once it's available (can take up to 24h for Let's Encrypt).

### C · Verify

- `dig +short springscup.com` should return the four `185.199.*` IPs.
- `https://springscup.com/` should load the site.
- `https://www.springscup.com/` should redirect to the apex.

---

## How registration works (since payment is at the door)

1. Captain fills out the squad roster on springscup.com.
2. Site saves squad as `LOCKED_IN` immediately (in localStorage and, if Phase 2 is set up, in the Google Sheet).
3. Backend emails the captain a confirmation (game-day details + roster) and
   sends a heads-up to `ADMIN_EMAIL` (joshua@springs.church).
4. Squad appears on the **Squads** page right away.
5. Captain sees the success page with: bring $25 cash on Sat · Aug 22 · doors 9A.
6. On game day, captains hand $25 cash to the front table and get wristbanded in.

No CCB redirect. No payment URL. No "pending" status.

---

## Customizing

All copy and config lives in `index.html`. Quick spots:

- **Contact email:** search `CONTACT_EMAIL` near the top of the script.
- **Max squads / fee / roster size:** the `CONFIG` object near the top of `<script>`.
- **Event date/time:** edit `CONFIG.EVENT_AT` — the hero countdown reads from there.
- **Church list:** auto-populates as squads register (the `<datalist>` on the form).
  No pre-seeding needed.

---

## Ops notes

- **Before each tournament:** clear old squads. Open the Sheet → delete data rows,
  or in Apps Script: Run → `debug_deleteAllTeams`.
- **Day of the tournament:** the Sheet (or localStorage on the captain's phone) is your roster.
  Sort by squad name, print, hand to the check-in volunteer. Cross off names as cash comes in.
- **After:** archive (File → Make a copy → rename with year). Clear rows for the next run.

---

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| **"Could not load squads"** toast | `CONFIG.BACKEND_URL` wrong. Open it directly in a browser — should return `{"teams":[]}`. |
| **Squads register but don't show in other browsers** | `CONFIG.BACKEND_URL` is empty — site falls back to localStorage. Set up Phase 2 to fix. |
| **springscup.com loads to "404 Not Found"** | DNS hasn't propagated yet, or GitHub Pages hasn't picked up the CNAME yet. Wait, then re-save the custom domain in repo settings. |
| **springscup.com loads but no HTTPS** | Cert issuing in progress (up to 24h after DNS resolves). After it's available, tick "Enforce HTTPS". |
| **No confirmation email arrives** | Deployed Apps Script is an old version (see "Updating the backend later"), or Mail permission wasn't authorized — run `debug_testEmail` from the editor to check. Also check spam. |
| **Tailwind warning in console about CDN** | Expected — we use the Tailwind CDN to keep this a single-file site. Fine for this scale. |
| **Countdown shows wrong time** | `CONFIG.EVENT_AT` is set to Mountain time (`-06:00` MDT). Adjust if needed. |

---

Hosted by Springs Church. No mercy promised.
