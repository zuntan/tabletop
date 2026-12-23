//! The endpoint contains a public certificate fingerprint, never a credential.
//! TCP deliberately has no remote or auto-upgrade mode.
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use sha2::{Digest, Sha256};
use std::{fmt, io, net::SocketAddr, sync::Arc};
use tokio::{
    io::{AsyncRead, AsyncWrite},
    net::TcpStream,
};
use tokio_rustls::{
    rustls::{
        self,
        client::{
            danger::{HandshakeSignatureValid, ServerCertVerified, ServerCertVerifier},
            WebPkiServerVerifier,
        },
        crypto::{self, CryptoProvider},
        pki_types::{CertificateDer, ServerName, UnixTime},
        ClientConfig, DigitallySignedStruct, RootCertStore, SignatureScheme,
    },
    TlsConnector,
};

// Select the same backend for the GUI and lightweight --mcp builds, including
// Windows GNU cross builds. This ring backend does not offer hybrid PQ groups.
pub fn provider() -> Arc<CryptoProvider> {
    #[allow(deprecated)]
    Arc::new(crypto::ring::default_provider())
}

pub const DEFAULT_TARGET: &str = "tcp://127.0.0.1:4318";
// The user selects an app by its certificate, not a particular NIC. Give every
// generated certificate the same non-routable service name for WebPKI's SAN check.
pub const SERVICE: &str = "tabletop.invalid";

pub trait Stream: AsyncRead + AsyncWrite + Unpin + Send {}
impl<T: AsyncRead + AsyncWrite + Unpin + Send> Stream for T {}
pub type Channel = Box<dyn Stream>;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Target {
    pub address: SocketAddr,
    pub pin: Option<[u8; 32]>,
}
impl fmt::Display for Target {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        if let Some(pin) = self.pin {
            write!(f, "tls://{}#{}", self.address, URL_SAFE_NO_PAD.encode(pin))
        } else {
            write!(f, "tcp://{}", self.address)
        }
    }
}
pub fn digest(der: &CertificateDer<'_>) -> [u8; 32] {
    Sha256::digest(der.as_ref()).into()
}
pub fn parse(value: &str) -> Result<Target, &'static str> {
    let (raw, pin) = if let Some(tls) = value.strip_prefix("tls://") {
        let (raw, hash) = tls
            .split_once('#')
            .ok_or("TLS requires the app certificate fingerprint")?;
        let mut bytes = [0; 32];
        if hash.len() != 43
            || URL_SAFE_NO_PAD.decode_slice(hash, &mut bytes).ok() != Some(bytes.len())
        {
            return Err("Expected the complete base64url SHA-256 fingerprint from Tabletop");
        }
        (raw, Some(bytes))
    } else {
        (
            value
                .strip_prefix("tcp://")
                .ok_or("Use tcp:// on loopback or tls://IP:port#fingerprint")?,
            None,
        )
    };
    let address: SocketAddr = raw
        .parse()
        .map_err(|_| "Use a numeric IP address and port without credentials, a path or query")?;
    if address.port() == 0
        || address.ip().is_unspecified()
        || address.ip().is_multicast()
        || matches!(address,SocketAddr::V6(a) if a.scope_id()!=0 || a.ip().to_ipv4_mapped().is_some())
    {
        return Err("A concrete IP address and nonzero port are required");
    }
    if pin.is_none() && !address.ip().is_loopback() {
        return Err("Remote connections require TLS and a certificate fingerprint");
    }
    Ok(Target { address, pin })
}

#[derive(Debug)]
struct Pinned {
    pin: [u8; 32],
    provider: Arc<CryptoProvider>,
}
impl ServerCertVerifier for Pinned {
    fn verify_server_cert(
        &self,
        end: &CertificateDer<'_>,
        chain: &[CertificateDer<'_>],
        name: &ServerName<'_>,
        ocsp: &[u8],
        now: UnixTime,
    ) -> Result<ServerCertVerified, rustls::Error> {
        if !chain.is_empty() || digest(end) != self.pin {
            return Err(rustls::Error::InvalidCertificate(
                rustls::CertificateError::ApplicationVerificationFailure,
            ));
        }
        // Pin first, then delegate the normal certificate and validity checks.
        // There is no system-root fallback. A new cert requires a new URI.
        let mut roots = RootCertStore::empty();
        roots.add(end.clone().into_owned())?;
        WebPkiServerVerifier::builder_with_provider(Arc::new(roots), self.provider.clone())
            .build()
            .map_err(|e| rustls::Error::General(e.to_string()))?
            .verify_server_cert(end, chain, name, ocsp, now)
    }
    fn verify_tls12_signature(
        &self,
        message: &[u8],
        cert: &CertificateDer<'_>,
        dss: &DigitallySignedStruct,
    ) -> Result<HandshakeSignatureValid, rustls::Error> {
        crypto::verify_tls12_signature(
            message,
            cert,
            dss,
            &self.provider.signature_verification_algorithms,
        )
    }
    fn verify_tls13_signature(
        &self,
        message: &[u8],
        cert: &CertificateDer<'_>,
        dss: &DigitallySignedStruct,
    ) -> Result<HandshakeSignatureValid, rustls::Error> {
        crypto::verify_tls13_signature(
            message,
            cert,
            dss,
            &self.provider.signature_verification_algorithms,
        )
    }
    fn supported_verify_schemes(&self) -> Vec<SignatureScheme> {
        self.provider
            .signature_verification_algorithms
            .supported_schemes()
    }
}

pub async fn connect(target: Target) -> io::Result<Channel> {
    let tcp = TcpStream::connect(target.address).await?;
    tcp.set_nodelay(true)?;
    if let Some(pin) = target.pin {
        let provider = provider();
        let client = ClientConfig::builder_with_provider(provider.clone())
            .with_protocol_versions(&[&rustls::version::TLS13])
            .map_err(io::Error::other)?
            .dangerous()
            .with_custom_certificate_verifier(Arc::new(Pinned { pin, provider }))
            .with_no_client_auth();
        let name = ServerName::try_from(SERVICE).map_err(io::Error::other)?;
        let stream = TlsConnector::from(Arc::new(client))
            .connect(name, tcp)
            .await
            .map_err(|_| {
                io::Error::new(
                    io::ErrorKind::PermissionDenied,
                    "TLS failed. Check the endpoint, certificate fingerprint and expiry.",
                )
            })?;
        Ok(Box::new(stream))
    } else if target.address.ip().is_loopback() {
        Ok(Box::new(tcp))
    } else {
        Err(io::ErrorKind::PermissionDenied.into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn accepts_loopback_and_pinned_tls_only() {
        let pin = URL_SAFE_NO_PAD.encode([7; 32]);
        for uri in [
            DEFAULT_TARGET.to_string(),
            "tcp://[::1]:4318".to_string(),
            format!("tls://192.168.1.2:4318#{pin}"),
            format!("tls://[::1]:4318#{pin}"),
        ] {
            assert_eq!(parse(&uri).unwrap().to_string(), uri);
        }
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
            "tls://127.0.0.1:4318",
            "tls://127.0.0.1:4318#abc",
            &format!("tcp://127.0.0.1:4318#{pin}"),
            &format!("tls://0.0.0.0:4318#{pin}"),
            &format!("tls://127.0.0.1:4318#{pin}="),
        ] {
            assert!(parse(invalid).is_err(), "accepted {invalid}");
        }
    }
}
