//! RunningHub user scripts.
//!
//! The modules in `inject/rh/` are built into the app. A file with the same
//! name in `<app data dir>/scripts/` replaces that module, and any other `.js`
//! file there is added, so scripts can be edited without rebuilding. Files are
//! joined in name order into one script, so they share one scope.
//!
//! They are read every time a window is built: new windows pick up edits, and
//! windows already open keep what they started with.

use std::{collections::BTreeMap, fs, path::Path};
use tauri::{AppHandle, Manager};

macro_rules! module {
    ($name:literal) => {
        ($name, include_str!(concat!("../inject/rh/", $name)))
    };
}

const BUNDLED: &[(&str, &str)] = &[
    module!("00-core.js"),
    module!("10-session.js"),
    module!("20-breakpoints.js"),
    module!("30-canvas.js"),
    module!("40-run.js"),
    module!("50-downloads.js"),
    module!("60-storage.js"),
    module!("70-navigation.js"),
    module!("80-menu.js"),
    module!("90-boot.js"),
];

/// A file of this name in the scripts folder turns external scripts off.
const SAFE_MODE_FILE: &str = "disabled";

/// The scripts to inject into a new window, in order.
///
/// With external files present the built-in copy follows them as a fallback: it
/// does nothing when the external one initialised, and takes over when that one
/// has a syntax error or fails while starting.
pub fn load(app: &AppHandle) -> Vec<String> {
    let bundled = join(BUNDLED.iter().map(|(_, source)| *source));

    let Ok(directory) = app.path().app_data_dir().map(|dir| dir.join("scripts")) else {
        return vec![bundled];
    };
    if let Err(error) = fs::create_dir_all(&directory) {
        eprintln!("[RH] Could not create the scripts folder: {error}");
    }

    let shown = serde_json::to_string(&directory.to_string_lossy()).unwrap_or_default();
    let mut scripts = vec![format!("window.__RH_SCRIPTS_DIR__ = {shown};")];

    let external = read_external(&directory);
    if !external.is_empty() {
        let mut modules: BTreeMap<String, String> = BUNDLED
            .iter()
            .map(|(name, source)| (name.to_string(), source.to_string()))
            .collect();
        modules.extend(external);
        scripts.push(join(modules.values().map(String::as_str)));
    }
    scripts.push(bundled);
    scripts
}

fn join<'a>(sources: impl Iterator<Item = &'a str>) -> String {
    sources.collect::<Vec<_>>().join("\n")
}

fn read_external(directory: &Path) -> BTreeMap<String, String> {
    if directory.join(SAFE_MODE_FILE).exists() {
        return BTreeMap::new();
    }
    let Ok(entries) = fs::read_dir(directory) else {
        return BTreeMap::new();
    };
    entries
        .filter_map(Result::ok)
        .filter_map(|entry| {
            let name = entry.file_name().into_string().ok()?;
            if !name.ends_with(".js") {
                return None;
            }
            match fs::read_to_string(entry.path()) {
                Ok(source) => Some((name, source)),
                Err(error) => {
                    eprintln!("[RH] Could not read {name}: {error}");
                    None
                }
            }
        })
        .collect()
}
