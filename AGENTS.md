# AGENTS.md

This is a StartOS service-package repository — it builds a `.s9pk` for StartOS.

Develop it inside a StartOS packaging workspace created by `start-cli s9pk init-workspace`,
which provides the packaging guide and agent context one level up. If you're reading this in a
bare clone with no workspace, the full guide is at <https://docs.start9.com/packaging>.

- Clone with `--recurse-submodules`; the image builds from the `castor/` submodule.
- Keep slow work out of actions: StartOS gives an action 120 s, and the copy of Bitcoin's block
  index takes minutes, so it runs as the `copy` oneshot of `main`.
- In build mode, `main` must not `.const()` anything of Bitcoin's (address, cookie): a Bitcoin
  restart would restart `main` and throw away hours of forest build.
- The parsing in `startos/main.ts` and `startos/blockIndex.ts` matches castor's log lines
  (`acquired height range`, `steady-state height=`, `Opened steady-state forest at height`,
  `Opened Bitcoin Core kernel chain height=`): recheck them on every submodule bump.
