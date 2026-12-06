//! A local code-plugin host for `atoll-server --web`.
//!
//! Remote projects run the desktop's synced plugins today. A web server that
//! owns its own project is the project's machine too, so it can host plugins
//! directly: installed packages live under `<data>/plugins`, the same layout as
//! the desktop app. Loads happen off the request path; management commands wait
//! briefly for the first load.
use crate::Host;
use crate::ops::Emit;
use crate::plugins::{FileSecretStore, HostWorkspace, PluginEvent, PluginHost, OFFICIAL_MARKET_INDEX};
use ide_plugin::Limits;
use std::path::Path;
use std::sync::{Arc, LazyLock};
use std::time::Duration;

static EVENT_SUBSCRIBERS: LazyLock<parking_lot::Mutex<Vec<Emit<PluginEvent>>>> =
    LazyLock::new(Default::default);

fn publish_event(event: PluginEvent) {
    let subscribers = EVENT_SUBSCRIBERS.lock().clone();
    for send in subscribers {
        send(event.clone());
    }
}

/// A UI window's plugin event channel (kept for the server process lifetime).
pub fn subscribe(emit: Emit<PluginEvent>) {
    EVENT_SUBSCRIBERS.lock().push(emit);
}

const INITIAL_LOAD_WAIT: Duration = Duration::from_secs(5);
const EVENT_FLUSH: Duration = Duration::from_millis(250);
const TICKS_PER_SUPERVISION: u32 = 20;

pub fn start(data_dir: &Path, host: &Arc<Host>) -> ide_core::IdeResult<Arc<PluginHost>> {
    let plugins_dir = data_dir.join("plugins");
    std::fs::create_dir_all(&plugins_dir)
        .map_err(|e| ide_core::IdeError::internal(format!("cannot create {}: {e}", plugins_dir.display())))?;
    let sink = Arc::new(|_client: Option<&str>, event: PluginEvent| {
        publish_event(event);
    });
    let plugins = Arc::new(PluginHost::new(plugins_dir, sink, Limits::default())?);
    host.set_plugin_host(&plugins);
    host.languages.attach_plugins(plugins.language_store().clone());
    ide_language::set_external_syntax(Some(plugins.syntax_provider()));
    ide_run::set_external_detection(Some(plugins.run_detection()));
    plugins.set_workspace(Some(Arc::new(HostWorkspace(Arc::downgrade(host)))));
    plugins.set_default_market_url(Some(OFFICIAL_MARKET_INDEX.into()));
    plugins.set_secret_store(Arc::new(FileSecretStore { dir: data_dir.join("plugin-secrets") }));
    crate::plugins::set_editor_providers(Some(&plugins));
    let weak = Arc::downgrade(host);
    plugins.set_project_policy(Arc::new(move |root| {
        weak.upgrade().is_some_and(|host| host.trust.trusted(root).unwrap_or(false))
    }));

    let loader = Arc::downgrade(&plugins);
    std::thread::Builder::new().name("web-plugin-load".into()).spawn(move || {
        let Some(host) = loader.upgrade() else { return };
        host.load_all();
        host.startup_finished();
        host.warm_component_cache();
        drop(host);
        for n in 1u32.. {
            std::thread::sleep(EVENT_FLUSH);
            let Some(host) = loader.upgrade() else { return };
            host.flush_events();
            if n % TICKS_PER_SUPERVISION == 0 {
                host.tick();
            }
        }
    })?;
    Ok(plugins)
}

pub fn wait_loaded(plugins: &PluginHost) {
    plugins.wait_initial_load(INITIAL_LOAD_WAIT);
}
