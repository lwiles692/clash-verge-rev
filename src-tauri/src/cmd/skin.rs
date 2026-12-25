use super::{CmdResult, StringifyErr as _};
use crate::core::skin::{self as skins, SkinPackage};

#[tauri::command]
#[specta::specta]
pub async fn list_skins() -> CmdResult<Vec<SkinPackage>> {
    skins::list_skins().await.stringify_err()
}

#[tauri::command]
#[specta::specta]
pub async fn apply_skin(id: std::string::String) -> CmdResult<SkinPackage> {
    skins::apply_skin(&id).await.stringify_err()
}

#[tauri::command]
#[specta::specta]
pub async fn save_custom_skin(skin: SkinPackage, allow_overwrite: bool) -> CmdResult<SkinPackage> {
    skins::save_custom_skin(skin, allow_overwrite).await.stringify_err()
}

#[tauri::command]
#[specta::specta]
pub async fn delete_custom_skin(id: std::string::String) -> CmdResult {
    skins::delete_custom_skin(&id).await.stringify_err()
}

#[tauri::command]
#[specta::specta]
pub async fn import_skin_file(path: std::string::String) -> CmdResult<SkinPackage> {
    skins::import_skin_file(std::path::Path::new(&path))
        .await
        .stringify_err()
}

#[tauri::command]
#[specta::specta]
pub async fn export_skin_file(id: std::string::String, path: std::string::String) -> CmdResult {
    skins::export_skin_file(&id, std::path::Path::new(&path))
        .await
        .stringify_err()
}
