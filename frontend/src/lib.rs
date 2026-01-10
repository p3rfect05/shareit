use wasm_bindgen::prelude::*;
use gloo_net::http::Request;
use serde::{Deserialize, Serialize};


#[derive(Deserialize, Serialize)]
struct FileItem {
    file_name: String,
    size: u64,
    modified_at: String,
}

#[wasm_bindgen]
pub async fn get_files() -> Result<JsValue, JsValue>{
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