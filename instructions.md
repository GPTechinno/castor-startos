# Castor

## Documentation

- [Castor README](https://github.com/getfloresta/castor/blob/main/README.md) — what the bridge does, its P2P interface and its operation
- [Castor design notes](https://github.com/getfloresta/castor/blob/main/docs/design.md) — the forest, the steady-state prover and their storage

## What you get on StartOS

A Utreexo bridge fed by your own Bitcoin node: Utreexo nodes on your network (or anywhere you
publish its Peer Interface) get block proofs, headers and recent blocks from it instead of from a
public bridge.

## Getting set up

Castor needs Bitcoin unpruned, with txindex enabled, fully synced, and several hundred gigabytes
of free space for its forest.

1. Install Bitcoin if it is not installed, and accept its task to disable pruning and enable
   txindex.
2. Start Castor. It downloads its hintsfile, then its **Forest** health check asks you to stop
   Bitcoin.
3. Stop Bitcoin. Castor copies Bitcoin's block index, which takes a few minutes. When the Forest
   health check says that Bitcoin can run again, start Bitcoin.
4. Wait for the forest. The Forest health check shows the block it has reached; the build takes
   several hours. If it says that Bitcoin is behind, start Bitcoin, let it sync, and stop it
   again when asked.
5. Castor then restarts by itself and catches up with Bitcoin. Once **Proofs** reports that it
   proves each new block, it is in service.

## Using Castor

Point a Utreexo node at the address of Castor's **Peer Interface**. It speaks encrypted P2P
(BIP324) only, and serves proofs and headers, plus recent blocks; older blocks come from ordinary
Bitcoin peers.
