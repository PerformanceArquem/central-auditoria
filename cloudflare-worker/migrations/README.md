# Identity foundation — D1

This migration is a local/homologation schema proposal. It does not create a
remote D1 database and does not import users from Supabase.

## Tables

- `audit_users`: internal authorization record; `user_id` is text in D1.
- `identity_links`: immutable issuer + Access user UUID association with a
  mutable lifecycle status (active/suspended/revoked).
- `identity_audit_events`: append-only lifecycle event history.

The active-link partial unique index ensures an internal user has at most one
active Access identity. A revoked/suspended historical link remains available
for audit. The same issuer + subject cannot be linked twice, including after
revocation; a genuinely replaced Access identity gets a new subject.

## Access identity key

Cloudflare's full identity response documents `user_uuid`; the application
JWT separately documents `sub`. This implementation intentionally keys on
`user_uuid` from `ctx.access.getIdentity()` and does not silently fall back
to email or a different claim. Email is descriptive metadata only.

## Important integration constraints

- `ctx.access` is only available on a direct Access-authenticated Worker
  invocation. It is not propagated through Service Bindings or the Static
  Assets router.
- `ACCESS_TEAM_DOMAIN` and `ACCESS_AUD` must be provisioned as Worker
  environment configuration only after the real Access application is
  identified.
- No self-service linking, automatic email matching, role assignment, or
  privilege escalation is implemented.
- The initial administrator link must be established through a separately
  authorized, audited bootstrap process; never by the first user to sign in.

## Local application

Review the SQL first, then apply only to a local D1 database. Do not use this
migration against production or create remote resources as part of this step.
