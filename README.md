# Berean

Berean is a scripture notes app focused on verse by verse note taking, emphasizing careful and intentional notes based on the text. Inspired by Acts 17:11 where the Bereans are described as eagerly examining the scriptures, this app invites Christians to do the same, methodically studying God's word verse by verse, and recording down the insights God grants.

**Features**

- Passage reader with chapter navigation and tabbed workspaces
- Verse-linked notes, including multi-verse ranges: open one, drag across several, or use Expand all
- Tag notes for later search and categorization, as well as link notes to other verses.
- Full-text note search with tag filters and scripture context
- Tag catalog with starter tags, custom tags, and category colors
- Import notes from `.xlsx` or `.zip` workbooks
- Guided tutorial tours for the main workflow and advanced search

**Berean for Mac**

All of Berean, in its own app on your Mac. Download the latest version from [berean.nathanconnor.dev/download](https://berean.nathanconnor.dev/download), or directly at:

https://github.com/natyconnor/berean-desktop/releases/latest/download/Berean.dmg

Open `Berean.dmg`, drag Berean into Applications, then open it and sign in with Google.

**Berean on iPad**

Open [berean.nathanconnor.dev](https://berean.nathanconnor.dev) in Safari, tap Share, then **Add to Home Screen**. Berean gets its own icon and opens full screen. It updates with the website and needs an internet connection.

**Integrations And Keys**

- Convex (database, serverless functions, auth): requires a Convex deployment and the frontend `VITE_CONVEX_URL`
- Convex Auth + Google OAuth: requires a Google OAuth Client ID and Client Secret configured in the Convex environment
- ESV API (scripture text): requires `ESV_API_KEY` in the Convex environment
- Vercel (optional deploy): uses `npx convex deploy` during build via `vercel.json`

**Local Setup**

1. Install dependencies.
   ```bash
   pnpm install --frozen-lockfile
   ```
1. Create or attach a Convex deployment.
   ```bash
   npx convex dev
   ```
1. Configure frontend environment variables.
   Create `.env.local` with:
   ```env
   VITE_CONVEX_URL=https://<your-deployment>.convex.cloud
   ```
1. Configure Convex environment variables (Dashboard or CLI).
   - `ESV_API_KEY`: from api.esv.org.
   - `SITE_URL`: your app base URL; `http://localhost:5173` in dev.
   - `JWT_PRIVATE_KEY` and `JWKS`: the keys that sign sessions. `npx @convex-dev/auth` generates and sets them, and asks for `SITE_URL`.
   - `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET`: your Google OAuth client ID and secret.

   Convex sets `CONVEX_SITE_URL` itself; don't set it.
   On a local deployment with no Convex account, `node scripts/setup-convex-auth.mjs` sets everything but the Google values (`ESV_API_KEY` only when your shell has it).
   To use the sample data buttons in dev, also run `pnpm exec convex env set BEREAN_ALLOW_PREVIEW_SEED 1` (previews get it automatically; never set it on production).

1. Run the app.
   ```bash
   pnpm dev
   ```

**Testing**

- `pnpm test`

**Notes On Import Format**

- One Bible book per file, one chapter per sheet, one verse per row.
