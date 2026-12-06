//! Plugin management commands for the web shell. The local plugin host lives in
//! [`super::plugins`]; these are the same operations the desktop shell exposes,
//! scoped to the window's project and the host's data directory.
use crate::catalogue::TrustClass::Always;
use crate::ops::blocking;
use crate::plugins::{Consent, PluginHost};
use crate::rpc::Dispatcher;
use std::path::PathBuf;
use std::sync::Arc;

fn catalog_dirs() -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    if let Ok(cwd) = std::env::current_dir() {
        dirs.push(cwd.join("plugins/official"));
    }
    if let Ok(exe) = std::env::current_exe()
        && let Some(parent) = exe.parent()
    {
        dirs.push(parent.join("plugins"));
        dirs.push(parent.join("../Resources/plugins"));
    }
    dirs
}

pub fn register(dispatcher: &mut Dispatcher, plugins: Arc<PluginHost>) {
    dispatcher.add("plugin_subscribe", Always, |c| async move {
        let emit = c.channel::<crate::plugins::PluginEvent>("onEvent")?;
        super::plugins::subscribe(emit);
        Ok(serde_json::Value::Null)
    });
    let list = plugins.clone();
    dispatcher.add("plugin_list", Always, move |c| {
        let plugins = list.clone();
        let root = c.host.project(&c.window).ok().map(|p| p.root.clone());
        async move {
            blocking(move || {
                super::plugins::wait_loaded(&plugins);
                plugins.sync_links();
                if let Some(root) = &root {
                    plugins.sync_project(root);
                }
                Ok(plugins.list(root.as_deref()))
            })
            .await
        }
    });

    let set_enabled = plugins.clone();
    dispatcher.add("plugin_set_enabled", Always, move |c| {
        let plugins = set_enabled.clone();
        async move {
            let id: String = c.arg("id")?;
            let enabled: bool = c.arg("enabled")?;
            blocking(move || plugins.set_enabled(&id, enabled)).await?;
            Ok(serde_json::Value::Null)
        }
    });

    let catalog = plugins.clone();
    dispatcher.add("plugin_catalog", Always, move |_| {
        let plugins = catalog.clone();
        async move {
            let dirs = catalog_dirs();
            blocking(move || Ok(plugins.catalog(&dirs))).await
        }
    });

    let market = plugins.clone();
    dispatcher.add("plugin_market", Always, move |c| {
        let plugins = market.clone();
        async move {
            let refresh = c.arg("refresh").unwrap_or(false);
            blocking(move || plugins.market_listing(refresh)).await
        }
    });

    let market_url = plugins.clone();
    dispatcher.add("plugin_market_url", Always, move |_| {
        let plugins = market_url.clone();
        async move { Ok(plugins.market_url()) }
    });

    let set_market = plugins.clone();
    dispatcher.add("plugin_set_market_url", Always, move |c| {
        let plugins = set_market.clone();
        async move {
            let url: Option<String> = c.arg("url").unwrap_or(None);
            plugins.set_market_url(url);
            Ok(serde_json::Value::Null)
        }
    });

    let download = plugins.clone();
    dispatcher.add("plugin_market_download", Always, move |c| {
        let plugins = download.clone();
        async move {
            let id: String = c.arg("id")?;
            blocking(move || plugins.download_market_plugin(&id)).await
        }
    });

    let preview = plugins.clone();
    dispatcher.add("plugin_preview_install", Always, move |c| {
        let plugins = preview.clone();
        async move {
            let path: PathBuf = c.arg("path")?;
            blocking(move || plugins.preview_install(&path)).await
        }
    });

    let install = plugins.clone();
    dispatcher.add("plugin_install_dir", Always, move |c| {
        let plugins = install.clone();
        async move {
            let path: PathBuf = c.arg("path")?;
            let consent: Consent = c.arg("consent").unwrap_or_default();
            blocking(move || plugins.install_from_dir(&path, &consent)).await
        }
    });

    let grant = plugins.clone();
    dispatcher.add("plugin_grant", Always, move |c| {
        let plugins = grant.clone();
        async move {
            let id: String = c.arg("id")?;
            let consent: Consent = c.arg("consent").unwrap_or_default();
            blocking(move || plugins.grant(&id, &consent)).await
        }
    });

    let capability = plugins.clone();
    dispatcher.add("plugin_set_capability", Always, move |c| {
        let plugins = capability.clone();
        async move {
            let id: String = c.arg("id")?;
            let capability: String = c.arg("capability")?;
            let granted: bool = c.arg("granted")?;
            blocking(move || plugins.set_capability(&id, &capability, granted)).await
        }
    });

    let uninstall = plugins.clone();
    dispatcher.add("plugin_uninstall", Always, move |c| {
        let plugins = uninstall.clone();
        async move {
            let id: String = c.arg("id")?;
            blocking(move || plugins.uninstall(&id)).await?;
            Ok(serde_json::Value::Null)
        }
    });

    let reload = plugins.clone();
    dispatcher.add("plugin_reload", Always, move |c| {
        let plugins = reload.clone();
        async move {
            let id: String = c.arg("id")?;
            blocking(move || plugins.reload(&id)).await
        }
    });

    let web_page = plugins.clone();
    dispatcher.add("plugin_web_page", Always, move |c| {
        let plugins = web_page.clone();
        async move {
            let plugin_id: String = c.arg("pluginId")?;
            let view: String = c.arg("view")?;
            blocking(move || plugins.web_page(&plugin_id, &view)).await
        }
    });

    let assets = plugins.clone();
    dispatcher.add("plugin_assets", Always, move |c| {
        let plugins = assets.clone();
        async move {
            let id: String = c.arg("id")?;
            let prefix: String = c.arg("prefix")?;
            blocking(move || plugins.assets(&id, &prefix)).await
        }
    });

    let secrets = plugins.clone();
    dispatcher.add("plugin_secrets", Always, move |c| {
        let plugins = secrets.clone();
        async move {
            let id: String = c.arg("id")?;
            blocking(move || {
                Ok(plugins
                    .secrets(&id)?
                    .into_iter()
                    .map(|(name, set)| serde_json::json!({ "name": name, "set": set }))
                    .collect::<Vec<_>>())
            })
            .await
        }
    });

    let set_secret = plugins.clone();
    dispatcher.add("plugin_secret_set", Always, move |c| {
        let plugins = set_secret.clone();
        async move {
            let id: String = c.arg("id")?;
            let name: String = c.arg("name")?;
            let value: Option<String> = c.arg("value").unwrap_or(None);
            blocking(move || plugins.set_secret(&id, &name, value.as_deref())).await?;
            Ok(serde_json::Value::Null)
        }
    });

    let rollback = plugins.clone();
    dispatcher.add("plugin_roll_back", Always, move |c| {
        let plugins = rollback.clone();
        async move {
            let id: String = c.arg("id")?;
            blocking(move || plugins.roll_back_update(&id)).await
        }
    });

    let theme = plugins.clone();
    dispatcher.add("plugin_set_theme", Always, move |c| {
        let plugins = theme.clone();
        async move {
            let plugin: Option<String> = c.arg("pluginId").unwrap_or(None);
            let theme: Option<String> = c.arg("themeId").unwrap_or(None);
            let selection = match (plugin, theme) {
                (Some(plugin), Some(theme)) => Some((plugin, theme)),
                _ => None,
            };
            blocking(move || {
                let selected = selection.as_ref().map(|(plugin, theme)| (plugin.as_str(), theme.as_str()));
                plugins.set_theme(selected)
            })
            .await
        }
    });
}
