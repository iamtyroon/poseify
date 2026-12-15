# Tech spec: assets on a CDN and community uploads

Status: Part A shipped (dataset `Tesfaalem/poseify-assets`, pinned `c82723b32da05702b8ff476c36f8d51d86854e29`; app on GitHub Pages) · Part B later · Owner: Tyroon · Last updated: 2026-12-15

## 1. Summary

Poseify keeps about 1.85 GB of assets (around 32k files) in or beside its Git repository, plus 40 GB of raw animation sources. This spec covers two changes:

- **Part A, owner assets (do now):** move every bundled asset into one public Hugging Face (HF) dataset, `<hf-user>/poseify-assets`: models, poses, hand poses, scenes, props, all thumbnails, the converted animation library and its GIFs, and the raw animation sources as archives. The app loads assets from there, both when someone runs it locally and when it is hosted online. The repository then holds code plus a small picker layer (index files and WebP thumbnails) so every picker appears instantly (D14).
- **Part B, community library (later):** a second dataset, `<hf-user>/poseify-community`. Users sign in with Google (no HF account needed) and publish poses, hand poses, scenes and animations. Their items go live immediately and can be searched by username. A small HF Space is the only server. Until Part B ships, everyone uses the owner assets from Part A only; Part B is listed under "Future updates" in the README.

### Goals
- The Git repository holds code and the picker layer only (about 125 MB of indexes and thumbnails). Cloning no longer downloads models, poses, scenes, props or animations.
- Pickers show their thumbnails instantly, without waiting on Hugging Face.
- Local and hosted Poseify read assets from the same CDN, with no extra setup.
- Asset versions are pinned, so a given code commit always loads the same assets.
- Users publish without an HF account and without the owner reviewing each item.

### Non-goals (for now)
- Rewriting Git history to remove past assets (decided later, see §9).
- User-uploaded models, props, images or any other binary file.
- Comments, likes, follows or other social features.
- Offline-first caching or a service worker.

## 2. Current state

| What | Path in repo | Size | Files |
|---|---|---|---|
| Models (FBX) | `public/reference/library/*.fbx` | in the 922 MB below | 33 models |
| Body poses + thumbnails | `public/reference/library/extracted_poses{,_imgs}/` | 71 MB + 68 MB | 6,337 + 6,336 |
| Hand poses + thumbnails | `public/reference/library/hand_poses{,_imgs}/` | 0.6 MB + 2.7 MB | 62 + 61 |
| Scenes + thumbnails | `public/reference/library/scenes{,_imgs}/` | 389 MB + 83 MB | 5,643 + 5,642 |
| Props + thumbnails | `public/reference/library/props{,_images}/` | 148 MB + 56 MB | 1,393 + 1,401 |
| Animation clips (JSON) | `public/vendor/mocap/clips/` + `clips.json` | 580 MB + 2.6 MB | 2,446 |
| Animation preview GIFs | `public/vendor/mocap/gifs/` | 346 MB | 2,446 |
| Raw animation sources (FBX) | `missing stuff/animations/<rig>/` (gitignored) | 40 GB | 73,378 in 30 rig folders |

- `.git` pack is 448 MB. Only `public/reference/` (26,961 files) is tracked; under `public/vendor/mocap/` only `clips.json` is.
- Animation conversion is done (`tools/build-poseify-clips.ts`, commit `1dbdb05b`). It reads one rig's copy (`missing stuff/animations/10/`), so 2,446 clips play on every model: `clips.json` carries the source rig's rest pose (`reference`) and playback retargets each frame to the loaded model (`PosableSkeleton.fromReference`).
- The 30 rig folders hold the same 2,446 animations authored per character. Playback does not need them; they are hosted as **source archives** (decision D13) so the conversion can be redone or changed later.
- `missing stuff/animations_gifs/` is byte-identical to `public/vendor/mocap/gifs/` and is not hosted twice.
- The bundled CMU mocap clips were dropped (commit `c5a971a2`); no CMU data is hosted. The CMU converter stays in `tools/` for converting user-supplied motion files later.
- No single folder has more than 10k files.
- Largest single file: 3.2 MB (one clip).

**Where the app loads assets.** All paths are hard-coded and start from the site root:

| File | Constant / site |
|---|---|
| `src/models/VendorCatalog.ts:5` | `VENDOR_BASE = "/reference/library"` |
| `src/pose/VendorPoseLibrary.ts:13-19` | `VENDOR_POSE_BASE`, `VENDOR_POSE_THUMB_BASE`, `VENDOR_ROOT` |
| `src/props/VendorPropCatalog.ts:18-19` | `VENDOR_PROP_BASE`, `VENDOR_PROP_THUMB_BASE` |
| `src/props/CustomPropCatalog.ts:15` | `CUSTOM_PROP_BASE` |
| `src/scene/VendorSceneLoader.ts:37` | `VENDOR_SCENE_BASE` |
| `src/App.vue:710, 770` | `SCENE_THUMB_BASE`, `refBase` (hand poses) |
| `src/anim/ClipPlayer.ts:36` | `BASE = "/vendor/mocap"` |
| `src/scene/__tests__/VendorSceneProps.test.ts`, `tools/extract-custom-props.ts` | read the same paths from disk |

**How saving works today:**
- Scenes save to `localStorage` or to a downloaded `.poseify.json` file (`src/scene/SceneStorage.ts`).
- Poses, hand poses and scenes can be dropped into `src/local-library/*.{pose,hand,scene}.json` (`src/library/SourcedLibrary.ts`).
- Existing parsers that the server can reuse: `poseFromJson`, `parseScene`, the hand-pose side and bone rules in `readSourcedLibrary`, and `parseClipLibrary`.

## 3. Decisions

| # | Decision | Reason |
|---|---|---|
| D1 | Host on Hugging Face, under the owner's personal HF account | Free for public data, CORS-enabled, served through a CDN, versioned by commit |
| D2 | Two public datasets: `poseify-assets` (owner) and `poseify-community` (users) | Keeps owner content and community content apart; each has its own file budget |
| D3 | A third, **private** dataset, `poseify-community-meta` | Holds user accounts, bans and reports. Google IDs never become public |
| D4 | Dataset paths mirror the repo paths (`reference/library/...`, `vendor/mocap/...`) | The code change is just a prefix; tools stay the same |
| D5 | The app pins `poseify-assets` to a commit SHA | Reproducible builds and caches that never go stale |
| D6 | Users sign in with Google; the HF Space verifies them and writes to HF with the owner's token | No HF account for users; the write token never reaches the browser |
| D7 | Uploads publish immediately, with moderation afterwards (report, hide, ban) | The owner doesn't review every upload |
| D8 | The community library accepts only JSON made by Poseify: pose, hand pose, scene, animation | Strict validation is possible; no route for malware, images or copyrighted meshes |
| D9 | No images are uploaded. Community thumbnails are rendered in the browser | Removes the riskiest kind of upload. Renderers already exist (`PoseThumbnail`, `HandPoseThumbnail`) |
| D10 | Users can update and delete their own items | Expected behaviour; also needed for privacy requests |
| D11 | Items show the uploader's username only, never their name or email | Privacy |
| D12 | Licence: the owner confirmed permission covers public redistribution | Needed for D1 |
| D13 | Host the raw animation sources (40 GB, 30 rig folders) too, one archive per rig folder | Keeps the originals with the converted library; one archive per folder keeps the dataset far under HF's ~100k-file guidance (73k loose FBX would push it to ~105k) |
| D14 | The repository keeps code plus the **picker layer**: the picker index files and a small WebP thumbnail for every model, pose, hand pose, scene, prop and animation (about 6 MB + 100–120 MB). Everything heavier lives in `poseify-assets` at a pinned revision | Pickers render from files served with the app (same origin, no HF redirect, no HF per-IP request limit), so the first thing a user sees never waits on HF. HF is only hit when the user picks something (§5.5) |
| D15 | No Cloudflare or other cache in front of HF | With thumbnails and indexes served with the app, HF only sees one request per picked item, well inside its limits |

## 4. Architecture

```mermaid
flowchart LR
  subgraph Browser["Poseify (local or hosted)"]
    App
  end
  App -- "GET picker indexes + WebP thumbnails<br/>(same origin, from the repo)" --> H["App host<br/>(static site)"]
  App -- "GET picked asset data (pinned SHA)" --> A["HF dataset<br/>poseify-assets"]
  App -- "GET community files" --> C["HF dataset<br/>poseify-community"]
  App -- "Google sign-in (GIS)" --> G["Google"]
  App -- "publish / search / delete<br/>(session token)" --> S["HF Space<br/>poseify-api (Docker, Node)"]
  S -- "verify ID token (JWKS)" --> G
  S -- "batched commits<br/>(HF_TOKEN)" --> C
  S -- "users, bans, reports" --> M["HF dataset (private)<br/>poseify-community-meta"]
```

File URLs follow this pattern:
`https://huggingface.co/datasets/<hf-user>/<dataset>/resolve/<revision>/<path>`

HF redirects each request to its CDN, which sends CORS headers and supports range requests.

---

## 5. Part A: owner assets on `poseify-assets`

### 5.1 Layout: repository picker layer and dataset

Served with the app, tracked in Git (the picker layer, D14):

```
public/catalog/
  poses.json  hand-poses.json  scenes.json  clips.json   # picker indexes, moved from their folders
public/thumbs/
  models/<id>.webp  poses/<id>.webp  hand-poses/<id>.webp
  scenes/<id>.webp  props/<id>.webp  animations/<uuid>.webp  # ~160 px, ~6-8 KB each, ~16k files
```

As built: each WebP keeps its source image's base name (`poses/75_0_thumbnail.webp`, `props/<slug>.webp`, `hand-poses/<name>.pose.webp`), so the indexes are moved unchanged; `src/config/thumbs.ts` maps a source name to its WebP. 15,946 files, 105 MB.

The index files still point at data by the same relative paths (for example `extracted_poses/75_0.pose.pma`, `clips/<uuid>.json`). The code resolves those paths against the dataset, not the site.

The dataset, `poseify-assets`:

```
poseify-assets/
  README.md                      # dataset card: licence/permission, attribution, "used by Poseify"
  .gitattributes                 # HF default (LFS/Xet for binaries)
  reference/library/
    *.fbx                        # models
    extracted_poses/  extracted_poses_imgs/     # *_imgs: full-size originals, source for the WebP thumbnails
    hand_poses/       hand_poses_imgs/
    scenes/           scenes_imgs/
    props/            props_images/   props/custom/
  vendor/mocap/
    clips/<uuid>.json  gifs/<uuid>.gif          # GIF plays on hover/selection only
  sources/animations/
    README.md                    # rig folder -> model id (src/scene/SceneModelMap.ts)
    <rig>.tar                    # 30 archives, one per rig folder (4..32, 36), ~1.4 GB each
```

Rules:
- At most 10k files per folder and under 100k per dataset. With the 30 source archives the dataset holds about 32k files.
- The picker layer and the dataset are versioned together: a commit that changes `public/catalog/` or `public/thumbs/` bumps `ASSET_REVISION` in the same commit, so an index never points at data from another release.
- File names never change once published. A changed asset gets a new name or a new commit, never a silent replacement under the same revision.

### 5.2 Upload procedure (one-off, then on each asset release)

1. Install the CLI: `pip install -U "huggingface_hub[cli,hf_xet]"`, then run `hf auth login` with a token that can write to the dataset.
2. Create the dataset: `hf repo create poseify-assets --repo-type dataset` (public).
3. Upload from a staging folder with the exact layout from §5.1:
   `hf upload <hf-user>/poseify-assets ./asset-staging . --repo-type dataset`
   (hf 2.7 removed `upload-large-folder`; `hf upload` splits a large folder into commits itself and skips files already uploaded, so run it again after any interruption.)
   Staging can be made by linking `public/reference` and `public/vendor/mocap`. Pack each raw rig folder into `sources/animations/<rig>.tar` (for example `tar -cf asset-staging/sources/animations/10.tar -C "missing stuff/animations" 10`) rather than uploading 73k loose files.
4. Write the dataset card: licence and permission text, what `sources/` holds and that the app never reads it, and a link to Poseify.
5. Write down the resulting commit SHA. It becomes `ASSET_REVISION` (§5.3).

Check (done when all pass):
- A model FBX, a pose JSON, a scene, a clip and a GIF each load in a browser from the pinned URL.
- The response includes `access-control-allow-origin: *`.
- A `Range` request returns 206.
- A second load is served from cache.

### 5.3 Code changes

New file `src/config/assets.ts`:

```ts
// One place that decides where bundled assets come from.
const ASSET_REVISION = "<sha>";
const DEFAULT_BASE =
  `https://huggingface.co/datasets/<hf-user>/poseify-assets/resolve/${ASSET_REVISION}`;
/** "" = serve from this checkout's public/ folder (offline / asset authoring). */
export const ASSET_BASE: string = import.meta.env.VITE_ASSET_BASE ?? DEFAULT_BASE;
export const asset = (path: string) => `${ASSET_BASE}/${path.replace(/^\//, "")}`;
```

- Data constants listed in §2 change from `"/reference/library/..."` to `asset("reference/library/...")`. `ClipPlayer` loads clip data from `asset("vendor/mocap")`. Nothing else changes, because the constants are already the single point of use.
- The picker layer stays on plain site paths: the index URLs (`VENDOR_POSE_INDEX_URL`, `VENDOR_SCENE_INDEX_URL`, the hand-pose index fetch in `App.vue`, `ClipPlayer`'s `clips.json`) point at `/catalog/...`. The thumbnail constants (`VENDOR_POSE_THUMB_BASE`, `VENDOR_PROP_THUMB_BASE`, `SCENE_THUMB_BASE`, the hand-pose image base, clip `thumb`) point at `/thumbs/...`.
- The Models picker uses `/thumbs/models/<id>.webp` instead of rendering each FBX live (`modelThumbnail` downloads every model file just to draw its tile). The live render remains only as a fallback for user figures in `src/local-models/`.
- `env.d.ts`: declare `VITE_ASSET_BASE?: string`.
- Offline or asset-authoring mode: run `VITE_ASSET_BASE= npm run dev` with the files present in `public/` (gitignored).
- Add `npm run assets:pull` (`tools/pull-assets.ts`), which runs `hf download <hf-user>/poseify-assets --repo-type dataset --revision <sha> --local-dir public`, so offline users can get a local copy.
- `vite.config.ts` build guard: currently it blocks builds when `public/vendor/` contains anything other than `mocap`. Change it to block when `public/reference/` or `public/vendor/` contain files, so a production build never bundles 1.85 GB by accident. `public/catalog/` and `public/thumbs/` are bundled on purpose.
- Tests: `src/scene/__tests__/VendorSceneProps.test.ts` reads assets from disk. Skip it when `public/reference/library` is missing (`describe.skipIf`), and say so in its header.
- Tools that write into `public/` (`build-poseify-clips.ts`, `build-clips.ts`, `extract-custom-props.ts`): unchanged, except that they also write their index to `public/catalog/`. Their data output is the local copy that later gets uploaded.
- New `tools/build-thumbs.ts`: converts the full-size PNG thumbnails and each GIF's middle frame into WebP in `public/thumbs/`. It needs a dev-only image dependency, for example `sharp`. Model thumbnails are 3D renders, so they are captured once in a browser by a script modelled on `tools/render-prop-thumbs.ts` (Playwright against the dev server).
- `README.md`: replace "library is included" with "assets stream from Hugging Face; `npm run assets:pull` for offline". `ATTRIBUTION.md`: point to the dataset and update the redistribution wording (D12).

### 5.4 Remove assets from the tree

1. `git rm -r --cached public/reference public/vendor/mocap`, keeping the files on disk. `public/catalog/` and `public/thumbs/` stay tracked.
2. `.gitignore`: add `public/reference/` and `public/vendor/`. Delete the old `mocap` allow-list lines.
3. Single commit: `chore: serve assets from Hugging Face instead of the repo`.

Check:
- `npm test`, `npm run typecheck` and `npm run build` all pass on a **fresh clone**, with no assets present.
- `npm run dev` in that clone: every picker shows its tiles with no request to HF, and picking an item loads it from HF.

### 5.5 Fast pickers

What a user sees first is the pickers: lists of models, poses, hand poses, scenes, props and animations, each a grid of thumbnails. Those must never wait on HF, so they are served with the app (D14):

- **Indexes and thumbnails ship with the app.** They load from the same host as the app, over one connection. There is no HF redirect and no HF per-IP request limit, so a grid that fires hundreds of thumbnail requests is fine. A local clone has them on disk.
- **Small static WebP thumbnails.** About 160 px and 6–8 KB each, versus about 140 KB for an animation GIF today. An animation picker page drops from about 3.4 MB to about 0.2 MB.
- **Animated previews on demand.** An animation's GIF loads from HF only on hover or selection.
- **HF is only hit for picked items.** That means one model FBX, one pose, scene or prop file, or one clip at a time. Pinned URLs are immutable, so anything picked once loads from the browser cache afterwards.
- **No Cloudflare (D15).** Revisit only if A6 shows otherwise.

### 5.6 What stays in the repository

Code (`src/`), tests, `tools/` (converters and builders, including the CMU converter), `docs/`, `README.md`, `ATTRIBUTION.md`, config, and the picker layer: `public/catalog/` (about 6 MB) and `public/thumbs/` (about 100–120 MB, about 16k files). Nothing under `public/reference/` or `public/vendor/` is tracked once A5 lands. The raw downloads in `missing stuff/` stay local, and their archives live in the dataset.

Keep thumbnail file names stable and regenerate them rarely. Every regenerated set stays in Git history.

### 5.7 Releasing new assets
1. Update files locally under `public/`. Rebuild indexes and thumbnails if items were added or changed.
2. Upload them (§5.2, step 3).
3. Copy the new commit SHA.
4. In one code commit, bump `ASSET_REVISION` and commit any changed `public/catalog/` and `public/thumbs/` files.

Old code keeps working against its own pinned SHA.

---

## 6. Part B: community library

### 6.1 User flow
1. In any save dialog (pose, hand pose, scene, animation), a **Publish to community** button sits next to the existing local save and download options.
2. On the first publish, the user signs in with Google, then picks a unique Poseify username.
3. Publish: the item appears straight away in **My uploads** and in search. It reaches the CDN within about 60 s.
4. Each picker gets a **Community** tab. It searches by text, username, type and tag; a username can be clicked to see that user's items.
5. On their own items, users can edit (name, tags, or replace the data) and delete. On other users' items, they can **Report**.

### 6.2 Authentication
- **Client:** Google Identity Services (GIS) "Sign in with Google" button. It gives the browser a Google ID token (a JWT).
- **Google Cloud setup:**
  - One OAuth client ID.
  - Allowed JavaScript origins: the hosted domain, `http://localhost:5173` and `http://127.0.0.1:5173`. Google requires exact origins, so a self-hosted fork on another domain can **browse** the community library but not publish.
  - The consent screen needs a privacy policy URL before it can be published.
- **Space, `POST /auth/google`:**
  - Verifies the ID token with `google-auth-library` (`verifyIdToken`), checking `aud = GOOGLE_CLIENT_ID`, the issuer and the expiry.
  - Looks up the user by `sub` (Google's stable ID) in the meta registry.
  - Returns a Space session JWT: HS256, signed with `SESSION_SECRET`, valid 7 days, containing `{ uid, username }`.
  - Email is never stored.
- The client keeps the session token in `localStorage` and sends `Authorization: Bearer <token>`.

### 6.3 Space service (`<hf-user>/poseify-api`)

- **Runtime:** Docker Space running Node 22 with Fastify. Node lets it import the app's own validators from `src/` (pose, scene, hand and clip parsers), so client and server can't drift apart.
- **Hardware:** free CPU tier. A Space with no traffic sleeps after about 48 h, so the first request after that takes roughly 30 s while it wakes.
- **Secrets:**

| Secret | Use |
|---|---|
| `HF_TOKEN` | Fine-grained token: write access to `poseify-community` and `poseify-community-meta` only |
| `GOOGLE_CLIENT_ID` | Checking the `aud` of Google ID tokens |
| `SESSION_SECRET` | Signing session tokens |
| `ADMIN_SUBS` | Google `sub` values allowed to call admin endpoints |
| `ALLOWED_ORIGINS` | CORS allow-list |

- **Endpoints:**

| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | `/auth/google` | — | Exchange a Google ID token for a session; returns `{ token, username \| null }` |
| POST | `/me/username` | session | Claim a username once (rules in §6.5) |
| GET | `/me/items` | session | The user's own items, including ones not yet committed |
| POST | `/items` | session | Publish `{ type, name, tags, data }` and get back `{ id, url }` |
| PUT | `/items/:id` | owner | Replace the name, tags or data |
| DELETE | `/items/:id` | owner | Delete the item |
| GET | `/search?q=&type=&user=&tag=&page=` | — | Search, 50 results per page |
| GET | `/users/:username` | — | Profile plus that user's items |
| POST | `/items/:id/report` | session | Report with `{ reason }`; one report per user per item |
| GET/POST | `/admin/reports`, `/admin/hide/:id`, `/admin/ban/:username` | admin | Moderation |
| GET | `/health` | — | Lets the client wake the Space early |

- **CORS:** `ALLOWED_ORIGINS` plus any `http://localhost:*` or `http://127.0.0.1:*`.

### 6.4 Storage

`poseify-community` (public):

```
users/<username>/<type>/<id>.json     # type ∈ pose | hand | scene | anim
users/<username>/index.json           # that user's item summaries
index/all-<n>.json                    # global search snapshot, sharded at 10k entries
```

Every item uses the same wrapper:

```json
{ "schema": 1, "type": "pose", "id": "01JF…", "owner": "username",
  "name": "Lunge left", "tags": ["action"], "createdAt": "…", "updatedAt": "…",
  "data": { /* exact Poseify pose / hand / scene / clip JSON */ } }
```

- IDs are ULIDs: they sort by time and can't be guessed.
- When a user has more than 10k items of one type, split that folder by the first two ID characters.

`poseify-community-meta` (private):
- `users.json`: `{ sub → { uid, username, createdAt } }`
- `bans.json`
- `reports.jsonl`
- `hidden.json`

### 6.5 Validation (server side, all must pass)

- Body is valid JSON and within the size limit: **0.5 MB** for pose and hand items, **2 MB** for scenes, **5 MB** for animations.
- `type` is one of the four allowed values. `data` parses with the app's parser:
  - pose: `poseFromJson`
  - hand: the hand-pose side and finger-bone rules from `readSourcedLibrary`
  - scene: `parseScene`
  - anim: clip checks (version, frame rate, frame count, every quaternion finite, `drivenBones` all part of the rig contract)
- Scenes may reference only owner-library models and props (IDs that exist in `poseify-assets`). A reference to a user's local model is rejected with a clear error, because nobody else could load it.
- `name`: 1–80 characters. `tags`: up to 10, each 1–24 characters, from `[a-z0-9-]`.
- Usernames: 3–24 characters from `[a-z0-9_]`, unique, no reserved words (`admin`, `poseify`, `official`, …), checked against a short blocklist of offensive terms.
- The server sets `owner` and `id` itself and ignores any values sent by the client.
- Unknown fields are removed before storing.

### 6.6 Limits and abuse controls

- **Per user:** 10 publishes per minute, 50 per day, 2,000 items total.
- **Per IP:** 20 sign-ins per hour.
- Limits are counted in memory, which is acceptable for a single Space instance.
- A banned user is refused on every write; a hidden item is left out of search and snapshots.

### 6.7 Write path (batched commits)

HF limits how often a single repo can be committed to. The Space therefore queues writes and commits them together:

- A flush runs every **60 s**, or sooner once **100** changes are waiting.
- Each flush is one `commit` call from `@huggingface/hub`, containing all queued file additions, edits and deletions plus the updated `users/<u>/index.json` files.
- Queued items are already visible through the Space's search and `/me/items`, so users see them instantly.
- If a commit fails, it is retried with exponential backoff and the queue is kept.
- The free Space has no persistent disk, so a restart loses whatever is still queued (at most about 60 s of uploads). To cover this, the client keeps its own copy of each item as "pending". It shows "publishing…" until `GET /me/items` reports `committed: true`, and publishes again if the item disappears.

### 6.8 Search index
- On startup, the Space loads `index/all-*.json` (or rebuilds it from all `users/*/index.json` files) into memory.
- It searches over name, tags, username and type, newest first.
- Every 10 minutes, as part of a normal flush, it writes fresh `index/all-*.json` snapshots.
- If the Space is asleep or down, the client falls back to reading those snapshots straight from the CDN and searching them in the browser. Browsing still works; publishing waits until the Space is back.
- **Upper limit:** in-memory search plus JSON snapshots are fine up to roughly 100k items. Beyond that, move the index to Cloudflare D1 or Supabase (both free at that size) and keep the files on HF.

### 6.9 Deletion and takedowns
- Deleting an item removes the file in the next commit. Search stops showing it immediately.
- The file stays in the dataset's Git history. For legal or illegal-content takedowns, the admin runs `super_squash_history` on `poseify-community` from `huggingface_hub`, which rewrites the history down to a single commit. Contact HF support if the file needs purging from their CDN.

### 6.10 Client changes

| File | Change |
|---|---|
| `src/community/CommunityClient.ts` (new) | Session handling and fetch wrappers for §6.3; fallback to snapshot search |
| `src/community/GoogleSignIn.ts` (new) | Loads the GIS script and returns an ID token |
| `src/community/items.ts` (new) | Wraps and unwraps items (§6.4); converts `data` into the existing `Pose`, `HandPose`, `SceneState` and `AnimationClip` types |
| Save dialogs in `App.vue` / `usePosing.ts` | Add the **Publish** button |
| Pickers (`App.vue`) | Add the **Community** tab, username filter, My uploads, Report |
| `env.d.ts` | Declare `VITE_COMMUNITY_API` and `VITE_GOOGLE_CLIENT_ID` |

- Thumbnails for community items are rendered in the browser on demand, using the existing renderers.
- Scenes and animations render their thumbnail lazily, as each card scrolls into view.

---

## 7. Work breakdown

Phase A (needs only the HF username):

| # | Task | Done when |
|---|---|---|
| A1 | ~~Finish the animation conversion~~ **Done** (`1dbdb05b`, `cb7fe7d9`, `c5a971a2`) | `clips.json` and `clips/` are final; playback retargets to every model |
| A2 | Create `poseify-assets` and upload it (§5.2) | The checks in §5.2 pass |
| A3 | Add `src/config/assets.ts` and switch the 9 constant sites to it | Unit tests pass; dev mode loads everything from HF |
| A4 | `assets:pull` script, build guard, skipping the disk test, README and ATTRIBUTION | A fresh clone passes test, typecheck and build |
| A5 | Remove assets from the tree and update `.gitignore` | Repo working tree is under 10 MB |
| A6 | Performance check: open each picker on a cold cache and scroll 500 thumbnails | No requests to HF until an item is picked; no visible stalls |
| A7 | Picker layer (§5.1, §5.5): `tools/build-thumbs.ts` and a model-thumbnail capture script write `public/thumbs/`; indexes move to `public/catalog/`; Models picker uses the WebP; animated GIF on hover only | Every picker renders from `public/catalog` and `public/thumbs`; an animation picker page downloads under 0.5 MB on a cold cache |
| A8 | ~~Pack and upload the 30 raw rig folders~~ **Done** 2026-12-16: 30 archives, 41.9 GB, `4.tar` restore verified byte-exact (HF public storage is best-effort with no hard cap, checked 2026-12-15) as `sources/animations/<rig>.tar`, plus the folder-to-model README | `hf download` of one archive restores that rig folder exactly |

Phase B (later, after Part A; listed under "Future updates" in the README):

| # | Task | Done when |
|---|---|---|
| B1 | Google OAuth client, consent screen, privacy policy page | Sign-in works on localhost |
| B2 | Create the `poseify-community` and `-meta` datasets and the fine-grained token | The token can write to those two and nothing else |
| B3 | Space skeleton: auth, sessions, `/health`, CORS | `curl` against `/auth/google` returns a session |
| B4 | Shared validators, imported from `src/` | Unit tests: every rule in §6.5 has at least one passing and one failing case |
| B5 | Publish, update and delete, with the batched commit queue | An integration test (against a test dataset) publishes, edits and deletes, and the commits land on HF |
| B6 | Search, profiles, snapshot writer, fallback search in the browser | Search finds an item within 1 s; snapshot fallback works with the Space stopped |
| B7 | Reports, hide, ban, admin endpoints | A banned user gets 403; a hidden item drops out of search |
| B8 | Client: sign-in, Publish button, Community tab, My uploads, Report | End-to-end: sign in, publish a pose, find it by username in another browser, apply it |
| B9 | Rate limits and size caps | Load test: requests over the limit get 429 and size violations get 413 |

## 8. Risks

| # | Risk | Mitigation |
|---|---|---|
| R1 | HF per-IP request limits for anonymous users | Thumbnail grids no longer touch HF (picker layer, D14); HF sees one request per picked item. A6 confirms it |
| R9 | Repo growth from regenerated thumbnails | Stable names, regenerate rarely; about 100–120 MB per full set |
| R2 | Each HF file request redirects first, adding one round trip | Pinned URLs are cached by the browser; preload index files |
| R3 | The free Space sleeps, so the first publish after a quiet spell waits about 30 s | The client calls `/health` when the save dialog opens; browsing falls back to the static snapshot |
| R4 | The Space restarts and loses up to about 60 s of queued uploads | The client keeps pending copies and publishes again (§6.7) |
| R5 | Abuse or offensive names in a library that publishes instantly | JSON-only uploads, a username blocklist, rate limits, reports, hide and ban, history squash |
| R6 | HF changes its policy or limits | Data is plain files, so `hf download` can mirror everything to R2 or any static host by changing `ASSET_BASE` and `VITE_COMMUNITY_API` |
| R7 | HF commit-rate limits | Batching (§6.7). Confirm the current limits in HF docs during B5 |
| R8 | Old `.git` history still holds 448 MB | Out of scope; decide in §9 |

## 9. Open questions

1. ~~HF username~~ `Tesfaalem`.
2. Hosted domain for the app, which Google OAuth origins and CORS need. **GitHub Pages:** the app is hosted at https://iamtyroon.github.io/poseify/ (`.github/workflows/pages.yml` builds and deploys on every push to `main`; Vite `base` is `/poseify/` for builds, and site-served paths use `import.meta.env.BASE_URL` via `site()` in `src/config/assets.ts`). For Part B the OAuth origin and CORS entry is `https://iamtyroon.github.io`.
3. ~~Can users create animations?~~ Not yet. Poseify only plays animations today. An animation editor is a planned future update, so the community `anim` type waits for it.
4. Should published community items be editable, or only deletable? This spec assumes editable (D10).
5. Rewrite Git history to drop the old 448 MB (`git filter-repo` plus a force-push)? This can't be undone and breaks existing clones.
6. Should official items be marked "Official" in the Community tab, or kept in separate tabs?
