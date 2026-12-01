<p align="center">
  <img src="icon.svg" alt="Castor Logo" width="21%">
</p>

# Castor on StartOS

> Everything not listed in this document should behave the same as upstream
> Castor. If a feature, setting, or behavior is not mentioned here, the upstream
> documentation is accurate and fully applicable — see the Documentation section of
> `instructions.md` for links.

[Castor](https://github.com/getfloresta/castor) is Floresta's Utreexo bridge: it maintains the
Utreexo accumulator of the UTXO set from a Bitcoin node, produces a proof for every block, and
serves proofs, headers and recent blocks to Utreexo nodes over BIP324 P2P. This package runs it
mainnet-only against the Bitcoin service of the same server.

## Table of Contents

- [Image and Container Runtime](#image-and-container-runtime)
- [Volume and Data Layout](#volume-and-data-layout)
- [File Models](#file-models)
- [Dependencies](#dependencies)
- [Network Access and Interfaces](#network-access-and-interfaces)
- [Installation and First-Run Flow](#installation-and-first-run-flow)
- [Actions](#actions)
- [Tasks](#tasks)
- [Health Checks](#health-checks)
- [Backups and Restore](#backups-and-restore)
- [Limitations and Differences](#limitations-and-differences)
- [Quick Reference for AI Consumers](#quick-reference-for-ai-consumers)

## Image and Container Runtime

The image is built from source by this package's `Dockerfile`, from the `castor` git submodule
with the patches in `patches/` applied, none at present (see `patches/README.md`). It is x86_64
only and is not offered under emulation. It carries castor's two binaries, `bridge` and
`bridge-hints`, and no entrypoint: each subcontainer runs an explicit command.

| Subcontainer  | Runs                                                                                                     |
| ------------- | -------------------------------------------------------------------------------------------------------- |
| `copy-sub`    | the copy of Bitcoin's block index, checked with `bridge-hints` (first run only)                          |
| `forest-sub`  | `bridge --build-forest` (first run only)                                                                 |
| `castor-sub`  | `bridge --steady-state`, the long-running service                                                        |

castor is always started with `--forest-no-mlock`: on a shared server, letting it lock forest
pages in RAM could pin all the memory.

## Volume and Data Layout

Everything lives on the `main` volume, mounted at `/data` in every subcontainer.

| Path on `main`     | Content                                                                                                   |
| ------------------ | --------------------------------------------------------------------------------------------------------- |
| `hints`            | the pinned mainnet hintsfile, checked against its SHA-256                                                 |
| `castor/`          | castor's `DATA_DIR`: `forest.dat`, `leaf-map`, `headers.dat`, `header-index`, proofs, journal, `debug.log` |
| `kernel/`          | during the first build only: the copy of Bitcoin's `blocks/index`, `chainstate` and `xor.dat`, plus links to its `blk*.dat` and `rev*.dat` |
| `store.json`       | StartOS state (see File Models)                                                                           |
| `bitcoind-public/` | mountpoint of Bitcoin's `public` volume in the package's own container, for the RPC cookie               |

The forest takes hundreds of gigabytes on mainnet, and the copy of the chainstate about 12 GB
more until the build finishes. `castor/debug.log` holds castor's full debug log; the StartOS log
shows castor's output without its debug lines.

## File Models

castor has no configuration file: the package configures it by command-line flags and
environment variables (`DATA_DIR`, `P2P_HOST`, `P2P_PORT`, `HOME` for the build, and the RPC URL,
user and password), all set on every start.

`store.json` holds two StartOS-side fields, both written by the package only:

- `copiedHeight`: Bitcoin's tip height when its block index was copied; set after the copy,
  cleared when the build completes.
- `forestBuilt`: set once the forest build exits successfully; it switches the service from the
  build to the steady state.

Deleting `store.json` makes the next start copy the block index and rebuild the forest from
scratch.

## Dependencies

Bitcoin is required, and must run unpruned with `txindex` enabled (a dependency task sets both).

- The copy and the build mount Bitcoin's `main` volume read-only, its `blocks` and `chainstate`
  subpaths only, at `/mnt/bitcoind/blocks` and `/mnt/bitcoind/chainstate`.
- The steady state calls Bitcoin's JSON-RPC on its direct listener (`rpc-local`, the bridge-only
  binding that bypasses Bitcoin's RPC proxy, whose block fetching re-renders some `getblock`
  answers itself; castor asks for `getblock` verbosity 3 and `getrawtransaction`), authenticated
  by the RPC cookie that Bitcoin publishes on its `public` volume. Bitcoin releases older than
  those two features are not accepted. The package mounts that volume read-only
  into its own container and passes the cookie to castor as a user and password; a new cookie
  (Bitcoin restarted) restarts castor, which reads its credentials once.

## Network Access and Interfaces

One interface, which serves Utreexo block proofs (BIP183 `getuproof`), headers and recent blocks
to peers over BIP324 only (no v1 P2P).

| Interface | Type  | Internal port | Preferred external port | Protocol      |
| --------- | ----- | ------------- | ----------------------- | ------------- |
| `p2p`     | `p2p` | 8333          | 8335                    | raw TCP, BIP324 |

castor listens on `[::]`, IPv6 and IPv4. Bitcoin holds external port 8333, hence the preferred
8335.

## Installation and First-Run Flow

Upstream builds the forest by hand, from a datadir Bitcoin Core is not running on. On StartOS
the first start does it in three stages, all shown by the **Forest** health check:

1. **Hintsfile.** The package downloads the pinned mainnet hintsfile (about 116 MB, resuming
   broken transfers) and checks its SHA-256.
2. **Copy.** The Bitcoin kernel castor builds with takes write locks on Bitcoin's block index
   and chainstate databases, so it works on copies. The package waits for the user to stop
   Bitcoin, copies `blocks/index`, `chainstate` and `xor.dat` (a few minutes), links the block
   files, opens the copy with `bridge-hints` to check it, and reads its tip height. If Bitcoin
   was started during the copy, the copy is redone. If the tip is below the hintsfile's stop
   height, the copy is discarded and the package waits for Bitcoin to run (and sync) and then be
   stopped again.
3. **Build.** `bridge --build-forest` reads every block up to the hintsfile's stop height from
   the copy and Bitcoin's block files, read-only; Bitcoin can run again. This takes hours. An
   interrupted build cannot be resumed, so a restart begins it again from empty outputs. On
   success the copy is deleted and the service restarts into the steady state, which catches
   up from the stop height to Bitcoin's tip over RPC.

## Actions

None.

## Tasks

The package creates one task, on Bitcoin.

- **What raises it**: Bitcoin's configuration is pruned or lacks `txindex`.
- **Severity**: `critical`.
- **What clears it**: running Bitcoin's Auto-Configure action with pruning off and `txindex`
  on. It returns if either setting changes.
- **Where it appears**: on the Bitcoin service's page.

The first run also waits for the user to stop Bitcoin (see the Installation and First-Run Flow);
that request is the Forest health check's message, not a task.

## Health Checks

During the first run, one check describes the build; afterwards, two describe the service.

- **Forest** (first run only) is always `loading` and says which stage runs. It asks the user to
  stop Bitcoin during the copy stage, and to let Bitcoin sync further when it is below the stop
  height. Build progress is the highest block a worker has reached. A failure of the copy or the
  build shows as a service error with castor's message in the logs.
- **Peer Interface** succeeds once castor listens on its P2P port, after it has opened the
  forest and replayed its journal.
- **Proofs** compares the last block castor proved with Bitcoin's block count. `Catching up` is
  normal after the build and after downtime; `Bitcoin is not answering` means the RPC call
  failed (Bitcoin stopped, syncing, or its cookie not yet published).

## Backups and Restore

Nothing is backed up. The forest is hundreds of gigabytes and is rebuilt from Bitcoin, so a
restored Castor starts with an empty volume and runs the first-run flow again, copy included.

## Limitations and Differences

1. Mainnet only, x86_64 only.
2. The first run needs Bitcoin stopped for a few minutes, synced past the hintsfile's stop
   height, and hundreds of gigabytes of free space.
3. The hintsfile is downloaded from Vinteum's hints server and trusted: a wrong file yields
   proofs that peers reject. Generating it locally with `bridge-hints` is not offered.
4. No Esplora backend; castor always follows the Bitcoin service.
5. castor offers no outbound connections, Tor transport or RPC interface of its own.

---

## Quick Reference for AI Consumers

```yaml
package_id: castor
image: built from the castor submodule (Dockerfile)
architectures: [x86_64]
subcontainers: [copy-sub, forest-sub, castor-sub]
volumes:
  main: /data
file_models:
  - store.json
startos_managed_env_vars:
  - DATA_DIR
  - HOME
  - P2P_HOST
  - P2P_PORT
  - BITCOIN_CORE_RPC_URL
  - BITCOIN_CORE_RPC_USER
  - BITCOIN_CORE_RPC_PASSWORD
dependencies: [bitcoind]
interfaces:
  p2p: { type: p2p, port: 8333 }
actions: []
tasks:
  - { action: bitcoind/autoconfig, severity: critical }
health_checks:
  - forest-progress
  - castor
  - proofs
```
