
# syntax=docker/dockerfile:1.6
# Build context: repository root
# Render: Root Directory blank
# Dockerfile Path: backend/Dockerfile
#
# Android APK compilation and signing run in GitHub Actions.
# Render runs only the backend API and artifact delivery service.

ARG RUST_VERSION=1.94.1
ARG SOURCE_DATE_EPOCH=0

FROM rust:${RUST_VERSION}-slim-bookworm AS builder

ARG SOURCE_DATE_EPOCH

ENV SOURCE_DATE_EPOCH=${SOURCE_DATE_EPOCH}
ENV CARGO_TERM_COLOR=never

RUN apt-get update && apt-get install -y --no-install-recommends \
    pkg-config \
    libssl-dev \
    ca-certificates \
    clang \
    make \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY backend/Cargo.toml backend/Cargo.lock ./
COPY backend/rust-toolchain.toml ./

# Dependency layer cache.
RUN mkdir -p src src/bin && \
    echo "fn main() {}" > src/main.rs && \
    echo "" > src/lib.rs && \
    for b in hash_password rotate_dek mint_operator verify_audit recover_deadman; do \
        echo "fn main() {}" > "src/bin/${b}.rs"; \
    done && \
    cargo build --release --locked

COPY backend/src ./src
COPY backend/migrations ./migrations

RUN touch src/main.rs src/lib.rs && \
    cargo build --release --locked && \
    (strip target/release/platform-backend || true)

FROM debian:bookworm-slim AS runtime

ARG SOURCE_DATE_EPOCH

ENV SOURCE_DATE_EPOCH=${SOURCE_DATE_EPOCH}

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    libssl3 \
    curl \
    python3 \
    unzip \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --gid 10001 platform \
    && useradd \
        --uid 10001 \
        --gid 10001 \
        --shell /usr/sbin/nologin \
        --create-home platform \
    && mkdir -p /app /tmp/platform_apk_builds \
    && chown -R platform:platform /app /tmp/platform_apk_builds

WORKDIR /app

COPY --from=builder /app/target/release/platform-backend /usr/local/bin/platform-backend
COPY backend/migrations ./migrations

RUN chown -R platform:platform /app

USER platform

EXPOSE 8080

ENTRYPOINT ["/usr/local/bin/platform-backend"]
