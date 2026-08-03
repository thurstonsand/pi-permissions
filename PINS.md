# Downgrade pins

`main` plus pins for environments whose registry mirror lags npm. Install with `pi install git:github.com/thurstonsand/pi-permissions@downgrade`; everywhere else use `npm:@thurstonsand/pi-permissions` at latest.

| Package           | Pinned    | `main` wants                     | Pinned on  | Recheck after |
| ----------------- | --------- | -------------------------------- | ---------- | ------------- |
| `web-tree-sitter` | `0.26.13` | `^0.27.0`, resolving to `0.27.3` | 2026-12-15 | 2027-02-15    |

`main`'s `web-tree-sitter` range no longer admits any `0.26` release, so `package.json` narrows it to exactly `0.26.13`, the newest the mirror serves; the lockfile alone cannot hold this pin. The pin covers runtime dependencies only: Pi installs the branch without its dev dependencies, which the mirror may lag on freely.

The branch also drops the `roam` workspace from `package.json` and `test:roam` from `mise run check`. Pi installs the branch by running npm in its clone, which would download the workspace's Pi packages through the mirror. Only the Pi Roam plugin needs them, and Roam installs from npm.

Keep `main`'s root `minimatch` version. `npm dedupe` can hoist Pi's exact older version over it because the root range accepts both. If dedupe only changes unpinned resolutions, keep the lock from the install before dedupe, with Pi's copy still nested.
