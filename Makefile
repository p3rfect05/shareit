build_wasm:
	wasm-bindgen \
             --target web \
             --out-dir frontend/static/pkg \
             --no-typescript \
             target/wasm32-unknown-unknown/release/frontend.wasm
build_frontend:
	cargo build -p frontend --target wasm32-unknown-unknown --release && make build_wasm

build_backend:
	cargo build -p backend



