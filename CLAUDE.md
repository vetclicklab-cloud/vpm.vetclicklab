# CLAUDE.md

Instructions for Claude Code agents working in this repo.

## How we work

Every change goes through these steps, in order:

1. **Plan:** say what will change, which workflows it touches (auth, dashboard,
   schedule, patients/clients, records/encounters, billing, inventory,
   communications, settings, client portal), how it will be tested, and how to
   roll it back. Get approval before building.
2. **Build with tests:** write or update a test that fails first, then make it
   pass. Prefer tests of behaviour (rendered output, API/tRPC results, database
   state) over tests that read source text.
3. **Check it works:** `pnpm type-check`, `pnpm test` and `pnpm build` must
   pass. For UI work, also run the touched pages in a browser.
4. **Check how it looks:** desktop (1440), tablet (834) and phone (390) widths;
   no sideways scrolling, tap targets at least 44px, readable contrast, no
   console errors.
5. **Independent review:** review the diff for bugs and security
   (authentication, practice/tenant scoping, uploads, billing, messaging, portal)
   before asking for acceptance.
6. **Acceptance:** the owner signs off.
7. **Deploy:** only when explicitly asked.

Commit in small steps on a feature branch. Never push, deploy, or change
hosted settings unless explicitly asked.

## Safety rules

- Test data only. Never use or import real clinic, patient, client or payment
  records.
- Keep SMS, email, live payments and AI providers switched off unless
  explicitly told otherwise.
- Never print, log or commit secrets, tokens, `.env` files or connection
  strings.
- Database migrations are append-only: never edit or delete an existing
  migration, and never reset, drop, truncate or reseed a shared database.
- Keep the LICENSE file and copyright notices.

## Public voice — PRs, commits, and issues

This repository is public. Pull request descriptions, commit messages and
GitHub issues are read by anyone, so write them for the clinics using
VetClickLab, not as an internal changelog:

- Frame every change by the problem it solves for the clinic.
- No customer, prospect, partner or team-member names.
- No internal specifics: deals, conversations, log or request ids, dashboard
  links, account identifiers.
- Internal plans, decision records and launch notes stay out of the repo.
  User docs, runbooks and ROADMAP.md are fine.
