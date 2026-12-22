# Release

`@thurstonsand/pi-permissions` publishes to npm from GitHub Actions when a stable `v*` tag is pushed.

## Changelog

`CHANGELOG.md` opens with `## [Unreleased]`, followed by `## [x.y.z] - YYYY-MM-DD` sections, newest first. Pi shows the sections newer than the version a user last saw after they update, so `package.json` on `main` always carries the version of the newest section. `mise run lint:changelog`, part of `mise run check`, fails when a heading does not match, versions do not strictly descend, or the newest section is not `package.json`'s version.

Versions follow semantic versioning: a release with any new feature (an `Added` entry), a raised Node, OS, or other non-Pi floor, or anything breaking is at least minor, and breaking is major from 1.0 on. Users are assumed to run the latest Pi, so a raised Pi floor with no user-facing change is a patch. Patch also covers fixes and dependency updates.

## Release flow

1. Add entries under `## [Unreleased]` as changes land, and review them before releasing.
2. Push `main` and wait for CI to pass.
3. Run `mise run release X.Y.Z`. It refuses unless you are on a clean `main` that matches `origin/main` with green CI, `## [Unreleased]` has entries, and `X.Y.Z` is newer than `package.json`'s version. It then moves the entries under `## [X.Y.Z] - <today>`, writes `X.Y.Z` into `package.json`, `package-lock.json` and `plugin.json`, commits `chore(release): X.Y.Z`, tags `vX.Y.Z` with that section as the body, and pushes `main` and the tag.
4. The `Release` workflow checks that the tag, `package.json`, and the newest changelog section agree, runs CI, packs the package, and publishes it to npm with the `latest` dist-tag and provenance.

## Pi Roam

The same npm package is the Pi Roam plugin. Roam installs its dependencies with `npm install --omit=dev --legacy-peer-deps`, so peers never arrive, and Roam supplies none of the Pi CLI's packages. `roam/package.json` declares them as a workspace: Roam's install includes workspaces, while npm skips them when the package is itself a dependency, as in `pi install npm:…`. An install that runs npm in a clone, as Pi's git sources do, downloads them too. `mise run test:roam` packs the package, installs it that way outside the checkout and gates real tool calls.

## Release note extraction

`scripts/extract-release-notes.sh vX.Y.Z` prints the `## [X.Y.Z]` section that the release task uses as the tag body.
