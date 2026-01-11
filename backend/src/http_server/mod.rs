use futures_util::StreamExt;
use tokio::time::{self, Duration};
use std::collections::{HashMap};
use std::path::PathBuf;
use std::sync::Arc;
use axum::extract::{DefaultBodyLimit, Multipart, Path, State};
use axum::http::{header, HeaderMap, HeaderValue, StatusCode};
use axum::response::{IntoResponse, Response};
use tower_http::services::{ServeDir, ServeFile};
use axum::{Json, Router};
use axum::routing::{get, get_service, post};
use tower_http::limit::RequestBodyLimitLayer;
use chrono::{DateTime, Utc};
use tokio::sync::RwLock;
use tokio::fs;
use anyhow::{anyhow, Result};
use tokio::io::AsyncWriteExt;
use sanitize_filename::sanitize;
use serde::{Serialize};
use tokio::process::Command;
use rand::Rng;

const TMP_FILE_PREFIX: &str = ".tmp_";

pub struct Config {
    pub poll_ms: u64,
    pub root: PathBuf
}

pub async fn get_app(cfg: Config) -> Router {
    let app_state = AppState::new(cfg).await;

    let static_dir: PathBuf =
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../frontend/static");

    let index_file: PathBuf =
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../frontend/static/index.html");

    Router::new()
        .route("/file/{id}", get(download_file))
        .route("/file/upload", post(upload_file))
        .route("/file", get(list_files))
        .route("/file/files/{token}", get(download_files_by_token_zip))
        .route("/get_download_token", post(get_download_token))
        .route_service("/", get_service(ServeFile::new(index_file)))
        .fallback_service(ServeDir::new(static_dir))
        .layer(DefaultBodyLimit::disable())
        .layer(RequestBodyLimitLayer::new(
            250 * 1024 * 1024, /* 250mb */
        ))
        .with_state(app_state)
}

struct Entry {
    size: u64,             // для dir можно 0
    modified: DateTime<Utc>,  // для сортировки/инвалидации
}

#[derive(Clone)]
struct AppState {
    root: Arc<PathBuf>,
    index: Arc<RwLock<HashMap<String, Entry>>>,
    files_by_token: Arc<RwLock<HashMap<String, Vec<String>>>>
}

impl AppState {
    async fn new(cfg: Config) -> Self {
        if !cfg.root.is_dir() {
            panic!("{} must be folder", cfg.root.display())
        }

        let index = Arc::new(RwLock::new(HashMap::new()));

        tokio::spawn(
            sync_with_dir(cfg.root.clone(), cfg.poll_ms.clone(), index.clone())
        );

        Self {
            root: Arc::new(PathBuf::from(cfg.root)),
            index,
            files_by_token: Arc::new(RwLock::new(HashMap::new()))
        }
    }
}

#[derive(Serialize)]
struct ListFilesResponse {
    file_name: String,
    size: u64,
    modified_at: String
}
async fn list_files(
    State(state): State<AppState>,
) -> Response {
    let mut res = vec![];
    let index = state.index.read().await;

    for (key, value) in index.iter() {
        res.push((value.modified,ListFilesResponse{
            file_name: key.clone(),
            size: value.size,
            modified_at: value.modified.format("%Y-%m-%d %H:%M:%S").to_string()
        }))
    }

    res.sort_by(|a, b| b.0.cmp(&a.0));


    let res: Vec<ListFilesResponse> = res
        .into_iter()
        .map(|(_, item)| item)
        .collect();

    Json(res).into_response()
}

async fn download_file(
    State(state): State<AppState>,
    Path(name): Path<String>
) -> Result<Response, Response> {
    let name = safe_filename(&name)
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR.into_response())?;

    {
        let index = state.index.read().await;

        if !index.contains_key(&name) {
            return Err(StatusCode::NOT_FOUND.into_response())
        }
    }

    let path = state.root.join(&name);

    let file = fs::File::open(&path).await
        .map_err(|_| StatusCode::NOT_FOUND.into_response())?;

    let stream = tokio_util::io::ReaderStream::new(file);
    let body = axum::body::Body::from_stream(stream);

    let mut headers = HeaderMap::new();
    headers.insert(
        header::CONTENT_DISPOSITION,
        HeaderValue::from_str(&format!("attachment; filename=\"{}\"", name)).unwrap(),
    );

    Ok((StatusCode::OK, headers, body).into_response())
}


async fn upload_file(
    State(state): State<AppState>,
    mut multipart: Multipart,
) -> Result<Response, Response> {
    while let Ok(Some(mut field)) = multipart.next_field().await {
        if field.name() != Some("file") {
            continue;
        }

        let name = field.file_name().ok_or(StatusCode::INTERNAL_SERVER_ERROR.into_response())?;

        let name = safe_filename(name)
            .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR.into_response())?;

        let path = state.root.join(&name);
        let tmp = state.root.join(format!("{}{}", TMP_FILE_PREFIX, name));

        let mut f = fs::File::create(&tmp).await
            .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR.into_response())?;

        while let Ok(Some(chunk)) = field.chunk().await {
            f.write_all(&chunk).await
                .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR.into_response())?;
        }

        f.flush().await.ok();
        drop(f);

        tokio::fs::rename(&tmp, &path).await
            .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR.into_response())?;

        let meta = tokio::fs::metadata(&path).await
            .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR.into_response())?;

        let entry = Entry {
            size: meta.len(),
            modified: match meta.modified() {
                Ok(time) => time.into(),
                Err(_) => Utc::now()
            },
        };

        {
            let mut index = state.index.write().await;
            index.insert(name.clone(), entry);
        }

        return Ok(StatusCode::CREATED.into_response());
    }

    Err((StatusCode::BAD_REQUEST, "no file").into_response())
}


fn random_token(len: usize) -> String {
    const CHARSET: &[u8] = b"abcdefghijklmnopqrstuvwxyz0123456789";
    let mut rng = rand::rng();

    (0..len)
        .map(|_| {
            let idx = rng.random_range(0..CHARSET.len());
            CHARSET[idx] as char
        })
        .collect()
}
async fn get_download_token(
    State(state): State<AppState>,
    Json(files): Json<Vec<String>>
) -> Result<String, Response> {
    let index = state.index.read().await;

    for file in files.iter() {
        if !index.contains_key(file) {
            return Err(StatusCode::NOT_FOUND.into_response())
        }
    }

    let mut files_by_tokens = state.files_by_token.write().await;

    let token = random_token(10);
    files_by_tokens.insert(token.clone(), files);

    Ok(token)
}


async fn download_files_by_token_zip(
    State(state): State<AppState>,
    Path(token): Path<String>
) -> Result<Response, Response> {
    let files;

    {
        let mut files_by_tokens = state.files_by_token.write().await;

        files = files_by_tokens.remove(&token).ok_or(
            StatusCode::NOT_FOUND.into_response()
        )?;
    }

    {
        let index = state.index.read().await;
        for file in files.iter() {
            if !index.contains_key(file) {
                return Err(StatusCode::NOT_FOUND.into_response())
            }
        }
    }

    let tempdir = tempfile::tempdir()
        .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()).into_response())?;

    let zip_path = tempdir.path().join("shareit.zip");

    let mut cmd = Command::new("zip");
    cmd.current_dir(&*state.root)
        .arg("-r")
        .arg(&zip_path);

    for file in &files {
        cmd.arg(file);
    }

    let status = cmd.status().await
        .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()).into_response())?;

    if !status.success() {
        return Err((StatusCode::INTERNAL_SERVER_ERROR, "could not zip").into_response())
    }

    let file = fs::File::open(&zip_path).await
        .map_err(|_| StatusCode::NOT_FOUND.into_response())?;

    let stream = tokio_util::io::ReaderStream::new(file);

    let stream = stream.map(move |chunk| {
        _ = &tempdir;
        chunk
    });

    let body = axum::body::Body::from_stream(stream);

    let mut headers = HeaderMap::new();
    headers.insert(
        header::CONTENT_DISPOSITION,
        HeaderValue::from_str(&format!("attachment; filename=\"{}\"", "full_share.zip")).unwrap(),
    );

    Ok((StatusCode::OK, headers, body).into_response())
}

async fn sync_with_dir(
    root: PathBuf,
    poll_ms: u64,
    index: Arc<RwLock<HashMap<String, Entry>>>,
) -> ! {
    let mut ticker = time::interval(Duration::from_millis(poll_ms));
    ticker.set_missed_tick_behavior(time::MissedTickBehavior::Skip);

    loop {
        ticker.tick().await;

        let mut new_index = HashMap::new();

        let mut rd = match tokio::fs::read_dir(&root).await {
            Ok(rd) => rd,
            Err(_) => continue, // папка временно недоступна
        };

        while let Ok(Some(file)) = rd.next_entry().await {
            let file_type = match file.file_type().await {
                Ok(t) => t,
                _ => continue,
            };

            if !file_type.is_file() {
                continue;
            }

            let name = file.file_name();

            let name = match name.to_str() {
                Some(s) => s,
                None => {
                    // не UTF-8 → пропускаем
                    continue;
                }
            };

            // игнорим временные файлы upload
            if name.starts_with(TMP_FILE_PREFIX) {
                continue;
            }

            let meta = match file.metadata().await {
                Ok(t) => t,
                _ => continue
            };

            let entry = Entry {
                size: meta.len(),
                modified: match meta.modified() {
                    Ok(time) => time.into(),
                    Err(_) => Utc::now()
                },
            };

            new_index.insert(name.to_string(), entry);
        }

        {
            let mut index = index.write().await;

            // удалить всё, чего больше нет на диске
            index.retain(|k, _| new_index.contains_key(k));

            // добавить/обновить
            index.extend(new_index);
        }

    }
}

fn safe_filename(input: &str) -> Result<String> {
    let name = sanitize(input);

    if name.is_empty() || name == "." || name == ".." {
        Err(anyhow!("invalid name: {}", input))
    } else {
        Ok(name.to_string())
    }
}

