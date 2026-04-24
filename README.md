# ShareIt

ShareIt is a small local-network file sharing service. Run it on one device, open the web page from another device on the same Wi-Fi or LAN, and move files between them without uploading anything to a third-party server.

![ShareIt screenshot placeholder](docs/screenshot-placeholder.png)

## Why It Exists

Sending a file from one nearby device to another is often more complicated than it should be. Cloud drives require accounts, messaging apps compress or limit files, USB drives are inconvenient, and many "quick share" tools depend on external infrastructure.

ShareIt solves the simple case directly: devices that can already see each other on the same network should be able to exchange files through a browser.

## What It Does

- Shares a chosen local folder over HTTP.
- Shows the folder contents in a clean web interface.
- Uploads files from any browser on the local network.
- Downloads one file directly.
- Downloads multiple selected files as a ZIP archive.
- Generates QR-based tokenized download links for quick handoff to a phone or another device.
- Keeps files on your own machine instead of routing them through a remote server.

## How It Works

ShareIt starts a Rust backend that listens on `0.0.0.0:<port>` and serves both the API and the static web UI. The selected folder is the shared storage area:

- files already in the folder appear in the browser;
- uploaded files are saved into that folder;
- selected files can be downloaded directly or packed into a ZIP on demand.

The service is intended for trusted local networks. It does not provide authentication or internet-facing access control.

## Requirements

- Rust toolchain with Cargo.
- `wasm32-unknown-unknown` Rust target for building the frontend.
- `wasm-bindgen` CLI for generating browser-ready WebAssembly bindings.
- `zip` command-line tool for multi-file downloads.

Install the Rust target:

```sh
rustup target add wasm32-unknown-unknown
```

Install `wasm-bindgen` CLI:

```sh
cargo install wasm-bindgen-cli
```

On macOS, `zip` is usually already available. On Linux, install it with your system package manager if needed.

## Build

Build the frontend WebAssembly bundle and the backend binary:

```sh
make build
```

This runs:

```sh
cargo build -p frontend --target wasm32-unknown-unknown --release
wasm-bindgen --target web --out-dir frontend/static/pkg --no-typescript target/wasm32-unknown-unknown/release/frontend.wasm
cargo build --release -p shareit
```

## Run

Choose a folder to share and a port:

```sh
make run folder=/path/to/shared/folder port=<port>
```

Or run the binary directly:

```sh
./target/release/shareit /path/to/shared/folder --port <port>
```

Then open the service in a browser:

```text
http://localhost:<port>
```

From another device on the same network, use the host machine's local IP address:

```text
http://192.168.1.25:<port>
```

Replace `192.168.1.25` with the actual IP address of the device running ShareIt.

You can often use the computer name instead of the IP address. This is convenient because the name usually stays the same even when the local IP address changes.

On macOS, use the Mac's computer name:

```text
http://your-mac-name:<port>
```

On Linux, the hostname may work if local name resolution is enabled:

```text
http://your-linux-hostname:<port>
```

On Windows, local network name resolution may also work with the PC name:

```text
http://your-pc-name:<port>
```

If the name does not open, use the IP address instead. Name resolution depends on the operating system and local network settings.

## Development

For a quick debug run:

```sh
cargo run -p shareit -- /path/to/shared/folder --port <port>
```

If you change the frontend Rust code, rebuild the WebAssembly bundle:

```sh
make build_front
```

## Notes

- The upload body limit is currently `250 MB`.
- Multi-file downloads require the `zip` executable to be available in `PATH`.
- The shared folder must already exist before starting the service.
- Anyone who can reach the service on the local network can upload and download files.
