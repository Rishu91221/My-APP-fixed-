.PHONY: dev migrate test deploy clean

dev:
	docker-compose up -d postgres redis nats minio
	cargo run

migrate:
	sqlx migrate run

test:
	cargo test -- --nocapture

deploy:
	docker-compose up -d --build

clean:
	cargo clean
	docker-compose down -v
