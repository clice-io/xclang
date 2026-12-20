# xclang — Project Guide

xclang is a self-contained Clang cross-compilation toolchain for Linux (glibc
and static musl), Windows (MinGW and MSVC), and macOS on x64 and arm64, along
with PGO/ThinLTO `libclang` libraries and build-system integrations for CMake,
Bazel, conda/pixi, and cargo.

The detailed procedures live in the skills under `.agents/skills/`; each
skill's description says when to load it. Load it at that moment — don't work
from memory.

## Hard Rules

- **Never skip, disable, or weaken a failing test** — no `continue-on-error`,
  no expected-failure markers, no retries around real breakage. Fix the root
  cause. A failure on your branch is yours to fix now, even if it looks
  pre-existing (`main` is green), and never deferred to a follow-up PR.
- **Never push unverified changes.** Run the relevant local checks before
  pushing, and reproduce and fix failures rather than pushing guesses at CI.
- **Never rewrite history on an open PR branch** — no `--amend`, no force
  push, no rebase without asking first. Append ordinary commits; squash merge
  cleans up.
- **Never create or push tags, trigger release workflows, or publish
  anything** without explicit maintainer approval. Never change repository
  settings, rulesets, or branch protection.
- **Never merge without the maintainer's explicit authorization for that PR.**
  Approval of the plan or of another PR does not carry over. A PR that is
  green with every review thread handled is reported as ready, then left alone.
- **Never run heavy builds locally or on Blacksmith runners.** LLVM, runtimes,
  and toolchain builds run only on GitHub-hosted CI runners (`exp/*` for
  experiments, `release/<version>` for releases) or dedicated agent boxes —
  never on the local machine and never on Blacksmith runners.
- **Never build or ship clang tool executables** (`clang-format`, `clang-tidy`,
  `clangd`). xclang ships a compiler toolchain and `libclang` libraries and
  headers only.
- **Never upload or commit vendor SDKs** (Apple's or Microsoft's). Only the
  version catalog `xclang/sdk-versions.json` belongs in git; users fetch vendor
  SDKs directly via `xclang sdk fetch`.
- **Never put the user's email in requests** (HTTP `User-Agent`, API calls, or
  other outgoing requests).

## Repository Layout

- `toolchain/` — TypeScript build and packaging scripts (`common.ts`,
  `fetch.ts`, `bootstrap.ts`, `sysroot.ts`, `runtimes.ts`, `runtimes-src.ts`,
  `toolchain.ts`, `package.ts`, `licenses.ts`), CMake caches (`cmake/`), target
  `.cfg` templates (`config/`), PGO training inputs (`pgo/`), musl and mimalloc
  build files, Windows launchers (`launcher/`), and license texts (`licenses/`).
- `patches/` — numbered LLVM patches (`NNNN-short-name/NNNN.patch` +
  `README.md`), applied in order with `patch -p1 -F0 --forward`.
- `packages/` — build-system and package-manager integrations:
  `packages/cmake/` (toolchain file and FetchContent support),
  `packages/bazel/` (Bazel module published to `bazel.clice.io`), and
  `packages/conda/` (conda/pixi recipes published to `conda.clice.io`).
- `xclang/` — Rust CLI (`xclang sdk`, `xclang cargo`), its build script
  (`build.ts`), and the vendor SDK catalog (`sdk-versions.json`).
- `tests/` — test suites and validators: `toolchain/` (smoke tests),
  `libclang/`, `cmake/`, `bazel/`, `sdk/`, `cli/`, `docs/` (`docs.ts`,
  `generate.ts`, `translations.ts`), `release/` (`preflight.ts`, `repack.ts`),
  `bench/`, and shared helpers in `lib/`.
- `docs/` — English (`docs/en/`) and Chinese (`docs/zh/`) documentation with
  translation attestations in `docs/meta/`, published to `docs.clice.io/xclang`
  from `main`.
- `examples/` — runnable examples built by `examples.yml` and embedded in
  `docs/`.
- `.github/workflows/` — PR and scheduled checks (`checks.yml`, `pr-title.yml`,
  `docs.yml`, `weekly.yml`, `examples.yml`, `test-*.yml`, `cli.yml`,
  `bench.yml`) and the release pipeline (`preflight.yml`, `release.yml`,
  `stage-*.yml`, `published.yml`, `conda.yml`).
- Top-level docs: `README.md`, `CONTRIBUTING.md`, `CHANGELOG.md`, `SECURITY.md`.

## Local Checks & Conventions

- **TypeScript scripts** run on Node (>=24) and use `///` doc comments. Run
  `npm run check` (`tsc --noEmit`) at the repo root.
- **Docs**: `docs/en/` and `docs/zh/` are checked by `node tests/docs/docs.ts`,
  `node tests/docs/generate.ts --check`, and (for translation sync)
  `node tests/docs/translations.ts check`.
- **xclang CLI**: run `cd xclang && cargo test` locally.
- **LLVM patches**: validate locally with `patch -p1 -F0 --dry-run` (never
  build LLVM locally).
- **Branches and commits**: always branch from freshly fetched `origin/main`
  (`git fetch origin && git switch -c <branch> origin/main`) — never from a
  stale local `main`. Commit with the repository's configured identity
  (`git config user.email`), never an email supplied by the session
  environment.
- **Pull requests**: `main` takes no direct pushes. PR titles must match
  `<area>: <what changed>` (enforced by `.github/workflows/pr-title.yml`, see
  `CONTRIBUTING.md`) and become the squashed commit subject. Ordinary PRs are
  squash-merged once `checks-passed` and `pr-title` are green; only
  `release/<version>` PRs use a **merge commit** (which triggers
  `published.yml`).

## Skills

Read the relevant skill under `.agents/skills/` before acting:

- `llvm-patch` (`.agents/skills/llvm-patch/SKILL.md`) — add, update, or drop
  an LLVM patch under `patches/`.
- `llvm-upgrade` (`.agents/skills/llvm-upgrade/SKILL.md`) — move xclang to a
  new LLVM release.
- `release` (`.agents/skills/release/SKILL.md`, with
  `.agents/skills/release/troubleshooting.md`) — cut, repack, publish, or
  troubleshoot an xclang release.
