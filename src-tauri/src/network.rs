use crate::{
    config::Config,
    connection_target::Target,
    identity::{self, Action, Details, Identity},
};
use serde_json::{json, Value};
use std::{
    io,
    net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr},
};
use tauri::{Manager, WebviewWindow};
use tokio::net::TcpListener;

#[derive(Clone)]
pub struct Binding {
    pub addr: SocketAddr,
    pub certificate: Option<Details>,
    pub lan: bool,
    pub pin: Option<[u8; 32]>,
}
fn valid(ip: IpAddr) -> bool {
    !ip.is_multicast()
        && !matches!(ip,IpAddr::V6(v) if v.to_ipv4_mapped().is_some()||v.is_unicast_link_local())
        && ip != IpAddr::V4(Ipv4Addr::BROADCAST)
}
fn addresses() -> Vec<IpAddr> {
    let mut addresses = vec![
        IpAddr::V4(Ipv4Addr::LOCALHOST),
        IpAddr::V6(Ipv6Addr::LOCALHOST),
    ];
    if let Ok(interfaces) = if_addrs::get_if_addrs() {
        for nic in interfaces {
            let ip = nic.ip();
            if !ip.is_loopback() && valid(ip) && !ip.is_unspecified() && !addresses.contains(&ip) {
                addresses.push(ip);
            }
        }
    }
    addresses.push(IpAddr::V4(Ipv4Addr::UNSPECIFIED));
    addresses.push(IpAddr::V6(Ipv6Addr::UNSPECIFIED));
    addresses
}
impl Binding {
    pub fn summary(&self) -> Value {
        let ip = self.addr.ip();
        let candidates = if ip.is_unspecified() {
            let mut ips: Vec<_> = addresses()
                .into_iter()
                .filter(|p| p.is_ipv4() == ip.is_ipv4() && !p.is_unspecified())
                .collect();
            ips.sort_by_key(|i| i.is_loopback());
            ips
        } else {
            vec![ip]
        };
        let endpoints = candidates
            .into_iter()
            .map(|ip| {
                Target {
                    address: SocketAddr::new(ip, self.addr.port()),
                    pin: self.pin,
                }
                .to_string()
            })
            .collect::<Vec<_>>();
        json!({"address":ip.to_string(),"port":self.addr.port(),"endpoints":endpoints,"certificate":self.certificate,"lan":self.lan})
    }
}
pub fn address(raw: &str, port: u16) -> Result<SocketAddr, String> {
    let ip: IpAddr = raw.parse().map_err(|_| "Enter a numeric IP address")?;
    if !valid(ip) || port == 0 {
        return Err("Invalid listening address or port".into());
    }
    Ok(SocketAddr::new(ip, port))
}
pub async fn candidate(addr: SocketAddr) -> Option<u16> {
    for offset in 1..=32 {
        let Some(port) = addr.port().checked_add(offset) else {
            break;
        };
        if TcpListener::bind(SocketAddr::new(addr.ip(), port))
            .await
            .is_ok()
        {
            return Some(port);
        }
    }
    Some(
        TcpListener::bind(SocketAddr::new(addr.ip(), 0))
            .await
            .ok()?
            .local_addr()
            .ok()?
            .port(),
    )
}
pub async fn credentials(
    window: &WebviewWindow,
    action: Action,
) -> Result<Option<Identity>, String> {
    let root = window.state::<Config>().root.clone();
    tauri::async_runtime::spawn_blocking(move || identity::identity(&root, action))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())
}
#[tauri::command]
pub async fn agent_network(window: WebviewWindow) -> Result<Value, String> {
    if window.label() != "main" && !crate::shell::network_dialog(&window) {
        return Err("Unexpected window".into());
    }
    let mut result =
        json!({"active":crate::agents::active_listener(&window),"addresses":addresses()});
    if crate::shell::app_settings(&window) {
        match credentials(&window, Action::Inspect).await {
            Ok(Some(identity)) => result["certificate"] = json!(identity.details),
            Ok(None) => (),
            Err(error) => result["certificateError"] = json!(error),
        }
    }
    Ok(result)
}
#[tauri::command]
pub async fn agent_certificate(window: WebviewWindow, regenerate: bool) -> Result<Details, String> {
    if !crate::shell::app_settings(&window) {
        return Err("Use app settings to configure TLS".into());
    }
    let action = if regenerate {
        Action::Regenerate
    } else {
        Action::Enable
    };
    let identity = credentials(&window, action)
        .await?
        .ok_or_else(|| io::Error::other("Certificate missing").to_string())?;
    Ok(identity.details)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[tokio::test]
    async fn suggestion_is_not_reserved_and_does_not_displace_the_owner() {
        let owner = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = owner.local_addr().unwrap();
        let next = candidate(addr).await.unwrap();
        assert_ne!(next, addr.port());
        assert!(TcpListener::bind(SocketAddr::new(addr.ip(), next))
            .await
            .is_ok());
        assert!(TcpListener::bind(addr).await.is_err());
    }
    #[test]
    fn wildcard_listeners_show_only_usable_client_addresses() {
        let binding = Binding {
            addr: address("0.0.0.0", 4318).unwrap(),
            pin: Some([1; 32]),
            certificate: None,
            lan: true,
        };
        let value = binding.summary();
        let endpoints = value["endpoints"].as_array().unwrap();
        assert!(!endpoints.is_empty());
        for uri in endpoints {
            assert!(crate::connection_target::parse(uri.as_str().unwrap())
                .unwrap()
                .pin
                .is_some());
        }
        for ip in [
            "224.0.0.1",
            "255.255.255.255",
            "::ffff:127.0.0.1",
            "localhost",
            "fe80::1",
        ] {
            assert!(address(ip, 4318).is_err());
        }
    }
}
