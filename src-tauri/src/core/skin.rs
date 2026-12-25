use crate::{
    config::{Config, IVerge},
    feat,
    utils::dirs,
};
use anyhow::{Context as _, Result, anyhow, bail};
use clash_verge_logging::{Type, logging};
use serde::{Deserialize, Serialize};
use std::{
    fs::{self, File, OpenOptions},
    future::Future,
    io::{Read as _, Write as _},
    path::{Path, PathBuf},
    sync::LazyLock,
};

pub const SKIN_SCHEMA_VERSION: u32 = 1;
pub const DEFAULT_SKIN_ID: &str = "classic";
pub const MAX_SKIN_FILE_BYTES: u64 = 512 * 1024;
pub const MAX_CUSTOM_CSS_BYTES: usize = 128 * 1024;

const BUILTIN_SKIN_IDS: [&str; 3] = ["classic", "warm-paper", "cool-slate"];

const LIGHT_BACKGROUND_FALLBACK: &str = "#F5F5F5";
const DARK_BACKGROUND_FALLBACK: &str = "#2E303D";

static SKIN_MUTATION_LOCK: LazyLock<tokio::sync::Mutex<()>> = LazyLock::new(|| tokio::sync::Mutex::new(()));

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, specta::Type)]
pub struct SkinPaletteTokens {
    pub primary_color: std::string::String,
    pub secondary_color: std::string::String,
    pub primary_text: std::string::String,
    pub secondary_text: std::string::String,
    pub info_color: std::string::String,
    pub error_color: std::string::String,
    pub warning_color: std::string::String,
    pub success_color: std::string::String,
    pub background_color: std::string::String,
    pub surface_color: std::string::String,
    pub sidebar_color: std::string::String,
    pub divider_color: std::string::String,
    pub selection_color: std::string::String,
    pub scroller_color: std::string::String,
    pub window_border_color: std::string::String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, specta::Type)]
#[serde(rename_all = "kebab-case")]
pub enum SkinUiPreset {
    Classic,
    WarmPaper,
    CoolSlate,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, specta::Type)]
pub struct SkinLayoutTokens {
    pub card_radius: u16,
    pub font_family: Option<std::string::String>,
    pub sidebar_width: Option<u16>,
    #[serde(default)]
    pub preset: Option<SkinUiPreset>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, specta::Type)]
pub struct SkinPackage {
    pub schema_version: u32,
    pub id: std::string::String,
    pub name: std::string::String,
    pub description: Option<std::string::String>,
    pub author: Option<std::string::String>,
    pub version: Option<std::string::String>,
    #[serde(default)]
    pub builtin: bool,
    pub light: SkinPaletteTokens,
    pub dark: SkinPaletteTokens,
    pub layout: SkinLayoutTokens,
    pub custom_css: Option<std::string::String>,
}

fn palette(colors: [&str; 15]) -> SkinPaletteTokens {
    let [
        primary_color,
        secondary_color,
        primary_text,
        secondary_text,
        info_color,
        error_color,
        warning_color,
        success_color,
        background_color,
        surface_color,
        sidebar_color,
        divider_color,
        selection_color,
        scroller_color,
        window_border_color,
    ] = colors.map(str::to_owned);
    SkinPaletteTokens {
        primary_color,
        secondary_color,
        primary_text,
        secondary_text,
        info_color,
        error_color,
        warning_color,
        success_color,
        background_color,
        surface_color,
        sidebar_color,
        divider_color,
        selection_color,
        scroller_color,
        window_border_color,
    }
}

fn classic_skin() -> SkinPackage {
    SkinPackage {
        schema_version: SKIN_SCHEMA_VERSION,
        id: "classic".into(),
        name: "Classic".into(),
        description: Some("Default Clash Verge Rev appearance".into()),
        author: None,
        version: None,
        builtin: true,
        light: palette([
            "#007AFF",
            "#FC9B76",
            "#000000",
            "#3C3C4399",
            "#007AFF",
            "#FF3B30",
            "#FF9500",
            "#06943D",
            "#F5F5F5",
            "#FFFFFF",
            "#F5F5F5",
            "rgba(0, 0, 0, 0.06)",
            "#F5F5F5",
            "#90939980",
            "#CCCCCC",
        ]),
        dark: palette([
            "#0A84FF",
            "#FF9F0A",
            "#FFFFFF",
            "#EBEBF599",
            "#0A84FF",
            "#FF453A",
            "#FF9F0A",
            "#30D158",
            "#2E303D",
            "#282A36",
            "#2E303D",
            "rgba(255, 255, 255, 0.06)",
            "#3E3E3E",
            "#555555",
            "#1E1E1E",
        ]),
        layout: SkinLayoutTokens {
            card_radius: 8,
            font_family: None,
            sidebar_width: None,
            preset: Some(SkinUiPreset::Classic),
        },
        custom_css: None,
    }
}

fn warm_paper_skin() -> SkinPackage {
    SkinPackage {
        schema_version: SKIN_SCHEMA_VERSION,
        id: "warm-paper".into(),
        name: "Warm Paper".into(),
        description: Some("Warm off-white canvas with soft rounded cards and calm contrast".into()),
        author: None,
        version: None,
        builtin: true,
        light: palette([
            "#0066D6",
            "#7A5AF8",
            "#1D1D1F",
            "#6E6E73",
            "#0891B2",
            "#B42318",
            "#9A3412",
            "#0B6E4F",
            "#F6F4EF",
            "#FFFFFF",
            "#EFECE4",
            "rgba(24, 28, 35, 0.07)",
            "#FFFFFF",
            "rgba(24, 28, 35, 0.18)",
            "rgba(24, 28, 35, 0.13)",
        ]),
        dark: palette([
            "#4D9BFF",
            "#9B8AFB",
            "#F3F1EC",
            "#A6A29A",
            "#38BDF8",
            "#F87171",
            "#FBBF24",
            "#34D399",
            "#1C1B19",
            "#252420",
            "#201F1C",
            "rgba(243, 241, 236, 0.08)",
            "#FFFFFF",
            "rgba(243, 241, 236, 0.22)",
            "rgba(243, 241, 236, 0.14)",
        ]),
        layout: SkinLayoutTokens {
            card_radius: 16,
            font_family: None,
            sidebar_width: Some(208),
            preset: Some(SkinUiPreset::WarmPaper),
        },
        custom_css: None,
    }
}

fn cool_slate_skin() -> SkinPackage {
    SkinPackage {
        schema_version: SKIN_SCHEMA_VERSION,
        id: "cool-slate".into(),
        name: "Cool Slate".into(),
        description: Some("Crisp slate surfaces in light mode and deep graphite precision in dark mode".into()),
        author: None,
        version: None,
        builtin: true,
        light: palette([
            "#007AFF",
            "#0EA5E9",
            "#111827",
            "#525B6B",
            "#007AFF",
            "#DC2626",
            "#D97706",
            "#16A34A",
            "#F6F7F9",
            "#FFFFFF",
            "#F1F2F5",
            "rgba(15, 23, 42, 0.07)",
            "#FFFFFF",
            "rgba(15, 23, 42, 0.14)",
            "rgba(15, 23, 42, 0.13)",
        ]),
        dark: palette([
            "#0A84FF",
            "#38BDF8",
            "#F1F3F8",
            "#9CA3B4",
            "#0A84FF",
            "#FF453A",
            "#FF9F0A",
            "#30D158",
            "#13151A",
            "#1E2129",
            "#181A20",
            "rgba(255, 255, 255, 0.08)",
            "#FFFFFF",
            "rgba(255, 255, 255, 0.18)",
            "rgba(255, 255, 255, 0.15)",
        ]),
        layout: SkinLayoutTokens {
            card_radius: 10,
            font_family: None,
            sidebar_width: Some(228),
            preset: Some(SkinUiPreset::CoolSlate),
        },
        custom_css: None,
    }
}

pub fn builtin_skins() -> Vec<SkinPackage> {
    vec![classic_skin(), warm_paper_skin(), cool_slate_skin()]
}

fn is_builtin_skin_id(id: &str) -> bool {
    BUILTIN_SKIN_IDS.contains(&id)
}

pub fn validate_skin_id(id: &str) -> Result<()> {
    let bytes = id.as_bytes();
    if bytes.is_empty() || bytes.len() > 64 {
        bail!("skin id must be 1 to 64 characters");
    }
    if !bytes[0].is_ascii_lowercase() && !bytes[0].is_ascii_digit() {
        bail!("skin id must start with a lowercase letter or digit");
    }
    if !bytes[1..]
        .iter()
        .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || matches!(byte, b'_' | b'-'))
    {
        bail!("skin id may only contain lowercase letters, digits, '-' and '_'");
    }
    Ok(())
}

fn palette_entries(palette: &SkinPaletteTokens) -> [(&'static str, &str); 15] {
    [
        ("primary_color", &palette.primary_color),
        ("secondary_color", &palette.secondary_color),
        ("primary_text", &palette.primary_text),
        ("secondary_text", &palette.secondary_text),
        ("info_color", &palette.info_color),
        ("error_color", &palette.error_color),
        ("warning_color", &palette.warning_color),
        ("success_color", &palette.success_color),
        ("background_color", &palette.background_color),
        ("surface_color", &palette.surface_color),
        ("sidebar_color", &palette.sidebar_color),
        ("divider_color", &palette.divider_color),
        ("selection_color", &palette.selection_color),
        ("scroller_color", &palette.scroller_color),
        ("window_border_color", &palette.window_border_color),
    ]
}

fn parse_number(value: &str) -> Option<f64> {
    let value = value.trim();
    if value.is_empty()
        || !value.bytes().all(|byte| byte.is_ascii_digit() || byte == b'.')
        || !value.bytes().any(|byte| byte.is_ascii_digit())
        || value.bytes().filter(|byte| *byte == b'.').count() > 1
    {
        return None;
    }
    value.parse::<f64>().ok().filter(|number| number.is_finite())
}

fn parse_percent(value: &str) -> Option<f64> {
    parse_number(value.trim().strip_suffix('%')?)
}

fn parse_alpha(value: &str) -> bool {
    parse_number(value).is_some_and(|alpha| (0.0..=1.0).contains(&alpha))
}

fn parse_rgb_channel(value: &str) -> bool {
    parse_number(value).is_some_and(|number| (0.0..=255.0).contains(&number))
}

fn parse_hue(value: &str) -> bool {
    parse_number(value).is_some_and(|number| (0.0..=360.0).contains(&number))
}

fn parse_saturation_or_lightness(value: &str) -> bool {
    parse_percent(value).is_some_and(|number| (0.0..=100.0).contains(&number))
}

fn validate_hex_color(value: &str) -> bool {
    let Some(hex) = value.strip_prefix('#') else {
        return false;
    };
    matches!(hex.len(), 3 | 4 | 6 | 8) && hex.bytes().all(|byte| byte.is_ascii_hexdigit())
}

fn validate_function_color(value: &str) -> bool {
    let Some(open) = value.find('(') else {
        return false;
    };
    if !value.ends_with(')') {
        return false;
    }
    let name = value[..open].trim();
    let arguments: Vec<&str> = value[open + 1..value.len() - 1].split(',').map(str::trim).collect();
    match name.to_ascii_lowercase().as_str() {
        "rgb" => arguments.len() == 3 && arguments.iter().all(|arg| parse_rgb_channel(arg)),
        "rgba" => {
            arguments.len() == 4 && arguments[..3].iter().all(|arg| parse_rgb_channel(arg)) && parse_alpha(arguments[3])
        }
        "hsl" => {
            arguments.len() == 3
                && parse_hue(arguments[0])
                && parse_saturation_or_lightness(arguments[1])
                && parse_saturation_or_lightness(arguments[2])
        }
        "hsla" => {
            arguments.len() == 4
                && parse_hue(arguments[0])
                && parse_saturation_or_lightness(arguments[1])
                && parse_saturation_or_lightness(arguments[2])
                && parse_alpha(arguments[3])
        }
        _ => false,
    }
}

fn validate_color_value(value: &str) -> bool {
    if value.starts_with('#') {
        validate_hex_color(value)
    } else {
        validate_function_color(value)
    }
}

fn validate_color(field: &str, value: &str) -> Result<()> {
    if value.trim().is_empty() {
        bail!("skin color field '{field}' must not be empty");
    }
    if value.chars().count() > 64 {
        bail!("skin color field '{field}' exceeds 64 characters");
    }
    if value
        .chars()
        .any(|ch| ch.is_control() || matches!(ch, ';' | '{' | '}' | '<' | '>' | '"' | '\\'))
    {
        bail!("skin color field '{field}' contains unsupported characters");
    }
    if !validate_color_value(value.trim()) {
        bail!("skin color field '{field}' is not a valid CSS color");
    }
    Ok(())
}

fn normalize_color(value: &str) -> String {
    let trimmed = value.trim();
    match trimmed.find('(') {
        Some(open) => format!("{}{}", trimmed[..open].trim().to_ascii_lowercase(), &trimmed[open..]),
        None => trimmed.to_owned(),
    }
}

const fn palette_entries_mut(palette: &mut SkinPaletteTokens) -> [&mut std::string::String; 15] {
    [
        &mut palette.primary_color,
        &mut palette.secondary_color,
        &mut palette.primary_text,
        &mut palette.secondary_text,
        &mut palette.info_color,
        &mut palette.error_color,
        &mut palette.warning_color,
        &mut palette.success_color,
        &mut palette.background_color,
        &mut palette.surface_color,
        &mut palette.sidebar_color,
        &mut palette.divider_color,
        &mut palette.selection_color,
        &mut palette.scroller_color,
        &mut palette.window_border_color,
    ]
}

fn normalize_palette(palette: &mut SkinPaletteTokens) {
    for value in palette_entries_mut(palette) {
        *value = normalize_color(value);
    }
}

pub fn normalize_skin_package(skin: &mut SkinPackage) {
    normalize_palette(&mut skin.light);
    normalize_palette(&mut skin.dark);
}

fn validate_palette(name: &str, palette: &SkinPaletteTokens) -> Result<()> {
    for (field, value) in palette_entries(palette) {
        validate_color(&format!("{name}.{field}"), value)?;
    }
    Ok(())
}

fn validate_optional_text(field: &str, value: Option<&str>, max_len: usize) -> Result<()> {
    if let Some(value) = value
        && value.chars().count() > max_len
    {
        bail!("skin field '{field}' exceeds {max_len} characters");
    }
    Ok(())
}

fn validate_layout(layout: &SkinLayoutTokens) -> Result<()> {
    if layout.card_radius > 32 {
        bail!("skin layout card_radius must be at most 32");
    }
    if let Some(width) = layout.sidebar_width
        && !(160..=320).contains(&width)
    {
        bail!("skin layout sidebar_width must be between 160 and 320");
    }
    if let Some(font) = layout.font_family.as_deref() {
        if font.chars().count() > 256 {
            bail!("skin layout font_family exceeds 256 characters");
        }
        if font
            .chars()
            .any(|ch| matches!(ch, '\n' | '\r' | ';' | '{' | '}' | '<' | '>'))
        {
            bail!("skin layout font_family contains unsupported characters");
        }
    }
    Ok(())
}

fn validate_custom_css(custom_css: Option<&str>) -> Result<()> {
    let Some(css) = custom_css else {
        return Ok(());
    };
    if css.len() > MAX_CUSTOM_CSS_BYTES {
        bail!("skin custom_css exceeds {MAX_CUSTOM_CSS_BYTES} bytes");
    }
    if css.to_ascii_lowercase().contains("</style") {
        bail!("skin custom_css must not contain a closing style tag");
    }
    Ok(())
}

pub fn validate_skin_package(skin: &SkinPackage) -> Result<()> {
    if skin.schema_version != SKIN_SCHEMA_VERSION {
        bail!(
            "unsupported skin schema version {}, expected {SKIN_SCHEMA_VERSION}",
            skin.schema_version
        );
    }
    validate_skin_id(&skin.id)?;
    if skin.name.trim().is_empty() {
        bail!("skin name must not be empty");
    }
    if skin.name.chars().count() > 64 {
        bail!("skin name exceeds 64 characters");
    }
    validate_optional_text("description", skin.description.as_deref(), 256)?;
    validate_optional_text("author", skin.author.as_deref(), 64)?;
    validate_optional_text("version", skin.version.as_deref(), 32)?;
    validate_palette("light", &skin.light)?;
    validate_palette("dark", &skin.dark)?;
    validate_layout(&skin.layout)?;
    validate_custom_css(skin.custom_css.as_deref())?;
    Ok(())
}

fn create_temporary_file(path: &Path) -> Result<(PathBuf, File)> {
    loop {
        let temporary = path.with_extension(format!("tmp-{}-{}", std::process::id(), nanoid::nanoid!()));
        match OpenOptions::new().write(true).create_new(true).open(&temporary) {
            Ok(file) => return Ok((temporary, file)),
            Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => {}
            Err(error) => {
                return Err(error)
                    .with_context(|| format!("failed to create temporary skin file {}", temporary.display()));
            }
        }
    }
}

fn write_atomic(path: &Path, contents: &[u8], allow_overwrite: bool) -> Result<()> {
    if let Some(parent) = path.parent().filter(|parent| !parent.as_os_str().is_empty()) {
        fs::create_dir_all(parent).with_context(|| format!("failed to create directory {}", parent.display()))?;
    }
    let (temporary, mut file) = create_temporary_file(path)?;
    let write_result = file.write_all(contents).and_then(|()| file.sync_all());
    drop(file);
    if let Err(error) = write_result {
        let _ = fs::remove_file(&temporary);
        return Err(error).with_context(|| format!("failed to write temporary skin file {}", temporary.display()));
    }
    if allow_overwrite {
        if let Err(error) = fs::rename(&temporary, path) {
            let _ = fs::remove_file(&temporary);
            return Err(error).with_context(|| format!("failed to replace skin file {}", path.display()));
        }
        return Ok(());
    }
    match fs::hard_link(&temporary, path) {
        Ok(()) => {
            let _ = fs::remove_file(&temporary);
            Ok(())
        }
        Err(error) => {
            let _ = fs::remove_file(&temporary);
            if error.kind() == std::io::ErrorKind::AlreadyExists {
                Err(error.into())
            } else {
                Err(error).with_context(|| format!("failed to create skin file {}", path.display()))
            }
        }
    }
}

#[cfg(unix)]
fn open_skin_file(path: &Path) -> Result<File> {
    use std::os::unix::fs::OpenOptionsExt as _;
    OpenOptions::new()
        .read(true)
        .custom_flags(libc::O_NOFOLLOW | libc::O_NONBLOCK)
        .open(path)
        .with_context(|| format!("failed to open skin file {}", path.display()))
}

#[cfg(not(unix))]
fn open_skin_file(path: &Path) -> Result<File> {
    let link_metadata =
        fs::symlink_metadata(path).with_context(|| format!("failed to inspect skin file {}", path.display()))?;
    if link_metadata.file_type().is_symlink() {
        bail!("skin file '{}' must not be a symbolic link", path.display());
    }
    if !link_metadata.file_type().is_file() {
        bail!("skin file '{}' is not a regular file", path.display());
    }
    File::open(path).with_context(|| format!("failed to open skin file {}", path.display()))
}

fn read_skin_file(path: &Path) -> Result<SkinPackage> {
    let file = open_skin_file(path)?;
    let metadata = file
        .metadata()
        .with_context(|| format!("failed to read skin file metadata {}", path.display()))?;
    if !metadata.is_file() {
        bail!("skin file '{}' is not a regular file", path.display());
    }
    if metadata.len() > MAX_SKIN_FILE_BYTES {
        bail!(
            "skin file '{}' exceeds the {MAX_SKIN_FILE_BYTES} byte limit",
            path.display()
        );
    }
    let mut bytes = Vec::new();
    file.take(MAX_SKIN_FILE_BYTES + 1)
        .read_to_end(&mut bytes)
        .with_context(|| format!("failed to read skin file {}", path.display()))?;
    if bytes.len() as u64 > MAX_SKIN_FILE_BYTES {
        bail!(
            "skin file '{}' exceeds the {MAX_SKIN_FILE_BYTES} byte limit",
            path.display()
        );
    }
    let content =
        String::from_utf8(bytes).with_context(|| format!("skin file '{}' is not valid UTF-8", path.display()))?;
    serde_json::from_str(&content).with_context(|| format!("failed to parse skin file {}", path.display()))
}

fn load_custom_skin_file(path: &Path) -> Result<SkinPackage> {
    let mut skin = read_skin_file(path)?;
    normalize_skin_package(&mut skin);
    validate_skin_package(&skin)?;
    let stem = path.file_stem().and_then(|stem| stem.to_str()).unwrap_or_default();
    if stem != skin.id {
        bail!("skin file name '{stem}' does not match skin id '{}'", skin.id);
    }
    if is_builtin_skin_id(&skin.id) {
        bail!("skin id '{}' conflicts with a built-in skin", skin.id);
    }
    skin.builtin = false;
    Ok(skin)
}

fn find_skin_in(skins_dir: &Path, id: &str) -> Result<Option<SkinPackage>> {
    validate_skin_id(id)?;
    if let Some(skin) = builtin_skins().into_iter().find(|skin| skin.id == id) {
        return Ok(Some(skin));
    }
    let path = skins_dir.join(format!("{id}.json"));
    if fs::symlink_metadata(&path).is_err() {
        return Ok(None);
    }
    Ok(Some(load_custom_skin_file(&path)?))
}

pub fn list_skins_in(skins_dir: &Path) -> Result<Vec<SkinPackage>> {
    let mut skins = builtin_skins();
    let entries = match fs::read_dir(skins_dir) {
        Ok(entries) => entries,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(skins),
        Err(error) => {
            return Err(error).with_context(|| format!("failed to read skins directory {}", skins_dir.display()));
        }
    };
    let mut custom = Vec::new();
    for entry in entries {
        let entry = match entry {
            Ok(entry) => entry,
            Err(error) => {
                logging!(warn, Type::Config, "failed to read skin directory entry: {error}");
                continue;
            }
        };
        let path = entry.path();
        if path.extension().and_then(|ext| ext.to_str()) != Some("json") {
            continue;
        }
        let file_type = match entry.file_type() {
            Ok(file_type) => file_type,
            Err(error) => {
                logging!(
                    warn,
                    Type::Config,
                    "failed to inspect skin directory entry {}: {error}",
                    path.display()
                );
                continue;
            }
        };
        if file_type.is_symlink() {
            logging!(
                warn,
                Type::Config,
                "skipping symbolic link skin file {}",
                path.display()
            );
            continue;
        }
        if !file_type.is_file() {
            logging!(warn, Type::Config, "skipping non-regular skin entry {}", path.display());
            continue;
        }
        match load_custom_skin_file(&path) {
            Ok(skin) => custom.push(skin),
            Err(error) => {
                logging!(
                    warn,
                    Type::Config,
                    "skipping invalid skin file {}: {error:#}",
                    path.display()
                );
            }
        }
    }
    custom.sort_by(|left, right| left.id.cmp(&right.id));
    skins.extend(custom);
    Ok(skins)
}

pub fn save_custom_skin_in(skins_dir: &Path, mut skin: SkinPackage, allow_overwrite: bool) -> Result<SkinPackage> {
    normalize_skin_package(&mut skin);
    validate_skin_package(&skin)?;
    if is_builtin_skin_id(&skin.id) {
        bail!("cannot overwrite built-in skin '{}'", skin.id);
    }
    let path = skins_dir.join(format!("{}.json", skin.id));
    match fs::symlink_metadata(&path) {
        Ok(_) if !allow_overwrite => bail!("skin already exists: {}", skin.id),
        Ok(_) => {}
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
        Err(error) => {
            return Err(error).with_context(|| format!("failed to inspect skin file {}", path.display()));
        }
    }
    skin.builtin = false;
    write_atomic(&path, &serde_json::to_vec_pretty(&skin)?, allow_overwrite)?;
    Ok(skin)
}

fn stage_custom_skin_deletion_in(skins_dir: &Path, id: &str) -> Result<(PathBuf, PathBuf)> {
    validate_skin_id(id)?;
    if is_builtin_skin_id(id) {
        bail!("cannot delete built-in skin '{id}'");
    }
    let source = skins_dir.join(format!("{id}.json"));
    let metadata = match fs::symlink_metadata(&source) {
        Ok(metadata) => metadata,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => bail!("skin '{id}' does not exist"),
        Err(error) => {
            return Err(error).with_context(|| format!("failed to inspect skin file {}", source.display()));
        }
    };
    if !metadata.file_type().is_file() {
        bail!("skin file '{}' is not a regular file", source.display());
    }
    let staged = skins_dir.join(format!(
        "{id}.json.deleting.{}.{}",
        std::process::id(),
        nanoid::nanoid!()
    ));
    fs::rename(&source, &staged).with_context(|| format!("failed to stage skin deletion for '{id}'"))?;
    Ok((source, staged))
}

async fn run_blocking<T: Send + 'static>(work: impl FnOnce() -> Result<T> + Send + 'static) -> Result<T> {
    tokio::task::spawn_blocking(work)
        .await
        .map_err(|error| anyhow!("skin task failed: {error}"))?
}

async fn delete_custom_skin_with<ReadActive, ReadFut, Persist, PersistFut>(
    skins_dir: &Path,
    id: &str,
    read_active_skin: ReadActive,
    persist_active_skin: Persist,
) -> Result<()>
where
    ReadActive: FnOnce() -> ReadFut,
    ReadFut: Future<Output = Option<String>>,
    Persist: FnOnce() -> PersistFut,
    PersistFut: Future<Output = Result<()>>,
{
    let dir = skins_dir.to_path_buf();
    let lookup_id = id.to_owned();
    let (target, staged) = run_blocking(move || stage_custom_skin_deletion_in(&dir, &lookup_id)).await?;
    let active_skin = read_active_skin().await;
    if active_skin.as_deref() == Some(id)
        && let Err(error) = persist_active_skin().await
    {
        let restore_staged = staged.clone();
        let restore_target = target.clone();
        let restore = run_blocking(move || {
            fs::rename(&restore_staged, &restore_target)
                .with_context(|| format!("failed to restore skin file {}", restore_target.display()))
        })
        .await;
        if let Err(restore_error) = restore {
            return Err(anyhow!(
                "failed to reset active skin ({error:#}) and failed to restore skin '{id}': {restore_error:#}"
            ));
        }
        return Err(error);
    }
    if let Err(error) = run_blocking(move || {
        fs::remove_file(&staged).with_context(|| format!("failed to remove staged skin file {}", staged.display()))
    })
    .await
    {
        logging!(
            warn,
            Type::Config,
            "failed to remove staged skin file after deleting skin '{id}': {error:#}"
        );
    }
    Ok(())
}

pub fn import_skin_file_in(skins_dir: &Path, path: &Path) -> Result<SkinPackage> {
    if !path.is_file() {
        bail!("skin file '{}' does not exist", path.display());
    }
    let mut skin = read_skin_file(path)?;
    normalize_skin_package(&mut skin);
    validate_skin_package(&skin)?;
    if is_builtin_skin_id(&skin.id) {
        bail!(
            "cannot import skin '{}' because it conflicts with a built-in skin",
            skin.id
        );
    }
    let target = skins_dir.join(format!("{}.json", skin.id));
    match fs::symlink_metadata(&target) {
        Ok(_) => bail!("skin already exists: {}", skin.id),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
        Err(error) => {
            return Err(error).with_context(|| format!("failed to inspect skin file {}", target.display()));
        }
    }
    skin.builtin = false;
    write_atomic(&target, &serde_json::to_vec_pretty(&skin)?, false)?;
    Ok(skin)
}

pub fn export_skin_file_in(skins_dir: &Path, id: &str, path: &Path) -> Result<()> {
    let mut skin = find_skin_in(skins_dir, id)?.ok_or_else(|| anyhow!("skin '{id}' does not exist"))?;
    skin.builtin = false;
    write_atomic(path, &serde_json::to_vec_pretty(&skin)?, true)
}

pub fn parse_hex_rgb(color: &str) -> Option<(u8, u8, u8)> {
    let hex = color.strip_prefix('#')?;
    if hex.len() != 6 || !hex.bytes().all(|byte| byte.is_ascii_hexdigit()) {
        return None;
    }
    let red = u8::from_str_radix(&hex[0..2], 16).ok()?;
    let green = u8::from_str_radix(&hex[2..4], 16).ok()?;
    let blue = u8::from_str_radix(&hex[4..6], 16).ok()?;
    Some((red, green, blue))
}

fn find_skin_for_resolve(skins_dir: &Path, id: &str) -> Option<SkinPackage> {
    if let Some(skin) = builtin_skins().into_iter().find(|skin| skin.id == id) {
        return Some(skin);
    }
    find_skin_in(skins_dir, id).ok().flatten()
}

fn default_backgrounds() -> (String, String) {
    (LIGHT_BACKGROUND_FALLBACK.into(), DARK_BACKGROUND_FALLBACK.into())
}

fn skin_backgrounds(skin: &SkinPackage) -> (String, String) {
    let light = if parse_hex_rgb(&skin.light.background_color).is_some() {
        skin.light.background_color.clone()
    } else {
        LIGHT_BACKGROUND_FALLBACK.into()
    };
    let dark = if parse_hex_rgb(&skin.dark.background_color).is_some() {
        skin.dark.background_color.clone()
    } else {
        DARK_BACKGROUND_FALLBACK.into()
    };
    (light, dark)
}

pub fn resolve_skin_backgrounds_in(skins_dir: &Path, active_skin_id: Option<&str>) -> (String, String) {
    let Some(skin) = active_skin_id.and_then(|id| find_skin_for_resolve(skins_dir, id)) else {
        return default_backgrounds();
    };
    skin_backgrounds(&skin)
}

pub fn resolve_skin_backgrounds(active_skin_id: Option<&str>) -> (String, String) {
    match dirs::app_skins_dir() {
        Ok(skins_dir) => resolve_skin_backgrounds_in(&skins_dir, active_skin_id),
        Err(_) => {
            let skin = active_skin_id.and_then(|id| builtin_skins().into_iter().find(|skin| skin.id == id));
            skin.map_or_else(default_backgrounds, |skin| skin_backgrounds(&skin))
        }
    }
}

pub async fn list_skins() -> Result<Vec<SkinPackage>> {
    let skins_dir = dirs::app_skins_dir()?;
    run_blocking(move || list_skins_in(&skins_dir)).await
}

pub async fn save_custom_skin(skin: SkinPackage, allow_overwrite: bool) -> Result<SkinPackage> {
    let _guard = SKIN_MUTATION_LOCK.lock().await;
    let skins_dir = dirs::app_skins_dir()?;
    run_blocking(move || save_custom_skin_in(&skins_dir, skin, allow_overwrite)).await
}

pub async fn import_skin_file(path: &Path) -> Result<SkinPackage> {
    let _guard = SKIN_MUTATION_LOCK.lock().await;
    let skins_dir = dirs::app_skins_dir()?;
    let source = path.to_path_buf();
    run_blocking(move || import_skin_file_in(&skins_dir, &source)).await
}

pub async fn export_skin_file(id: &str, path: &Path) -> Result<()> {
    let skins_dir = dirs::app_skins_dir()?;
    let id = id.to_owned();
    let target = path.to_path_buf();
    run_blocking(move || export_skin_file_in(&skins_dir, &id, &target)).await
}

pub async fn apply_skin(id: &str) -> Result<SkinPackage> {
    let _guard = SKIN_MUTATION_LOCK.lock().await;
    let skins_dir = dirs::app_skins_dir()?;
    let lookup_id = id.to_owned();
    let skin = {
        let dir = skins_dir.clone();
        let lookup_id = lookup_id.clone();
        run_blocking(move || {
            let missing_id = lookup_id.clone();
            find_skin_in(&dir, &lookup_id)?.ok_or_else(|| anyhow!("skin '{missing_id}' does not exist"))
        })
        .await?
    };
    let patch = IVerge {
        active_skin: Some(id.into()),
        ..Default::default()
    };
    feat::patch_verge(&patch, false).await?;
    Ok(skin)
}

pub async fn delete_custom_skin(id: &str) -> Result<()> {
    let _guard = SKIN_MUTATION_LOCK.lock().await;
    let skins_dir = dirs::app_skins_dir()?;
    delete_custom_skin_with(
        &skins_dir,
        id,
        || async {
            Config::verge()
                .await
                .data_arc()
                .active_skin
                .as_deref()
                .map(str::to_owned)
        },
        || async {
            let patch = IVerge {
                active_skin: Some(DEFAULT_SKIN_ID.into()),
                ..Default::default()
            };
            feat::patch_verge(&patch, false).await
        },
    )
    .await
}

#[cfg(test)]
mod tests {
    use super::*;

    struct TempDir {
        path: PathBuf,
    }

    impl TempDir {
        fn new() -> Result<Self> {
            let path = std::env::temp_dir().join(format!(
                "clash-verge-skin-test-{}-{}",
                std::process::id(),
                nanoid::nanoid!()
            ));
            fs::create_dir_all(&path)?;
            Ok(Self { path })
        }
    }

    impl Drop for TempDir {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.path);
        }
    }

    fn custom_skin(id: &str) -> SkinPackage {
        let mut skin = builtin_skins().remove(0);
        skin.id = id.into();
        skin.name = format!("Custom {id}");
        skin.builtin = false;
        skin
    }

    fn staged_skin_entries(skins_dir: &Path) -> Vec<String> {
        let Ok(entries) = fs::read_dir(skins_dir) else {
            return Vec::new();
        };
        entries
            .filter_map(|entry| entry.ok())
            .filter_map(|entry| entry.file_name().into_string().ok())
            .filter(|name| name.contains(".deleting."))
            .collect()
    }

    #[test]
    fn builtin_skins_are_ordered_and_valid() -> Result<()> {
        let temp = TempDir::new()?;
        let skins = list_skins_in(&temp.path)?;
        let ids: Vec<&str> = skins.iter().map(|skin| skin.id.as_str()).collect();
        assert_eq!(ids, ["classic", "warm-paper", "cool-slate"]);
        assert!(skins.iter().all(|skin| skin.builtin));
        for skin in &skins {
            validate_skin_package(skin)?;
        }
        assert_eq!(skins[0].light.background_color, "#F5F5F5");
        assert_eq!(skins[1].light.selection_color, "#FFFFFF");
        assert_eq!(skins[1].dark.selection_color, "#FFFFFF");
        assert_eq!(skins[2].light.selection_color, "#FFFFFF");
        assert_eq!(skins[2].dark.selection_color, "#FFFFFF");
        Ok(())
    }

    #[test]
    fn legacy_schema_v1_json_without_preset_loads() -> Result<()> {
        let temp = TempDir::new()?;
        let skin = custom_skin("legacy-v1");
        let mut raw = serde_json::to_value(&skin)?;
        raw["layout"]
            .as_object_mut()
            .context("layout must be an object")?
            .remove("preset");
        fs::write(temp.path.join("legacy-v1.json"), serde_json::to_vec_pretty(&raw)?)?;

        let listed = list_skins_in(&temp.path)?;
        let loaded = listed
            .into_iter()
            .find(|entry| entry.id == "legacy-v1")
            .context("legacy skin should be listed")?;
        assert_eq!(loaded.layout.preset, None);
        assert_eq!(read_skin_file(&temp.path.join("legacy-v1.json"))?.layout.preset, None);
        Ok(())
    }

    #[test]
    fn builtin_skins_declare_ui_presets() {
        let skins = builtin_skins();
        let presets: Vec<Option<SkinUiPreset>> = skins.iter().map(|skin| skin.layout.preset).collect();
        assert_eq!(
            presets,
            [
                Some(SkinUiPreset::Classic),
                Some(SkinUiPreset::WarmPaper),
                Some(SkinUiPreset::CoolSlate),
            ]
        );
        assert_eq!(skins[1].layout.card_radius, 16);
        assert_eq!(skins[1].layout.sidebar_width, Some(208));
        assert_eq!(skins[1].custom_css, None);
        assert_eq!(skins[2].layout.card_radius, 10);
        assert_eq!(skins[2].layout.sidebar_width, Some(228));
        assert_eq!(skins[2].custom_css, None);
    }

    #[test]
    fn custom_skin_preset_round_trips() -> Result<()> {
        let temp = TempDir::new()?;
        let mut skin = custom_skin("preset-copy");
        skin.layout.preset = Some(SkinUiPreset::WarmPaper);

        let saved = save_custom_skin_in(&temp.path, skin, false)?;
        assert_eq!(saved.layout.preset, Some(SkinUiPreset::WarmPaper));

        let loaded = list_skins_in(&temp.path)?;
        let reloaded = loaded.iter().find(|entry| entry.id == "preset-copy");
        assert_eq!(
            reloaded.and_then(|entry| entry.layout.preset),
            Some(SkinUiPreset::WarmPaper)
        );
        Ok(())
    }

    #[test]
    fn validation_accepts_valid_colors_and_rejects_unsafe_ids_and_tokens() {
        assert!(validate_skin_id("warm-paper_2").is_ok());
        for id in [
            "",
            "Upper",
            "-leading",
            "_leading",
            "a..b",
            "a/b",
            "a\\b",
            "a b",
            "a\nb",
            &"a".repeat(65),
        ] {
            assert!(validate_skin_id(id).is_err(), "id should be rejected: {id:?}");
        }

        for color in [
            "#fff",
            "#ffff",
            "#007AFF",
            "#007AFF80",
            "rgb(255, 0, 0)",
            "rgba(0, 0, 0, 0.5)",
            "hsl(210, 100%, 50%)",
            "hsla(210, 100%, 50%, 0.5)",
        ] {
            let mut skin = custom_skin("valid-skin");
            skin.light.primary_color = color.into();
            assert!(
                validate_skin_package(&skin).is_ok(),
                "color should be accepted: {color:?}"
            );
        }

        for color in [
            "",
            "not-a-color",
            "#GGGGGG",
            "#12345",
            "#1234567",
            "rgb(999, 0, 0)",
            "rgb(50%, 50%, 50%)",
            "rgb(10 20 30)",
            "rgb(0, 0)",
            "hsl(210deg, 50%, 40%)",
            "rgba(0, 0, 0, 1.5)",
            "hsla(210, 100%, 50%, 2)",
            "hsl(361, 100%, 50%)",
            "hsl(210, 101%, 50%)",
            "rgb(0, 0, 0);}",
            "rgba(0,0,0,0.5)\n",
            "<script>",
            "\"red\"",
        ] {
            let mut skin = custom_skin("valid-skin");
            skin.light.primary_color = color.into();
            assert!(
                validate_skin_package(&skin).is_err(),
                "color should be rejected: {color:?}"
            );
        }

        let mut skin = custom_skin("valid-skin");
        skin.schema_version = SKIN_SCHEMA_VERSION + 1;
        assert!(validate_skin_package(&skin).is_err());

        let mut skin = custom_skin("valid-skin");
        skin.name = "  ".into();
        assert!(validate_skin_package(&skin).is_err());

        let mut skin = custom_skin("valid-skin");
        skin.layout.card_radius = 33;
        assert!(validate_skin_package(&skin).is_err());

        for width in [159, 321] {
            let mut skin = custom_skin("valid-skin");
            skin.layout.sidebar_width = Some(width);
            assert!(validate_skin_package(&skin).is_err());
        }

        let mut skin = custom_skin("valid-skin");
        skin.layout.font_family = Some("Inter; }".into());
        assert!(validate_skin_package(&skin).is_err());

        let mut skin = custom_skin("valid-skin");
        skin.custom_css = Some("body {}</STYLE><script>".into());
        assert!(validate_skin_package(&skin).is_err());

        let mut skin = custom_skin("valid-skin");
        skin.custom_css = Some("a".repeat(MAX_CUSTOM_CSS_BYTES + 1));
        assert!(validate_skin_package(&skin).is_err());
    }

    #[test]
    fn normalization_trims_colors_and_lowercases_function_names() -> Result<()> {
        let temp = TempDir::new()?;
        let mut skin = custom_skin("normalized");
        skin.light.primary_color = "  RGB(10, 20, 30)  ".into();
        skin.light.secondary_color = "  #007AFF  ".into();
        skin.dark.primary_color = "HSLA(210, 50%, 40%, 0.5)".into();

        normalize_skin_package(&mut skin);
        assert_eq!(skin.light.primary_color, "rgb(10, 20, 30)");
        assert_eq!(skin.light.secondary_color, "#007AFF");
        assert_eq!(skin.dark.primary_color, "hsla(210, 50%, 40%, 0.5)");
        validate_skin_package(&skin)?;

        let saved = save_custom_skin_in(&temp.path, skin.clone(), false)?;
        assert_eq!(saved.light.primary_color, "rgb(10, 20, 30)");

        let mut raw = custom_skin("raw-colors");
        raw.light.primary_color = "  RGB(10, 20, 30)  ".into();
        fs::write(temp.path.join("raw-colors.json"), serde_json::to_vec_pretty(&raw)?)?;
        let loaded = list_skins_in(&temp.path)?;
        let raw_loaded = loaded.iter().find(|entry| entry.id == "raw-colors");
        assert_eq!(
            raw_loaded.map(|entry| entry.light.primary_color.as_str()),
            Some("rgb(10, 20, 30)")
        );
        Ok(())
    }

    #[tokio::test]
    async fn custom_skins_save_overwrite_list_and_delete() -> Result<()> {
        let temp = TempDir::new()?;
        let saved = save_custom_skin_in(&temp.path, custom_skin("zeta"), false)?;
        assert!(!saved.builtin);
        save_custom_skin_in(&temp.path, custom_skin("alpha"), false)?;

        let duplicate = save_custom_skin_in(&temp.path, custom_skin("zeta"), false)
            .err()
            .map_or_else(String::new, |error| error.to_string());
        assert!(duplicate.contains("already exists"));

        let mut overwritten = custom_skin("zeta");
        overwritten.name = "Renamed".into();
        overwritten.builtin = true;
        let saved = save_custom_skin_in(&temp.path, overwritten, true)?;
        assert!(!saved.builtin);

        let skins = list_skins_in(&temp.path)?;
        let ids: Vec<&str> = skins.iter().map(|skin| skin.id.as_str()).collect();
        assert_eq!(ids, ["classic", "warm-paper", "cool-slate", "alpha", "zeta"]);
        let zeta = skins.iter().find(|skin| skin.id == "zeta");
        assert_eq!(zeta.map(|skin| skin.name.as_str()), Some("Renamed"));

        assert!(save_custom_skin_in(&temp.path, custom_skin(DEFAULT_SKIN_ID), false).is_err());
        assert!(
            delete_custom_skin_with(
                &temp.path,
                DEFAULT_SKIN_ID,
                || async { Some(DEFAULT_SKIN_ID.to_owned()) },
                || async { Ok::<(), anyhow::Error>(()) },
            )
            .await
            .is_err()
        );
        assert!(
            delete_custom_skin_with(
                &temp.path,
                "missing",
                || async { None },
                || async { Ok::<(), anyhow::Error>(()) },
            )
            .await
            .is_err()
        );

        delete_custom_skin_with(
            &temp.path,
            "zeta",
            || async { Some("alpha".to_owned()) },
            || async { Ok::<(), anyhow::Error>(()) },
        )
        .await?;
        let skins = list_skins_in(&temp.path)?;
        let ids: Vec<&str> = skins.iter().map(|skin| skin.id.as_str()).collect();
        assert_eq!(ids, ["classic", "warm-paper", "cool-slate", "alpha"]);
        Ok(())
    }

    #[tokio::test]
    async fn delete_restores_skin_when_config_persist_fails() -> Result<()> {
        let temp = TempDir::new()?;
        save_custom_skin_in(&temp.path, custom_skin("temp"), false)?;
        let original = fs::read(temp.path.join("temp.json"))?;

        let result = delete_custom_skin_with(
            &temp.path,
            "temp",
            || async { Some("temp".to_owned()) },
            || async { Err::<(), anyhow::Error>(anyhow!("persist failed")) },
        )
        .await;

        assert!(result.is_err());
        assert_eq!(fs::read(temp.path.join("temp.json"))?, original);
        assert!(staged_skin_entries(&temp.path).is_empty());
        Ok(())
    }

    #[tokio::test]
    async fn delete_removes_staged_file_after_reset_succeeds() -> Result<()> {
        let temp = TempDir::new()?;
        save_custom_skin_in(&temp.path, custom_skin("temp"), false)?;
        let called = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
        let flag = std::sync::Arc::clone(&called);

        delete_custom_skin_with(
            &temp.path,
            "temp",
            || async { Some("temp".to_owned()) },
            move || async move {
                flag.store(true, std::sync::atomic::Ordering::SeqCst);
                Ok::<(), anyhow::Error>(())
            },
        )
        .await?;

        assert!(called.load(std::sync::atomic::Ordering::SeqCst));
        assert!(!temp.path.join("temp.json").exists());
        assert!(staged_skin_entries(&temp.path).is_empty());
        Ok(())
    }

    #[tokio::test]
    async fn delete_succeeds_when_staged_cleanup_fails() -> Result<()> {
        let temp = TempDir::new()?;
        let skins_dir = temp.path.join("skins");
        save_custom_skin_in(&skins_dir, custom_skin("temp"), false)?;
        let persisted = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
        let flag = std::sync::Arc::clone(&persisted);
        let cleanup_dir = skins_dir.clone();

        delete_custom_skin_with(
            &skins_dir,
            "temp",
            || async { Some("temp".to_owned()) },
            move || async move {
                flag.store(true, std::sync::atomic::Ordering::SeqCst);
                if let Ok(entries) = fs::read_dir(&cleanup_dir) {
                    let staged = entries
                        .filter_map(|entry| entry.ok())
                        .map(|entry| entry.path())
                        .find(|path| path.to_string_lossy().contains(".deleting."));
                    if let Some(staged) = staged {
                        fs::remove_file(&staged)?;
                        fs::create_dir(&staged)?;
                    }
                }
                Ok::<(), anyhow::Error>(())
            },
        )
        .await?;

        assert!(persisted.load(std::sync::atomic::Ordering::SeqCst));
        assert!(!skins_dir.join("temp.json").exists());
        let skins = list_skins_in(&skins_dir)?;
        assert!(skins.iter().all(|skin| skin.id != "temp"));
        Ok(())
    }

    #[test]
    fn list_skips_corrupt_mismatched_and_oversized_files() -> Result<()> {
        let temp = TempDir::new()?;
        save_custom_skin_in(&temp.path, custom_skin("good"), false)?;
        fs::write(temp.path.join("broken.json"), "{")?;
        let mut mismatched = custom_skin("other");
        mismatched.id = "other".into();
        fs::write(temp.path.join("mismatch.json"), serde_json::to_vec(&mismatched)?)?;
        let mut builtin_conflict = custom_skin("classic");
        builtin_conflict.id = "classic".into();
        fs::write(temp.path.join("classic.json"), serde_json::to_vec(&builtin_conflict)?)?;

        let mut huge = custom_skin("huge");
        huge.name = "Huge".into();
        let mut huge_json = serde_json::to_vec(&huge)?;
        huge_json.resize(usize::try_from(MAX_SKIN_FILE_BYTES)? + 1, b' ');
        fs::write(temp.path.join("huge.json"), &huge_json)?;

        let skins = list_skins_in(&temp.path)?;
        let ids: Vec<&str> = skins.iter().map(|skin| skin.id.as_str()).collect();
        assert_eq!(ids, ["classic", "warm-paper", "cool-slate", "good"]);
        assert!(skins.iter().take(3).all(|skin| skin.builtin));
        assert!(skins.iter().skip(3).all(|skin| !skin.builtin));

        let oversized_error = read_skin_file(&temp.path.join("huge.json"))
            .err()
            .map_or_else(String::new, |error| error.to_string());
        assert!(oversized_error.contains("exceeds the"));
        Ok(())
    }

    #[test]
    fn read_skin_file_enforces_size_boundary_with_valid_json() -> Result<()> {
        let temp = TempDir::new()?;
        let source = serde_json::to_vec(&custom_skin("boundary"))?;
        let limit = usize::try_from(MAX_SKIN_FILE_BYTES)?;
        assert!(source.len() < limit);

        let mut at_limit = source.clone();
        at_limit.resize(limit, b' ');
        let at_limit_path = temp.path.join("boundary.json");
        fs::write(&at_limit_path, &at_limit)?;
        assert_eq!(read_skin_file(&at_limit_path)?.id, "boundary");

        let mut over_limit = source;
        over_limit.resize(limit + 1, b' ');
        let over_limit_path = temp.path.join("over-limit.json");
        fs::write(&over_limit_path, &over_limit)?;
        let error = read_skin_file(&over_limit_path)
            .err()
            .map_or_else(String::new, |error| error.to_string());
        assert!(error.contains("exceeds the"));
        Ok(())
    }

    #[tokio::test]
    async fn import_export_round_trip_and_limits() -> Result<()> {
        let temp = TempDir::new()?;
        let skins_dir = temp.path.join("skins");
        let transfer = temp.path.join("transfer.json");

        save_custom_skin_in(&skins_dir, custom_skin("shared"), false)?;
        export_skin_file_in(&skins_dir, "shared", &transfer)?;
        let exported: SkinPackage = serde_json::from_str(&fs::read_to_string(&transfer)?)?;
        assert!(!exported.builtin);

        delete_custom_skin_with(
            &skins_dir,
            "shared",
            || async { None },
            || async { Ok::<(), anyhow::Error>(()) },
        )
        .await?;
        assert!(list_skins_in(&skins_dir)?.iter().all(|skin| skin.id != "shared"));

        let imported = import_skin_file_in(&skins_dir, &transfer)?;
        assert!(!imported.builtin);
        assert!(list_skins_in(&skins_dir)?.iter().any(|skin| skin.id == "shared"));

        let original_bytes = fs::read(skins_dir.join("shared.json"))?;
        let mut conflicting = custom_skin("shared");
        conflicting.name = "Replacement".into();
        let conflict_path = temp.path.join("conflict.json");
        fs::write(&conflict_path, serde_json::to_vec(&conflicting)?)?;
        let conflict_error = import_skin_file_in(&skins_dir, &conflict_path)
            .err()
            .map_or_else(String::new, |error| error.to_string());
        assert!(conflict_error.contains("already exists"));
        assert_eq!(fs::read(skins_dir.join("shared.json"))?, original_bytes);

        export_skin_file_in(&skins_dir, DEFAULT_SKIN_ID, &transfer)?;
        let exported_builtin: SkinPackage = serde_json::from_str(&fs::read_to_string(&transfer)?)?;
        assert!(!exported_builtin.builtin);
        assert_eq!(exported_builtin.id, DEFAULT_SKIN_ID);
        assert!(import_skin_file_in(&skins_dir, &transfer).is_err());
        assert!(export_skin_file_in(&skins_dir, "missing", &transfer).is_err());

        let missing = temp.path.join("missing.json");
        assert!(import_skin_file_in(&skins_dir, &missing).is_err());

        let oversized = temp.path.join("oversized.json");
        let mut oversized_json = serde_json::to_vec(&custom_skin("oversized"))?;
        oversized_json.resize(usize::try_from(MAX_SKIN_FILE_BYTES)? + 1, b' ');
        fs::write(&oversized, &oversized_json)?;
        let oversized_error = import_skin_file_in(&skins_dir, &oversized)
            .err()
            .map_or_else(String::new, |error| error.to_string());
        assert!(oversized_error.contains("exceeds the"));
        Ok(())
    }

    #[cfg(unix)]
    #[test]
    fn symlinks_are_rejected_and_skipped() -> Result<()> {
        use std::os::unix::fs::symlink;

        let temp = TempDir::new()?;
        let target = temp.path.join("target.json");
        let skin = custom_skin("linked");
        fs::write(&target, serde_json::to_vec_pretty(&skin)?)?;
        let link = temp.path.join("linked.json");
        symlink(&target, &link)?;

        assert!(read_skin_file(&link).is_err());
        let skins = list_skins_in(&temp.path)?;
        assert!(skins.iter().all(|skin| skin.id != "linked"));
        Ok(())
    }

    #[test]
    fn hex_backgrounds_parse_and_fall_back_safely() -> Result<()> {
        assert_eq!(parse_hex_rgb("#007AFF"), Some((0, 0x7A, 0xFF)));
        assert_eq!(parse_hex_rgb("#000000"), Some((0, 0, 0)));
        for invalid in ["", "#FFF", "007AFF", "#GGGGGG", "#007AFF00", " #007AFF"] {
            assert_eq!(parse_hex_rgb(invalid), None, "color should be rejected: {invalid:?}");
        }

        let temp = TempDir::new()?;
        assert_eq!(
            resolve_skin_backgrounds_in(&temp.path, None),
            ("#F5F5F5".to_owned(), "#2E303D".to_owned())
        );
        assert_eq!(
            resolve_skin_backgrounds_in(&temp.path, Some("missing-skin")),
            ("#F5F5F5".to_owned(), "#2E303D".to_owned())
        );
        assert_eq!(
            resolve_skin_backgrounds_in(&temp.path, Some("classic")),
            ("#F5F5F5".to_owned(), "#2E303D".to_owned())
        );
        assert_eq!(
            resolve_skin_backgrounds_in(&temp.path, Some("warm-paper")),
            ("#F6F4EF".to_owned(), "#1C1B19".to_owned())
        );
        assert_eq!(
            resolve_skin_backgrounds_in(&temp.path, Some("cool-slate")),
            ("#F6F7F9".to_owned(), "#13151A".to_owned())
        );

        let mut translucent = custom_skin("translucent");
        translucent.light.background_color = "rgba(0, 0, 0, 0.5)".into();
        translucent.dark.background_color = "rgba(255, 255, 255, 0.5)".into();
        save_custom_skin_in(&temp.path, translucent, false)?;
        assert_eq!(
            resolve_skin_backgrounds_in(&temp.path, Some("translucent")),
            ("#F5F5F5".to_owned(), "#2E303D".to_owned())
        );
        Ok(())
    }
}
