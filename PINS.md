# Downgrade pins

`main` plus pins for environments whose registry mirror lags npm. Install with `pi install git:github.com/thurstonsand/pi-permissions@downgrade`; everywhere else use `npm:@thurstonsand/pi-permissions` at latest.

| Package           | Pinned    | `main` wants                     | Pinned on  | Recheck after |
| ----------------- | --------- | -------------------------------- | ---------- | ------------- |
| `web-tree-sitter` | `0.26.13` | `^0.27.0`, resolving to `0.27.2` | 2026-12-15 | 2027-02-15    |

`main`'s `web-tree-sitter` range no longer admits any `0.26` release, so `package.json` narrows it to exactly `0.26.13`, the newest the mirror serves; the lockfile alone cannot hold this pin. The pin covers runtime dependencies only: Pi installs the branch without its dev dependencies, which the mirror may lag on freely.
