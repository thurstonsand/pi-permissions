# AGENTS.md

`pi-permissions` hooks into pi's execution flow before tool calls execute, introducing a decision point for whether that tool execution should proceed. It allows for both programmatic decisions as well as user prompts for human-in-the-loop, and arbitrary complexity since the hooks are written in Typescript. Users may define their own hooks in their home directories, while projects may define their own specific hooks that have special logic/decision making.

## Project context

- See @CONTEXT.md for terminology and architecture vocabulary

## Ethos

pi has an ethos of foregoing permission prompts that Claude Code, Codex, etc have implemented, viewing them as unnecessary security theater. Thus the user is forced to think about what they unleash their agents onto instead of blindly trusting that the harness has made it safe. I largely agree with that principle, however I still find there are certain situations where I want to gate pi simply for my own workflow semantics. For example, I review LLM generated code and then `git add` the files as I go, as a means of keeping track of what I've reviewed, which means I rarely want pi to ever `git add` on its own as that could mess up my workflow. So I want to be able to force it to ask me before it takes actions like that. It's not to improve security, it's more to support my, and anyone else's, workflows.

## Design

This is human developer-focused tooling, meant to assist a developer in their agentic workflows with the pi coding agent. It should be highly flexible, similar in ethos to pi itself, and allow an author to only be limited by their own imagination. We are working within the confines of a pi coding harness extension, meaning we are NOT authors of pi itself and cannot make changes to that code base.

## Core principles

- Be flexible and extensible
- Clear and simple contract between extension and permission author, mirroring pi's extension contract
- Expose composable hooks that enable permission rules at different scopes (user vs project)
- Export helpful, but compact and precise types for permission authors
- Build on pi concepts, types, and extension patterns where they exist

## Code style

- See @DEV.md

## One-time handoff: recheck downgrade pins on the work machine

Run this only from Thurston's work machine, against its constrained npm mirror. Leave this section in place on any other machine or if the checks cannot finish.

1. On a clean `downgrade` checkout, run `git fetch origin main downgrade` and `git merge --ff-only origin/downgrade`. Record `git rev-parse origin/downgrade` for the push lease. Read `PINS.md`, `git show origin/main:package.json`, and `git show origin/main:package-lock.json` for the resolutions the pins replace.
2. Check `minimatch@11.0.9` and the Dec 4 rechecks: `web-tree-sitter`, `brace-expansion`, and `node-addon-api`. For each, query every exact version that `origin/main` currently resolves with `npm view "$pkg@$version" version --registry "$mirror" --prefer-online`. Use the work machine's actual mirror as `mirror`, not public npm. Confirm the mirror serves each tarball with `npm cache add "$pkg@$version" --registry "$mirror" --cache "$fresh_cache" --prefer-online`, using a new temporary cache. An auth or connection error is a blocker, not evidence the version is absent.
3. For each package whose unpinned resolutions are all available, restore its direct range from `origin/main` where applicable and remove its override where present (for `minimatch`, restore both the direct range and the absence of the `$minimatch` override). Keep the other pins. Rebuild from `git show origin/main:package-lock.json > package-lock.json`, then run `npm install --package-lock-only --ignore-scripts`, `npm dedupe --package-lock-only`, and `npm ci` against the same mirror. Run `npm ls --all` and `npm ls web-tree-sitter brace-expansion node-addon-api minimatch --all`: each retained pin must be the only version of that package; every version of an unpinned package in the tree must be available from the mirror.
4. Update `PINS.md`: remove released pins and their explanations, refresh the main resolutions, and set the next recheck two months out for pins the mirror still needs. If none remain, record that the branch no longer needs pins. Stage the pin changes, run `mise run check`, and verify the lockfile stays unchanged during the check.
5. Once the recheck and verification are complete, delete this entire handoff section from `AGENTS.md`, stage its removal, and amend the single downgrade commit with the verified pin changes. Push only `downgrade` with `git push --force-with-lease=refs/heads/downgrade:<recorded-tip> origin downgrade`, substituting the SHA from step 1. Verify the remote tip has the expected pin state and no handoff section.
