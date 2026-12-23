//! A single atomically replaced PEM avoids a torn key/certificate pair on
//! regeneration. Only public metadata crosses the WebView boundary.
use crate::{
    config,
    connection_target::{digest, SERVICE},
};
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use rcgen::{CertificateParams, KeyPair};
use serde::Serialize;
use std::{fs, io, path::Path, sync::Arc};
use time::{Duration, OffsetDateTime};
use tokio_rustls::{
    rustls::{
        self,
        pki_types::{pem::PemObject, CertificateDer, PrivateKeyDer},
        ServerConfig,
    },
    TlsAcceptor,
};
use x509_parser::parse_x509_certificate;

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Details {
    pub fingerprint: String,
    pub expires_at: i64,
    pub valid: bool,
}
pub struct Identity {
    pub details: Details,
    pub pin: [u8; 32],
    pub acceptor: TlsAcceptor,
}
fn create(now: OffsetDateTime) -> io::Result<String> {
    let mut params = CertificateParams::new(vec![SERVICE.to_owned()]).map_err(io::Error::other)?;
    params.distinguished_name = rcgen::DistinguishedName::new();
    params
        .distinguished_name
        .push(rcgen::DnType::CommonName, "Tabletop Desktop");
    params.not_before = now - Duration::minutes(5);
    params.not_after = now
        .replace_year(now.year() + 10)
        .or_else(|_| (now - Duration::days(1)).replace_year(now.year() + 10))
        .map_err(io::Error::other)?;
    let key = KeyPair::generate().map_err(io::Error::other)?;
    let cert = params.self_signed(&key).map_err(io::Error::other)?;
    Ok(format!("{}{}", cert.pem(), key.serialize_pem()))
}
fn decode(pem: &[u8]) -> io::Result<Identity> {
    let der = CertificateDer::from_pem_slice(pem)
        .map_err(|_| io::Error::other("Unreadable TLS certificate"))?;
    let pin = digest(&der);
    let (_, cert) = parse_x509_certificate(der.as_ref())
        .map_err(|_| io::Error::other("Invalid TLS certificate"))?;
    let details = Details {
        fingerprint: URL_SAFE_NO_PAD.encode(pin),
        expires_at: cert.validity().not_after.timestamp(),
        valid: cert.validity().is_valid(),
    };
    let key = PrivateKeyDer::from_pem_slice(pem)
        .map_err(|_| io::Error::other("Unreadable TLS private key"))?;
    let server = ServerConfig::builder_with_provider(crate::connection_target::provider())
        .with_protocol_versions(&[&rustls::version::TLS13])
        .map_err(io::Error::other)?
        .with_no_client_auth()
        .with_single_cert(vec![der], key)
        .map_err(|_| io::Error::other("Invalid TLS identity"))?;
    Ok(Identity {
        acceptor: TlsAcceptor::from(Arc::new(server)),
        pin,
        details,
    })
}
pub enum Action {
    Inspect,
    Enable,
    Regenerate,
}
pub fn identity(root: &Path, action: Action) -> io::Result<Option<Identity>> {
    let _lock = config::lock(root)?;
    let dir = root.join("tls");
    let path = dir.join("identity.pem");
    if matches!(action, Action::Inspect) && !path.try_exists()? {
        return Ok(None);
    }
    config::private_dir(&dir)?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(&dir, fs::Permissions::from_mode(0o700))?;
    }
    if matches!(action, Action::Regenerate) || !path.try_exists()? {
        let bundle = create(OffsetDateTime::now_utc())?;
        let loaded = decode(bundle.as_bytes())?;
        config::atomic(&path, bundle.as_bytes())?;
        return Ok(Some(loaded));
    }
    let meta = path.symlink_metadata()?;
    if !meta.is_file() || meta.len() > 64 * 1024 {
        return Err(io::Error::other("Invalid TLS identity file"));
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        if meta.permissions().mode() & 0o077 != 0 {
            return Err(io::Error::other("TLS identity must be private (mode 0600)"));
        }
    }
    decode(&fs::read(path)?).map(Some)
}
#[cfg(test)]
mod tests {
    use super::*;
    use crate::connection_target::{connect, Target};
    use tokio::{
        io::{AsyncReadExt, AsyncWriteExt},
        net::TcpListener,
    };
    #[test]
    fn app_identity_is_private_stable_and_rotated_only_explicitly() {
        let root = std::env::temp_dir().join(format!("tt-tls-{}", getrandom::u64().unwrap()));
        assert!(identity(&root, Action::Inspect).unwrap().is_none());
        let active = identity(&root, Action::Enable).unwrap().unwrap();
        assert_eq!(
            active.pin,
            identity(&root, Action::Enable).unwrap().unwrap().pin
        );
        assert!(active.details.valid);
        assert!((3651..=3653).contains(
            &((active.details.expires_at - OffsetDateTime::now_utc().unix_timestamp()) / 86400)
        ));
        let path = root.join("tls/identity.pem");
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            assert_eq!(
                fs::metadata(&path).unwrap().permissions().mode() & 0o777,
                0o600
            );
            assert_eq!(
                fs::metadata(root.join("tls")).unwrap().permissions().mode() & 0o777,
                0o700
            );
        }
        let fresh = identity(&root, Action::Regenerate).unwrap().unwrap();
        assert_ne!(fresh.pin, active.pin);
        assert_eq!(
            fresh.pin,
            identity(&root, Action::Inspect).unwrap().unwrap().pin
        );
        fs::write(&path, b"invalid").unwrap();
        assert!(identity(&root, Action::Enable).is_err());
        assert_eq!(fs::read(&path).unwrap(), b"invalid");
        fs::remove_dir_all(&root).unwrap();
    }

    #[tokio::test]
    async fn tls_handshake_checks_pin_and_validity_before_any_commands() {
        let now = OffsetDateTime::now_utc();
        for (date, correct_pin, ok) in [
            (now, true, true),
            (now, false, false),
            (now - Duration::days(4000), true, false),
            (now + Duration::days(1), true, false),
        ] {
            let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
            let identity = decode(create(date).unwrap().as_bytes()).unwrap();
            let mut pin = identity.pin;
            if !correct_pin {
                pin[0] ^= 1;
            }
            let target = Target {
                address: listener.local_addr().unwrap(),
                pin: Some(pin),
            };
            let server = async {
                let (tcp, _) = listener.accept().await.unwrap();
                let mut server = identity.acceptor.accept(tcp).await?;
                server.write_all(b"ok").await?;
                server.flush().await
            };
            let client = async {
                let mut channel = connect(target).await?;
                let mut bytes = [0; 2];
                channel.read_exact(&mut bytes).await?;
                assert_eq!(&bytes, b"ok");
                Ok::<_, io::Error>(())
            };
            let (server, client) = tokio::join!(server, client);
            assert_eq!(client.is_ok(), ok, "{client:?}, {server:?}");
        }
    }
}
