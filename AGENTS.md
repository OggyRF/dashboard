<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Project notes

- Read README.md first. The architecture plan (linked there) is the source of truth for scope and phases; Aarif approves each phase.
- Business logic goes in `src/services/`; actions and pages stay thin. Check permissions with `can()` and write an audit row in the same transaction for every change.
- When access rules change, update both `src/lib/auth/permissions.ts` and the hand-written matrix in `tests/permissions.test.ts`.
- Run `npm run lint`, `npm run typecheck` and `npm test` before committing.

## Release policy

- Work in OggyRF/dashboard. Start each change by fetching main and preview, reading the open PR and checking for outstanding work. Keep unrelated branches, including experimental Search Console work, separate. Never force-push, rewrite history or silently discard changes.
- Push reviewed development commits to preview only. For concurrent work use a topic branch and integrate into preview intentionally. The Hostinger preview app builds preview at https://preview.team.hidigital.co.in. Production at https://team.hidigital.co.in tracks main. Do not touch the root website, other sites or DNS during development.
- Open or update a draft PR from preview to main. Include the exact SHA, test results, preview URL, migration impact and rollback commit. Only the owner merges after checking that specific revision. Never push directly to main, merge automatically, or treat a previous approval as approval for new commits. Keep preview after merge. Merge main back into preview normally before starting the next change.
- Require the GitHub CI job named check on the latest PR head with an up-to-date base. Resolve failures on preview. Check the Hostinger revision, HTTPS, /api/health, login and changed screens after each deployment. A green build alone does not verify database access.
- The repository is public. Never publish real records, connection strings, session data, exported WhatsApp messages, tokens, environment files or credentials in commits, PRs, screenshots or logs.

## Architecture and data boundaries

Next.js 16 App Router and React with TypeScript, Tailwind and Prisma 7 on PostgreSQL. Use Node 22, npm ci, and npm run build (Webpack). Routes are in src/app, reusable UI in src/components, mutations in src/server/actions and business logic in src/services. Pure calculations and auth helpers live in src/lib. Prisma models and migrations live in prisma. Never edit generated Prisma files.

- Login uses secure host-only cookies. Sessions expire after 12 idle hours or seven days total. Enforce identity, role, resource scope and client assignments on the server. UI visibility and proxy redirects are insufficient. Keep the first-owner setup closed after bootstrap.
- OWNER manages users, corrections, leave approvals, holidays, settings, audits and permanent deletion. STRATEGY has team read access and broad client visibility. EXECUTION handles assigned work, QA and planning within scope. OFFPAGE handles assigned checklist work. Follow the exact can() matrix and service-level checks. Owner and Strategy can manage Google connections. Never widen roles implicitly.
- Preserve leave calendars, private owner messages, client assignments, daily tasks, off-page checklists, QA, chat and files, notifications, reports, rankings, strategy, Google Search Console and Analytics, and website checks. Test changed flows across relevant roles.

## Attendance

- Asia/Kolkata calendar dates and server time govern attendance. Owners do not punch. Desktop users send a 60-second heartbeat. Show a connection warning after three minutes and stop working sessions after more than ten minutes of silence at their last signal. Breaks are exempt. The daily break allowance is 60 minutes.
- Preserve ordered login, break start, break end and logout events. Use effectiveEvents and summarizeDay. Do not overwrite original punches. Corrections require an owner, a reason and an audit entry. Distinguish estimated corrections from recorded times. Preserve leave, holidays, overnight dates, monthly totals and historical reports.
- Work reports are required from 2026-12-09. Missing reports can block the next login. Only an authorized owner may explicitly waive a past report with a reason. Preserve end-of-day processing and avoid duplicate jobs.

## Environments and verification

- Preview data is synthetic unless the owner asks for a copy of live data (first asked 26 Dec 2026). A copy may only be on preview while PREVIEW_PIN is set there; never commit the PIN or any of that data.
- The preview app uses DASHBOARD_ENV=preview, APP_URL and APP_DOMAIN for the preview host and a dedicated non-admin preview database role. Never attach production secrets, production Google accounts, worker or cron to preview. A schema-only branch has empty migration history. Verify schema equivalence and baseline existing migrations before applying future changes there. Never reset production or copy its data to preview.
- Production secrets stay in Hostinger. Preserve DATABASE_URL, TOKEN_ENCRYPTION_KEY, Google OAuth settings, CRON_SECRET and any optional integration keys. Keep one production daily schedule at 19:30 UTC. Do not reactivate Vercel deployments or cron. Never run demo-seed against a hosted database.
- Use a disposable local or CI PostgreSQL database for tests. Check both DATABASE_URL and TEST_DATABASE_URL before running npm test. Run lint, typecheck, tests and a production build. Review Prisma migrations separately. Prefer additive, backward-compatible migrations and require owner approval and a verified recovery point before production schema changes.

## Rollback

1. Record the current production SHA, environment key names, schema revision and deployment before release. Keep credentials private. Stop additional merges during an incident.
2. Revert the offending commit on a recovery branch from main (git revert -m 1 for a merge commit, git revert for a squash). Validate the result on preview without incorporating unrelated changes. Compare against the recorded good tree. Run CI, then have the owner merge the recovery PR into main. If preview has pending work, preserve it on a separate branch before staging a recovery.
3. Confirm Hostinger marks the expected commit current. Verify TLS, health, authentication, attendance read views, Google status and the single production schedule. Record the outcome. Reverting code does not revert database changes. Never roll back live records as part of a code rollback. For incompatible schemas use a reviewed forward fix or verify recovery on a separate branch before any explicitly authorized restore.
