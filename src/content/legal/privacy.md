# Privacy Policy

**Effective date:** December 29, 2026

**Operator:** Nathan Connor (“we,” “us,” or “our”) operates **Berean** at [https://berean.nathanconnor.dev](https://berean.nathanconnor.dev) (the “Service”).

This policy describes how we collect, use, and share information when you use the Service.

## Summary

- You sign in with **Google**. We store your study data (such as notes, drafts, tags, verse links, highlights, hearts, memorization and practice history, and settings) in **Convex**.
- If you send us **feedback**, we store what you write. Bug reports can also include a **screenshot** and recent **activity logs** from the app.
- Some data is kept **in your browser**, including copies of unfinished notes.
- Scripture text is fetched from the **ESV API** (Crossway) and shown in the app with required attribution.
- We do **not** use third-party analytics cookies as part of this codebase.
- You can **delete your account and all associated data** at any time from **Settings** (see “Your choices and rights” below).

## Information we collect

### Account and authentication

- When you choose **Sign in with Google**, **Google** shares profile details with our authentication provider according to your Google account settings. We typically receive identifiers such as **email address**, **name**, and **profile image URL**, and we associate them with your Convex Auth user record.
- **Convex** (Convex Auth) issues and validates sessions and stores auth-related tables required for login.

### Content and activity you provide

We store the following categories of data to provide notes, search, memorization, and related features:

- **Notes:** text content, optional structured note bodies, tags, and creation/update timestamps.
- **Note drafts:** the text, tags, and verses of notes you have started but not finished. Drafts are saved automatically as you type, so they can be on our backend before you choose to save the note.
- **Tags:** custom and starter tags, display labels, whether a tag is starter or custom, optional category color preferences, and usage timestamps.
- **Settings:** onboarding and tutorial completion timestamps, which tips you have seen or dismissed, starter tag category colors, and related preferences.
- **Verse references and relationships:** Bible book, chapter, and verse ranges you link to notes; links between notes and verses; cross-verse links you create.
- **Highlights:** book, chapter, verse, character offsets within displayed passage text, highlight color, and timestamps.
- **Hearts:** the verses and passages you heart, and when.
- **Memorization and packs:** the verses and passages you choose to memorize, your progress and review schedule for each, and the packs you create, including their names and verses.
- **Practice history:** for each try, the verse or passage, how you practiced, your accuracy, how long it took, and when, plus daily practice totals. We don’t keep the text you type in a try, with one exception: when you miss a verse that is due for review, we may keep your answer until that try is counted or replaced, normally within about a day.
- **Year in Review:** yearly totals worked out from your activity, and whether you have opened or dismissed that year’s review. If you write a letter in Year in Review, it is saved only in your browser and is not sent to us.
- **Feedback:** what you write, the page address you were on (which can include a search you typed), and your browser’s user agent. **Bug reports** can also include a **screenshot** of the app, which shows whatever is on screen, such as your notes, and **logs** of about the last minute of activity in the app.
- **Import:** if you import notes from a workbook (`.xlsx` / `.zip`), your browser parses the file and sends **structured note rows** to our backend; that content is stored like other notes.

### Automatically collected technical data

- **Hosting:** our frontend is served from **Vercel**. Vercel may process standard HTTP metadata (such as IP address, user agent, and request logs) according to [Vercel’s privacy policy](https://vercel.com/legal/privacy-policy).
- **Backend:** **Convex** processes queries, mutations, and actions when you use the app, including full-text search over your note content.
- **Time zone and devices:** we store your **time zone** so that notes, highlights, and practice count toward the right day. We also store a **random ID** for each browser or desktop app you use, with the times it last connected, to check that its clock is right. The ID is not based on your hardware and is not used for advertising.
- **Fonts:** the app loads fonts from **Google Fonts**, so your browser sends Google standard HTTP metadata (such as your IP address and user agent).
- **Desktop app:** the desktop app checks **GitHub** for updates and downloads them from there, so GitHub receives standard HTTP metadata.

### Storage on your device

The app keeps some data in your browser, or in the desktop app:

- **Local storage** stays until it is replaced or removed. It holds your sign-in session, copies of unfinished notes, your theme and reading preferences, open tabs, your last search, progress in today’s practice session, your Year in Review letter, and the random device ID described above.
- **Session storage** is normally cleared when you close the tab. It holds short-lived state, such as an in-progress guided tour, the last page you visited, and Scripture text you have already loaded.

Signing out or deleting your account does not clear all of this data. To remove it, clear the site data for Berean in your browser settings.

### Scripture text (ESV)

- Passage text is retrieved from the **ESV API** via our server environment. Display of ESV text is subject to **Crossway’s ESV API terms** and uses the copyright and permission notices provided with the API response and shown in the app.

## How we use information

We use the information above to:

- Authenticate you and keep your account secure.
- Store, display, sync, and let you search your notes and related study data.
- Run full-text search and verse linking features you request.
- Schedule your memory reviews and show your progress, practice history, and Year in Review.
- Read and act on the feedback you send, improve reliability, and fix bugs.

We **do not sell your personal information**.

## Sharing with service providers

We rely on processors that help us run the Service:

- **Convex:** database, file storage, authentication backend, and server functions
- **Vercel:** hosting and deployment of the web app
- **Google:** OAuth sign-in and fonts
- **Crossway / ESV:** Scripture text via the ESV API
- **GitHub:** desktop app downloads and updates

Each provider processes data under its own terms and privacy policy.

## Retention

We retain your account and study data until you delete your account or we delete it as described in this policy. This includes feedback you send, along with any screenshot and logs. After you complete **Delete account** in the Service, we close your account right away and then remove the rest of your records from our Convex database without undue delay.

## Your choices and rights

- You may disconnect or revoke Google access from your Google account settings (your Berean data remains until you delete your account in Berean or contact us).

- **Self-serve account and data deletion:** while signed in, open **Settings** and use **Delete my account**. You will be asked to confirm in a dialog. When you confirm, we **permanently delete**:
  - your **user profile** and **Google OAuth–linked auth records** (sessions, accounts, and related auth tables used by Convex Auth);
  - all **notes**, **note drafts**, **tags**, **user settings**, **verse references**, **links between notes and verses** (including inline links), **cross-verse links**, **highlights**, and **hearts** stored under your account;
  - your **packs**, **memorization progress**, **practice history**, and **Year in Review** totals;
  - your **time zone** and **device records**;
  - the **feedback** you sent, including screenshots and logs.

  You are **signed out** afterward. This action **cannot be undone**. Data kept in your browser is separate (see “Storage on your device” above).

- **If you cannot access your account** (for example, you lost Google access) but need help, email **nathan.d.connor@gmail.com** and we will try to verify your request and assist where we reasonably can.

## Children

The Service is **not directed at children under 13**, and we do not knowingly collect personal information from children under that age. If you believe we have collected such information, contact nathan.d.connor@gmail.com so we can delete it.

## Contact

Questions or requests regarding this policy: **nathan.d.connor@gmail.com**
