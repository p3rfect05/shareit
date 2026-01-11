mod http_server;

use std::path::PathBuf;
use clap::{Parser};
use anyhow::{Result};
use tracing_subscriber::{layer::SubscriberExt, util::SubscriberInitExt};


#[derive(Parser, Debug, Clone)]
#[command(name = "shareit", about = "Share folder on local network")]
struct CliArgs {
    #[arg(help="Working directory", value_name="FOLDER")]
    root: PathBuf,
    #[arg(long, short='p', value_name="MS", help="Frequency of directory polling for new files", default_value_t = 1000)]
    poll_ms: u64,
    #[arg(long, value_name="PORT", help="Port that application will be listening on", required = true)]
    port: u16
}

#[tokio::main]
async fn main() -> Result<()>{
    tracing_subscriber::registry()
        .with(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| format!("{}=debug", env!("CARGO_CRATE_NAME")).into()),
        )
        .with(tracing_subscriber::fmt::layer())
        .init();

    let args = CliArgs::parse();
    // build our application with some routes
    let app = http_server::get_app(http_server::Config{
        poll_ms: args.poll_ms,
        root: args.root.clone()

    }).await;

    // run it
    let listener = tokio::net::TcpListener::bind(("0.0.0.0", args.port))
        .await?;
    tracing::debug!("listening on {}, folder using: {}", listener.local_addr().unwrap(), args.root.display());
    axum::serve(listener, app).await?;

    Ok(())
}
