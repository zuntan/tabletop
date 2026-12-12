use std::net::SocketAddr;

pub const DEFAULT_TARGET: &str = "tcp://127.0.0.1:4318";

pub fn parse(value: &str) -> Result<SocketAddr, &'static str> {
    let address = value
        .strip_prefix("tcp://")
        .ok_or("Use a tcp:// loopback address with an explicit port")?;
    let address: SocketAddr = address.parse().map_err(|_| {
        "Use a loopback IP address and port; credentials, paths and DNS names are not accepted"
    })?;
    if !address.ip().is_loopback() || address.port() == 0 {
        return Err("Only loopback addresses with a nonzero port are supported");
    }
    Ok(address)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn accepts_loopback_and_rejects_remote_or_ambiguous_targets() {
        assert_eq!(parse(DEFAULT_TARGET).unwrap().to_string(), "127.0.0.1:4318");
        assert!(parse("tcp://[::1]:4318").is_ok());
        for invalid in [
            "http://127.0.0.1:4318",
            "tcp://192.168.1.2:4318",
            "tcp://0.0.0.0:4318",
            "tcp://[::]:4318",
            "tcp://127.0.0.1:0",
            "tcp://localhost:4318",
            "tcp://user@127.0.0.1:4318",
            "tcp://127.0.0.1:4318/",
            "tcp://127.0.0.1:4318?token=secret",
        ] {
            assert!(parse(invalid).is_err(), "accepted {invalid}");
        }
    }
}
