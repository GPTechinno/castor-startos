# Carried patches

Deltas applied to the `castor` submodule at build time, in filename order, by the
`patch -p1 --fuzz=0` step in the [Dockerfile](../Dockerfile). `--fuzz=0` is deliberate: after a
submodule bump a patch whose context has changed must fail the build, not apply somewhere else.

## 0001 — shut down gracefully on SIGTERM

**Retire when:** upstream handles SIGTERM (for example by enabling `ctrlc`'s `termination`
feature) and the submodule is bumped past it.

Castor flushes its pending work and closes its journal when its shutdown flag is set, and only
the `ctrlc` handler sets that flag. Without the `termination` feature, `ctrlc` catches SIGINT
alone. StartOS stops a service with SIGTERM, so castor died without flushing on every stop and
relied on replaying its journal at the next start, which its README does not guarantee after a
hard kill. The patch enables the feature, so SIGTERM (and SIGHUP) set the same flag as Ctrl-C. It
changes nothing in `Cargo.lock`.
