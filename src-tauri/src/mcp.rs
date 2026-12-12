use crate::connection_target;
use rmcp::{
    handler::server::wrapper::Parameters,
    model::{CallToolResult, ContentBlock},
    schemars, tool, tool_handler, tool_router, ErrorData, ServerHandler, ServiceExt,
};
use serde::Deserialize;
use serde_json::json;
use std::{
    net::SocketAddr,
    sync::{Arc, Mutex},
};

#[derive(Clone)]
struct DesktopMcp {
    target: Arc<Mutex<SocketAddr>>,
}

#[derive(Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
struct SetTarget {
    /// Application endpoint, for example tcp://127.0.0.1:4318. No secrets belong here.
    uri: String,
}

#[tool_router]
impl DesktopMcp {
    #[tool(
        description = "Inspect this MCP connection's configured application endpoint and connection state. This does not start an application or grant access to any desk."
    )]
    fn desk_connection_info(&self) -> Result<String, ErrorData> {
        let target = self
            .target
            .lock()
            .map_err(|_| ErrorData::internal_error("Connection state is unavailable", None))?;
        Ok(json!({"endpoint":format!("tcp://{target}"),"state":"disconnected","connected":false,"connectionSupported":false,"message":"This prototype supports endpoint configuration and inspection only. Application connection and approval are not implemented yet."}).to_string())
    }

    #[tool(
        description = "Select this MCP connection's application endpoint while disconnected. Only tcp:// loopback IP addresses and explicit ports are supported. This never changes another MCP connection or an application's listening port."
    )]
    fn app_connection_set(
        &self,
        Parameters(input): Parameters<SetTarget>,
    ) -> Result<CallToolResult, ErrorData> {
        let target = match connection_target::parse(&input.uri) {
            Ok(target) => target,
            Err(error) => return Ok(CallToolResult::error(vec![ContentBlock::text(error)])),
        };
        *self
            .target
            .lock()
            .map_err(|_| ErrorData::internal_error("Connection state is unavailable", None))? =
            target;
        Ok(CallToolResult::success(vec![ContentBlock::text(
            json!({"endpoint":format!("tcp://{target}"),"connected":false}).to_string(),
        )]))
    }

    #[tool(
        description = "List desks assigned to this approved application connection. While disconnected, returns an empty list and does not read any local files."
    )]
    fn desk_connections(&self) -> String {
        json!({"desks":[],"connectionState":"disconnected","connectionSupported":false}).to_string()
    }
}

#[tool_handler(
    name = "tabletop-app",
    version = "0.6.0",
    instructions = "Tabletop Desktop Edition prototype. This build supports endpoint configuration and inspection only; application connection, approval and desk access are not implemented yet. Endpoint settings and connection secrets are held in memory only."
)]
impl ServerHandler for DesktopMcp {}

pub async fn run(target: SocketAddr) -> Result<(), Box<dyn std::error::Error>> {
    let server = DesktopMcp {
        target: Arc::new(Mutex::new(target)),
    }
    .serve(rmcp::transport::stdio())
    .await?;
    server.waiting().await?;
    Ok(())
}
