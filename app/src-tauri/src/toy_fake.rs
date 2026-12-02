//! Tests only (1.5.6): a made-up Bluetooth Lovense that writes down everything it's told, and when the link was closed.
//! It goes through the same toy engine as a real one, so "the toy is off before steamytoy lets go" can be checked without a
//! real toy. (User, 2026-12-02: a test steamytoy was closed and their real toy kept running.)
use std::{sync::{Arc, Mutex}, time::Duration};

use buttplug_client::{ButtplugClient, ButtplugClientDevice, ButtplugClientEvent};
use buttplug_core::{errors::ButtplugDeviceError, ButtplugResultFuture};
use buttplug_server::device::hardware::{
    communication::{HardwareCommunicationManager, HardwareCommunicationManagerBuilder, HardwareCommunicationManagerEvent},
    GenericHardwareSpecializer, Hardware, HardwareConnector, HardwareEvent, HardwareInternal, HardwareReadCmd, HardwareReading,
    HardwareSpecializer, HardwareSubscribeCmd, HardwareUnsubscribeCmd, HardwareWriteCmd,
};
use buttplug_server::device::ServerDeviceManager;
use buttplug_server_device_config::{BluetoothLESpecifier, Endpoint, ProtocolCommunicationSpecifier};
use futures::{future::{self, BoxFuture}, FutureExt, StreamExt};
use tokio::sync::{broadcast, mpsc::Sender};

type Diary = Arc<Mutex<Vec<String>>>;

struct FakeToy { diary: Diary, events: broadcast::Sender<HardwareEvent> }
impl HardwareInternal for FakeToy {
    fn disconnect(&self) -> BoxFuture<'static, Result<(), ButtplugDeviceError>> {
        self.diary.lock().unwrap().push("LINK CLOSED".into());
        let _ = self.events.send(HardwareEvent::Disconnected("fake".into()));
        future::ready(Ok(())).boxed()
    }
    fn event_stream(&self) -> broadcast::Receiver<HardwareEvent> { self.events.subscribe() }
    fn read_value(&self, m: &HardwareReadCmd) -> BoxFuture<'static, Result<HardwareReading, ButtplugDeviceError>> {
        future::ready(Ok(HardwareReading::new(m.endpoint(), &[]))).boxed()
    }
    fn write_value(&self, m: &HardwareWriteCmd) -> BoxFuture<'static, Result<(), ButtplugDeviceError>> {
        let (text, diary, events) = (String::from_utf8_lossy(m.data()).into_owned(), self.diary.clone(), self.events.clone());
        async move {
            tokio::time::sleep(Duration::from_millis(20)).await;   // Bluetooth takes a moment
            if text.starts_with("DeviceType") {
                let _ = events.send(HardwareEvent::Notification("fake".into(), Endpoint::Rx, b"EZ:11:0082059AD3BD;".to_vec()));
            }
            diary.lock().unwrap().push(text);
            Ok(())
        }.boxed()
    }
    fn subscribe(&self, _: &HardwareSubscribeCmd) -> BoxFuture<'static, Result<(), ButtplugDeviceError>> { future::ready(Ok(())).boxed() }
    fn unsubscribe(&self, _: &HardwareUnsubscribeCmd) -> BoxFuture<'static, Result<(), ButtplugDeviceError>> { future::ready(Ok(())).boxed() }
}

struct FakeConnector(Diary);
impl std::fmt::Debug for FakeConnector {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result { f.write_str("FakeConnector") }
}
#[async_trait::async_trait]
impl HardwareConnector for FakeConnector {
    fn specifier(&self) -> ProtocolCommunicationSpecifier {
        ProtocolCommunicationSpecifier::BluetoothLE(BluetoothLESpecifier::new_from_device("LVS-Gush", &Default::default(), &[]))
    }
    async fn connect(&mut self) -> Result<Box<dyn HardwareSpecializer>, ButtplugDeviceError> {
        let toy = FakeToy { diary: self.0.clone(), events: broadcast::channel(64).0 };
        // the same 75 ms gap between two commands as real Bluetooth
        let hw = Hardware::new("LVS-Gush", "fake", &[Endpoint::Tx, Endpoint::Rx], &Some(Duration::from_millis(75)), false, Box::new(toy));
        Ok(Box::new(GenericHardwareSpecializer::new(hw)))
    }
}

struct FakeRadio { diary: Diary, found: Sender<HardwareCommunicationManagerEvent> }
impl HardwareCommunicationManager for FakeRadio {
    fn name(&self) -> &'static str { "FakeRadio" }
    fn start_scanning(&mut self) -> ButtplugResultFuture {
        let (found, diary) = (self.found.clone(), self.diary.clone());
        async move {
            let _ = found.send(HardwareCommunicationManagerEvent::DeviceFound { name: "LVS-Gush".into(), address: "fake".into(), creator: Box::new(FakeConnector(diary)) }).await;
            Ok(())
        }.boxed()
    }
    fn stop_scanning(&mut self) -> ButtplugResultFuture { future::ready(Ok(())).boxed() }
    fn can_scan(&self) -> bool { true }
}
struct FakeRadioBuilder(Diary);
impl HardwareCommunicationManagerBuilder for FakeRadioBuilder {
    fn finish(&mut self, found: Sender<HardwareCommunicationManagerEvent>) -> Box<dyn HardwareCommunicationManager> {
        Box::new(FakeRadio { diary: self.0.clone(), found })
    }
}

async fn connect() -> (ButtplugClient, Arc<ServerDeviceManager>, ButtplugClientDevice, Diary) {
    let diary = Diary::default();
    let (client, devices) = crate::toy::build_client(FakeRadioBuilder(diary.clone())).await.unwrap();
    let mut events = client.event_stream();
    client.start_scanning().await.unwrap();
    let toy = tokio::time::timeout(Duration::from_secs(10), async {
        loop { if let Some(ButtplugClientEvent::DeviceAdded(d)) = events.next().await { break d; } }
    }).await.expect("the made-up toy didn't connect");
    let _ = client.stop_scanning().await;
    (client, devices, toy, diary)
}
async fn level(toy: &ButtplugClientDevice, l: f64) {
    let t = toy.outputs(buttplug_core::message::OutputType::Vibrate);
    let cmd = crate::toy::level_cmd(buttplug_core::message::OutputType::Vibrate, l).unwrap();
    for f in t { f.run_output(&cmd).await.unwrap(); }
}
/// the last thing the toy heard before the link closed has to be "off"
fn off_before_the_end(diary: &Diary) {
    let d = diary.lock().unwrap().clone();
    let end = d.iter().position(|x| x == "LINK CLOSED").unwrap_or_else(|| panic!("never let go: {d:?}"));
    let last = d[..end].iter().filter(|x| x.starts_with("Vibrate") || x.starts_with("Mply")).next_back();
    assert!(last.is_some_and(|x| x.trim_end_matches(';').split(':').skip(1).all(|n| n == "0")), "the toy was still running when the link closed: {d:?}");
    assert!(d.iter().any(|x| x.starts_with("Vibrate") && x != "Vibrate:0;"), "it never ran, so this proves nothing: {d:?}");
}

/// closing steamytoy while a video plays: "0", "stop" and letting go come right after each other
#[tokio::test(flavor = "multi_thread")]
async fn closing_while_it_runs_turns_the_toy_off() {
    let (_c, devices, toy, diary) = connect().await;
    level(&toy, 0.6).await;
    tokio::time::sleep(Duration::from_millis(250)).await;
    level(&toy, 0.0).await;
    let _ = toy.stop().await;
    devices.shutdown().await.unwrap();
    off_before_the_end(&diary);
}

/// the same with a new level still waiting in the 75 ms gap
#[tokio::test(flavor = "multi_thread")]
async fn a_level_still_on_its_way_doesnt_win() {
    let (_c, devices, toy, diary) = connect().await;
    level(&toy, 0.6).await;
    tokio::time::sleep(Duration::from_millis(250)).await;
    level(&toy, 0.0).await;
    level(&toy, 0.8).await;
    level(&toy, 0.0).await;
    devices.shutdown().await.unwrap();
    off_before_the_end(&diary);
}

/// the Disconnect button hangs up one toy
#[tokio::test(flavor = "multi_thread")]
async fn the_disconnect_button_turns_it_off_first() {
    let (_c, devices, toy, diary) = connect().await;
    level(&toy, 0.6).await;
    tokio::time::sleep(Duration::from_millis(250)).await;
    level(&toy, 0.0).await;
    let _ = toy.stop().await;
    devices.disconnect_device(toy.index()).await.unwrap();
    tokio::time::sleep(Duration::from_millis(200)).await;
    off_before_the_end(&diary);
}

/// Stop is written every time, even if steamytoy thinks the toy is off already (a lost "0" must never stay lost)
#[tokio::test(flavor = "multi_thread")]
async fn stop_is_always_sent() {
    let (_c, devices, toy, diary) = connect().await;
    level(&toy, 0.0).await;
    tokio::time::sleep(Duration::from_millis(250)).await;
    let before = diary.lock().unwrap().iter().filter(|x| x.as_str() == "Vibrate:0;").count();
    toy.stop().await.unwrap();
    let after = diary.lock().unwrap().iter().filter(|x| x.as_str() == "Vibrate:0;").count();
    assert!(after > before, "{:?}", diary.lock().unwrap());
    let _ = devices.shutdown().await;
}
