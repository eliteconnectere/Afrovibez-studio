# AfroVibez Studio — Artist Workspace Upgrade

## Product direction
AfroVibez Studio is the artist's home for creating, organising and understanding music releases. It is not the administrator's review console. Review and publication decisions remain in the separate AfroVibez Management product.

## Brand system
Use the exact listener-app tokens:
- Ink/navy: #173b72
- Blue: #1769d2
- Red: #e3293f
- White/paper: #ffffff
- Muted text: #627a98
- Borders: #dce7f5
- Light surfaces: #f6f7fc

The Studio stylesheet already contains a partial brand override, but its original dark-purple/gold rules remain earlier in the file. Consolidate these into one token system rather than layering overrides. Use white cards, navy typography, blue primary navigation/links, red primary actions and active accents, subtle borders, and clear mobile layouts.

## Artist-facing navigation
1. Overview
2. My Music
3. Releases
4. Create Release
5. Artist Profile
6. Audience
7. Analytics
8. Promotion
9. Notifications
10. Account

Remove the artist-facing Management section, Artists directory and Review Queue. Those are admin workflows and belong in AfroVibez Management. Do not expose admin actions merely because an artist can see the page shell.

## Release creation
Use a guided, saveable multi-step flow:
1. Release type: Single, EP, Album, Mixtape, Compilation.
2. Release details: title, primary artist, genre, language, release date, label, description, explicit-content settings.
3. Cover artwork: one release cover, with format/size validation.
4. Tracklist: add/remove/reorder tracks; each track has title, audio file, featured artists, producer/songwriter/composer credits, explicit flag, optional ISRC and lyrics.
5. Rights and metadata confirmations.
6. Review summary and submit for Management review.

A Single must contain exactly one track. EP, Album, Mixtape and Compilation may contain multiple tracks. Do not hard-code one universal industry track-count threshold for EP vs Album; show clear guidance and validate minimums only where AfroVibez's own policy defines them.

## Artist and team capabilities
- Individual artist accounts remain the default.
- Add optional team workspaces for artist managers and labels: invite members, assign roles (owner, manager, contributor, read-only), and associate multiple artist profiles with one team.
- A solo artist must not be forced to create a team.
- Keep team membership and artist ownership separate from public artist identity.
- Do not let team members approve their own releases.

## Catalogue and audience
- Group tracks under releases while keeping each track as a first-class listener catalogue item.
- Release detail view shows cover, release type, track count, release date, status and ordered tracklist.
- Per-track and per-release analytics: qualifying streams, unique device estimates, trend over time, top tracks, geography only when reliable location data exists.
- Distinguish unique devices from verified unique people.
- Audience and community features should be privacy-safe: fan follows, saves, comments/engagement summaries, and notifications only where supported by actual listener-app data.
- Promotion tools: shareable release links, pre-save/private preview links only when supported by the listener app.

## Approval and compatibility rules
- Artists can create/edit drafts and resubmit rejected releases.
- Management remains the authority for approval/rejection.
- No release or track becomes public before approval and release date.
- Preserve existing studio_tracks IDs, stream history, approved listener rows, storage paths and RLS.
- The listener app continues consuming approved studio_tracks; grouped release data is additive.
- Never publish private storage paths or private artist contact/legal data.
- Keep old single-track releases visible as one-track releases after backfill.

## Important implementation boundary
The SQL migration in `supabase/multi-track-release-foundation.sql` is an additive data foundation only. The current browser upload flow still needs to be converted to the multi-step tracklist workflow, the release/track validation trigger must be updated to validate the group as a whole, and the Management review flow must be upgraded to approve/reject a complete release atomically before multi-track publishing is enabled.
