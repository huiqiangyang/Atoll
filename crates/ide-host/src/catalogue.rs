//! What every command declares: its trust class. `#[ide_command::command]` gives each
//! command a [`TrustClass`] that its domain registers with the JSON-RPC dispatcher.

/// Where a command may run, from the trust decision of the window's project.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum TrustClass {
    /// Everywhere, including Restricted Mode.
    Always,
    /// With no project open, or in a trusted project.
    OutsideRestricted,
    /// Only in a trusted project.
    Trusted,
}
