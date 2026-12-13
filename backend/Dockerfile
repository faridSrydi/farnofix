# syntax=docker/dockerfile:1

# ==============================================================================
# Stage 1: Builder (Compiles the requested Rust microservice binary in --release)
# ==============================================================================
FROM rust:1-bookworm AS builder

ARG BIN_NAME
RUN test -n "$BIN_NAME" || (echo "BIN_NAME build-arg is required" && exit 1)

WORKDIR /usr/src/farnovix

# Copy manifests & lockfile first for deterministic builds
COPY Cargo.toml Cargo.lock ./
COPY crates/common/Cargo.toml crates/common/Cargo.toml
COPY services/api-gateway/Cargo.toml services/api-gateway/Cargo.toml
COPY services/user-service/Cargo.toml services/user-service/Cargo.toml
COPY services/event-service/Cargo.toml services/event-service/Cargo.toml
COPY services/booking-service/Cargo.toml services/booking-service/Cargo.toml
COPY services/payment-service/Cargo.toml services/payment-service/Cargo.toml
COPY services/ticket-service/Cargo.toml services/ticket-service/Cargo.toml
COPY services/notification-service/Cargo.toml services/notification-service/Cargo.toml

# Copy full source & migrations
COPY crates ./crates
COPY services ./services
COPY migrations ./migrations

RUN cargo build --release --bin "${BIN_NAME}" && \
    cp "/usr/src/farnovix/target/release/${BIN_NAME}" /usr/local/bin/service-bin

# ==============================================================================
# Stage 2: Minimal Production Runtime (Zero-GC stripped binary, non-root user)
# ==============================================================================
FROM debian:bookworm-slim AS runtime

RUN apt-get update && \
    apt-get install -y --no-install-recommends ca-certificates curl && \
    rm -rf /var/lib/apt/lists/* && \
    useradd --system --uid 10001 --create-home farnovix

WORKDIR /app

COPY --from=builder /usr/local/bin/service-bin /app/service-bin
COPY --from=builder /usr/src/farnovix/migrations /app/migrations
RUN mkdir -p /app/uploads && chown -R farnovix:farnovix /app/uploads

USER farnovix

ENTRYPOINT ["/app/service-bin"]
