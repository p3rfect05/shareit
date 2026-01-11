use wasm_bindgen::prelude::*;
use gloo_net::http::Request;
use serde::{Deserialize, Serialize};
use web_sys::{FormData, File};


#[derive(Deserialize, Serialize)]
struct FileItem {
    file_name: String,
    size: u64,
    modified_at: String,
}

#[wasm_bindgen]
pub async fn list_files() -> Result<JsValue, JsValue>{
    let items: Vec<FileItem> = Request::get("/file")
        .send()
        .await
        .map_err(|e| JsValue::from_str(&e.to_string()))?
        .json::<Vec<FileItem>>()
        .await
        .map_err(|e| JsValue::from_str(&e.to_string()))?;

    serde_wasm_bindgen::to_value(&items)
        .map_err(|e| JsValue::from_str(&e.to_string()))
}

#[wasm_bindgen]
pub async fn post_file(file: File) -> Result<(), JsValue>{
    let form = FormData::new()?;

    form.append_with_blob_and_filename(
        "file",
        &file,
        &file.name(),
    )?;

    Request::post("/file/upload")
        .body(form)
        .map_err(|e| JsValue::from_str(&e.to_string()))?
        .send()
        .await
        .map_err(|e| JsValue::from_str(&e.to_string()))?;

    Ok(())
}
