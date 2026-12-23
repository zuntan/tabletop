// Proof of possession for a *dropped* approved loopback connection. A new
// bridge never has this key. The four-character UI label is only a lookup.
use hmac::{Hmac, KeyInit, Mac};
use sha2::Sha256;
use std::io;
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::TcpStream,
};

pub type Key = [u8; 32];

pub fn random() -> io::Result<Key> {
    let mut bytes = [0; 32];
    getrandom::fill(&mut bytes).map_err(|_| io::Error::other("Random source unavailable"))?;
    Ok(bytes)
}

fn proof(key: &Key, role: &[u8], client: &Key, server: &Key) -> Hmac<Sha256> {
    let mut mac = Hmac::<Sha256>::new_from_slice(key).expect("fixed length HMAC key");
    mac.update(role);
    mac.update(client);
    mac.update(server);
    mac
}

async fn check(stream: &mut TcpStream, mac: Hmac<Sha256>) -> io::Result<()> {
    let mut tag = [0; 32];
    stream.read_exact(&mut tag).await?;
    mac.verify_slice(&tag)
        .map_err(|_| io::ErrorKind::PermissionDenied.into())
}

pub async fn client(stream: &mut TcpStream, key: &Key) -> io::Result<()> {
    let client = random()?;
    stream.write_all(&client).await?;
    let mut server = [0; 32];
    stream.read_exact(&mut server).await?;
    check(stream, proof(key, b"tabletop/1 app", &client, &server)).await?;
    stream
        .write_all(
            &proof(key, b"tabletop/1 bridge", &client, &server)
                .finalize()
                .into_bytes(),
        )
        .await
}

#[cfg(feature = "desktop")]
pub async fn server(stream: &mut TcpStream, key: &Key) -> io::Result<()> {
    let mut client = [0; 32];
    stream.read_exact(&mut client).await?;
    let server = random()?;
    stream.write_all(&server).await?;
    stream
        .write_all(
            &proof(key, b"tabletop/1 app", &client, &server)
                .finalize()
                .into_bytes(),
        )
        .await?;
    check(stream, proof(key, b"tabletop/1 bridge", &client, &server)).await
}
