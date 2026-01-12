build_wasm:
	wasm-bindgen \
             --target web \
             --out-dir frontend/static/pkg \
             --no-typescript \
             target/wasm32-unknown-unknown/release/frontend.wasm
build_front:
	cargo build -p frontend --target wasm32-unknown-unknown --release && make build_wasm

build_back:
	cargo build --release -p shareit
build:
	make build_front && make build_back
run:
	./target/release/shareit $(folder) --port $(port)



