# Carried patches

Deltas applied to the `castor` submodule at build time, in filename order, by the
`patch -p1 --fuzz=0` step in the [Dockerfile](../Dockerfile). `--fuzz=0` is deliberate: after a
submodule bump a patch whose context has changed must fail the build, not apply somewhere else.

None is carried at present.

## Retired

- **0001 — shut down gracefully on SIGTERM.** Castor flushed its pending work and closed its
  journal only when `ctrlc`'s handler set its shutdown flag, and without `ctrlc`'s `termination`
  feature that handler caught SIGINT alone, so every StartOS stop (SIGTERM) killed it without a
  flush. The patch enabled the feature. Upstream merged the same change as
  getfloresta/castor#33 (`c627d09`, 2026-12-01), and the patch was retired with the submodule's
  bump to that commit.
