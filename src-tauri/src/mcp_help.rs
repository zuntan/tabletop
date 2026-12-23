// Embed only explicitly supported topics. The bridge runs without the app or a source tree.
use rmcp::schemars;
use serde::Deserialize;

#[derive(Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub(super) struct Help {
    #[serde(default)]
    pub(super) topic: Topic,
}

macro_rules! manual {
    ($($variant:ident => $name:literal, $description:literal, $file:literal;)+) => {
        #[derive(Default, Deserialize, schemars::JsonSchema)]
        pub(super) enum Topic {
            #[default]
            #[serde(rename = "index")]
            Index,
            $(#[serde(rename = $name)] $variant,)+
        }

        impl Topic {
            pub(super) fn text(self) -> &'static str {
                match self {
                    Self::Index => concat!(
                        "# Tabletop Desktop working manual for AI\n\nCall desk_help with a topic below.\n\n",
                        $("- ", $name, ": ", $description, "\n",)+
                        "\nReading help does not change the desk or authorize operations. Act within the human request."
                    ),
                    $(Self::$variant => include_str!($file),)+
                }
            }
        }
    }
}

manual! {
    Connections => "desk-connections", "App approval, assigned tabs, multiple agents and app-wide themes.", "../help/desk-connections.md";
    Files => "desk-files", "Open a new tab, save, replace or export a desk.", "../help/desk-files.md";
    Wireloom => "wireloom", "UI wireframe syntax and explicit-width text wrapping.", "../../docs/help/wireloom.md";
    Mermaid => "mermaid-imitation", "Preserve a Mermaid original and rebuild it with editable parts.", "../../docs/help/mermaid-imitation.md";
    Split => "card-splitting", "Retain the original and split text into clipped cards by meaning.", "../../docs/help/card-splitting.md";
    Colors => "colors", "Recommended UI palettes. Respect user choices and existing colors.", "../help/colors.md";
    Rulers => "rulers", "Ruler layout, materials, membership and storage.", "../../docs/help/rulers.md";
    Wayfinder => "wayfinder", "Attach signposts, navigate routes and handle branches.", "../../docs/help/wayfinder.md";
}
