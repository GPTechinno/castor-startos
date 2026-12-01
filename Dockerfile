FROM rust:1.89.0-slim-bookworm AS build

RUN apt-get update \
    && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
        build-essential \
        cmake \
        libboost-dev \
        patch \
        pkg-config \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /build
COPY ./castor/Cargo.toml ./castor/Cargo.lock ./
COPY ./castor/src ./src
# Upstream deltas carried until upstream takes them: see patches/README.md. --fuzz=0 so a
# submodule bump that changes their context fails the build instead of applying elsewhere.
COPY ./patches ./patches
RUN set -e; for p in ./patches/*.patch; do [ -e "$p" ] || continue; echo "applying $p"; patch -p1 --fuzz=0 <"$p"; done
RUN cargo build --locked --release --bins

FROM debian:bookworm-slim

RUN apt-get update \
    && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
        ca-certificates \
        libstdc++6 \
    && rm -rf /var/lib/apt/lists/*

COPY --from=build /build/target/release/bridge /usr/local/bin/bridge
COPY --from=build /build/target/release/bridge-hints /usr/local/bin/bridge-hints

WORKDIR /data
