//! Diagnostic: plain btleplug scan for 15 s, prints every named device (toys start with LVS- / OHD_).
use btleplug::api::{Central, CentralEvent, Manager as _, Peripheral, ScanFilter};
use btleplug::platform::Manager;
use futures::StreamExt;
use std::collections::BTreeMap;

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let manager = Manager::new().await?;
    let adapters = manager.adapters().await?;
    println!("adapters: {}", adapters.len());
    let central = adapters.into_iter().next().expect("no adapter");
    println!("adapter: {}", central.adapter_info().await.unwrap_or_default());
    let mut events = central.events().await?;
    central.start_scan(ScanFilter::default()).await?;
    let mut seen: BTreeMap<String, String> = BTreeMap::new();
    let mut count = 0u32;
    let deadline = tokio::time::sleep(std::time::Duration::from_secs(15));
    tokio::pin!(deadline);
    loop {
        tokio::select! {
            _ = &mut deadline => break,
            Some(ev) = events.next() => {
                let id = match &ev {
                    CentralEvent::DeviceDiscovered(id) | CentralEvent::DeviceUpdated(id) => Some(id.clone()),
                    _ => None,
                };
                if let Some(id) = id {
                    count += 1;
                    if let Ok(p) = central.peripheral(&id).await {
                        if let Ok(Some(props)) = p.properties().await {
                            let name = props.local_name.unwrap_or_default();
                            let kind = if matches!(ev, CentralEvent::DeviceDiscovered(_)) { "new" } else { "upd" };
                            seen.entry(format!("{id:?}")).and_modify(|n| if n.is_empty() { *n = name.clone() }).or_insert(name);
                            let _ = kind;
                        }
                    }
                }
            }
        }
    }
    println!("events: {count}, devices: {}", seen.len());
    for (id, name) in seen.iter().filter(|(_, n)| !n.is_empty()) {
        println!("  {name}  {id}");
    }
    Ok(())
}
