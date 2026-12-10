# Platform Backend (Axum + PostgreSQL + Redis + NATS + MinIO)

## Quick Start

1. Copy `.env.example` to `.env` and populate 32-byte base64 secrets (`openssl rand -base64 32`).
2. Start infrastructure services:
   `docker-compose up -d postgres redis nats minio`
3. Run database migrations:
   `cargo sqlx migrate run`
4. Launch the gateway server:
   `cargo run --release`

## CLI Utilities

- `cargo run --bin hash_password -- <password>`
- `cargo run --bin mint_operator -- --email admin@example.com --password <pass> --role admin`
- `cargo run --bin rotate_dek -- --device-id <uuid>`
- `cargo run --bin verify_audit`
- `cargo run --bin recover_deadman -- --shares 01:...,02:...,03:...`
