# Archived deployed Worker source snapshot

These eight fragments are an immutable export of the Cloudflare Worker before the final dual-session CSRF hardening.

- The authoritative current source is `worker/src/index.js`.
- The archive is retained for audit/forensic comparison only.
- The manual assembly workflow writes the archive to `/tmp` and never overwrites the current Worker source.
- Production and Preview currently use the updated source with dual-session CSRF validation.

