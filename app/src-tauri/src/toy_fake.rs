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

/// what the toy was told, and when (since 1.98.0)
#[derive(Default, Clone)]
struct Log {
    text: Vec<String>, at: Vec<std::time::Instant>,
    /// (1.172.0) a bad link: that many of the next writes fail, or every write hangs
    fail: usize, hang: bool,
    /// (1.200.1) that many of the next connections fail
    no_link: usize,
    /// the next write makes the toy talk this many times at once
    chatter: usize,
}
impl Log { fn push(&mut self, t: String) { self.text.push(t); self.at.push(std::time::Instant::now()); } }
impl std::ops::Deref for Log { type Target = Vec<String>; fn deref(&self) -> &Vec<String> { &self.text } }
impl std::fmt::Debug for Log { fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result { self.text.fmt(f) } }
type Diary = Arc<Mutex<Log>>;
/// its vibration levels as (ms after `t0`, steps 0 … 20)
fn levels(d: &Log, t0: std::time::Instant) -> Vec<(f64, u32)> {
    d.text.iter().zip(&d.at).filter(|(_, t)| **t >= t0).filter_map(|(x, t)| Some(((*t - t0).as_secs_f64() * 1000.0, x.strip_prefix("Vibrate:")?.trim_end_matches(';').parse().ok()?))).collect()
}

/// the name it advertises and what it answers to "DeviceType;" (1.24.0: also a Max 2, before the user's real one arrives)
#[derive(Clone, Copy)]
struct Model(&'static str, &'static [u8]);
const GUSH: Model = Model("LVS-Gush", b"EZ:11:0082059AD3BD;");
const EDGE: Model = Model("LVS-Edge", b"P:11:0082059AD3BD;");
const MAX2: Model = Model("LVS-Max", b"B:11:0082059AD3BD;");
/// 1.172.0 (F107): a Handy 2 Pro and a Fleshlight Launch, toys that only know positions. The Launch has no message to stop
const HANDY: Model = Model("OHD_hw4_fake", b"");
const LAUNCH: Model = Model("Launch", b"");
/// a vibrator that has to hear something every 0.1 s
const TAY: Model = Model("TAY001", b"");
/// 1.179.0: a tester's two toys that vibrate and thrust
const DRAGON: Model = Model("J-Firedragon", b"");
const BUCUE: Model = Model("LY213A01", b"");

/// what a Handy was told, in words: its messages are protobuf (the numbers are in `hdy_rpc.rs`)
fn handy_words(b: &[u8]) -> String {
    /// (field number, its number or its four bytes, the bytes inside it)
    fn fields(mut b: &[u8]) -> Vec<(u64, u64, &[u8])> {
        fn num(b: &mut &[u8]) -> Option<u64> { let (mut n, mut s) = (0, 0); loop { let (x, r) = b.split_first()?; *b = r; n |= ((x & 127) as u64) << s; s += 7; if x & 128 == 0 { return Some(n); } } }
        let mut out = vec![];
        while let Some(key) = num(&mut b) {
            match key & 7 {
                0 => { let Some(n) = num(&mut b) else { break }; out.push((key >> 3, n, &b[..0])); }
                2 => { let Some(n) = num(&mut b).filter(|n| *n as usize <= b.len()) else { break }; let (x, r) = b.split_at(n as usize); b = r; out.push((key >> 3, 0, x)); }
                5 if b.len() >= 4 => { let (x, r) = b.split_at(4); b = r; out.push((key >> 3, u32::from_le_bytes(x.try_into().unwrap()) as u64, &x[..0])); }
                _ => break,
            }
        }
        out
    }
    let Some(ask) = fields(b).into_iter().find(|f| f.0 == 2) else { return "?".into() };
    let Some(what) = fields(ask.2).into_iter().find(|f| f.0 >= 600) else { return "?".into() };
    let of = |n| fields(what.2).iter().find(|f| f.0 == n).map_or(0, |f| f.1);
    match what.0 { 744 => format!("move to {:.0} in {}", f32::from_bits(of(1) as u32) * 100.0, of(2)), 746 => "HALT".into(), n => format!("message {n}") }
}

struct FakeToy { diary: Diary, events: broadcast::Sender<HardwareEvent>, model: Model }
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
        let text = match self.model.0 { "OHD_hw4_fake" => handy_words(m.data()), "Launch" => format!("{:?} {:?}", m.endpoint(), m.data()), "TAY001" => format!("{:?}", m.data()),
            // (each message has both motors in it)
            "J-Firedragon" => { let d = m.data(); if d.len() == 7 && d[..2] == [0xa0, 3] { format!("thrust {} vibe {}", d[2], d[3]) } else { format!("{d:?}") } }
            "LY213A01" => { let d = m.data(); if d.len() == 10 && d[..2] == [0x23, 7] { format!("thrust {} vibe {}", d[5], d[8]) } else { format!("{d:?}") } } _ => String::from_utf8_lossy(m.data()).into_owned() };
        let (diary, events, model) = (self.diary.clone(), self.events.clone(), self.model);
        async move {
            tokio::time::sleep(Duration::from_millis(20)).await;   // Bluetooth takes a moment
            while diary.lock().unwrap().hang { tokio::time::sleep(Duration::from_millis(10)).await; }
            {
                let mut d = diary.lock().unwrap();
                if d.fail > 0 { d.fail -= 1; d.push(format!("LOST {text}")); return Err(ButtplugDeviceError::DeviceCommunicationError("made up".into())); }
            }
            if text.starts_with("DeviceType") {
                let _ = events.send(HardwareEvent::Notification("fake".into(), Endpoint::Rx, model.1.to_vec()));
            }
            if text == "Battery;" {
                tokio::time::sleep(Duration::from_millis(40)).await;
                let _ = events.send(HardwareEvent::Notification("fake".into(), Endpoint::Rx, b"78;".to_vec()));
            }
            let chatter = { let mut d = diary.lock().unwrap(); d.push(text); std::mem::take(&mut d.chatter) };
            for _ in 0..chatter { let _ = events.send(HardwareEvent::Notification("fake".into(), Endpoint::Rx, b"OK;".to_vec())); }
            // (a Handy answers everything; connecting waits for it)
            if model.0.starts_with("OHD") { let _ = events.send(HardwareEvent::Notification("fake".into(), Endpoint::Rx, vec![])); }
            Ok(())
        }.boxed()
    }
    fn subscribe(&self, _: &HardwareSubscribeCmd) -> BoxFuture<'static, Result<(), ButtplugDeviceError>> { future::ready(Ok(())).boxed() }
    fn unsubscribe(&self, _: &HardwareUnsubscribeCmd) -> BoxFuture<'static, Result<(), ButtplugDeviceError>> { future::ready(Ok(())).boxed() }
}

struct FakeConnector(Diary, Model);
impl std::fmt::Debug for FakeConnector {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result { f.write_str("FakeConnector") }
}
#[async_trait::async_trait]
impl HardwareConnector for FakeConnector {
    fn specifier(&self) -> ProtocolCommunicationSpecifier {
        ProtocolCommunicationSpecifier::BluetoothLE(BluetoothLESpecifier::new_from_device(self.1.0, &Default::default(), &[]))
    }
    async fn connect(&mut self) -> Result<Box<dyn HardwareSpecializer>, ButtplugDeviceError> {
        {
            let mut d = self.0.lock().unwrap();
            if d.no_link > 0 { d.no_link -= 1; d.push("NO LINK".into()); return Err(ButtplugDeviceError::DeviceCommunicationError("made up".into())); }
        }
        let toy = FakeToy { diary: self.0.clone(), events: broadcast::channel(64).0, model: self.1 };
        // the same 75 ms gap between two commands as real Bluetooth
        let hw = Hardware::new(self.1.0, "fake", &[Endpoint::Tx, Endpoint::Rx], &Some(Duration::from_millis(75)), false, Box::new(toy));
        Ok(Box::new(GenericHardwareSpecializer::new(hw)))
    }
}

struct FakeRadio { diary: Diary, model: Model, found: Sender<HardwareCommunicationManagerEvent> }
impl HardwareCommunicationManager for FakeRadio {
    fn name(&self) -> &'static str { "FakeRadio" }
    fn start_scanning(&mut self) -> ButtplugResultFuture {
        let (found, diary, model) = (self.found.clone(), self.diary.clone(), self.model);
        async move {
            let _ = found.send(HardwareCommunicationManagerEvent::DeviceFound { name: model.0.into(), address: "fake".into(), creator: Box::new(FakeConnector(diary, model)) }).await;
            Ok(())
        }.boxed()
    }
    fn stop_scanning(&mut self) -> ButtplugResultFuture { future::ready(Ok(())).boxed() }
    fn can_scan(&self) -> bool { true }
}
struct FakeRadioBuilder(Diary, Model);
impl HardwareCommunicationManagerBuilder for FakeRadioBuilder {
    fn finish(&mut self, found: Sender<HardwareCommunicationManagerEvent>) -> Box<dyn HardwareCommunicationManager> {
        Box::new(FakeRadio { diary: self.0.clone(), model: self.1, found })
    }
}

async fn connect() -> (ButtplugClient, Arc<ServerDeviceManager>, ButtplugClientDevice, Diary) { connect_as(GUSH).await }
async fn connect_as(model: Model) -> (ButtplugClient, Arc<ServerDeviceManager>, ButtplugClientDevice, Diary) { connect_with(model, Diary::default()).await }
async fn connect_with(model: Model, diary: Diary) -> (ButtplugClient, Arc<ServerDeviceManager>, ButtplugClientDevice, Diary) {
    let (client, devices) = crate::toy::build_client(FakeRadioBuilder(diary.clone(), model)).await.unwrap();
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

/// 1.200.1 (TODO 306): a connection that fails is told, with the toy's name, and a fresh scan right after it connects the toy
#[tokio::test(flavor = "multi_thread")]
async fn a_failed_connection_is_told_and_the_next_scan_connects() {
    let diary = Diary::default();
    diary.lock().unwrap().no_link = 2;
    let mut failed = buttplug_server::device::connect_failures();
    let (client, _devices) = crate::toy::build_client(FakeRadioBuilder(diary.clone(), EDGE)).await.unwrap();
    let mut events = client.event_stream();
    for _ in 0..2 {
        client.start_scanning().await.unwrap();
        let name = tokio::time::timeout(Duration::from_secs(5), failed.recv()).await.expect("nobody said that it failed").unwrap();
        assert_eq!(name, "LVS-Edge");
        assert!(client.devices().is_empty());
        let _ = client.stop_scanning().await;
    }
    client.start_scanning().await.unwrap();
    tokio::time::timeout(Duration::from_secs(10), async {
        loop { if let Some(ButtplugClientEvent::DeviceAdded(_)) = events.next().await { break; } }
    }).await.expect("the third try didn't connect");
    assert_eq!(diary.lock().unwrap().iter().filter(|x| *x == "NO LINK").count(), 2);
    assert!(failed.try_recv().is_err(), "a good connection was called a failed one");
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

// ---- the Max 2 (1.24.0): a vibrator and an air pump
use buttplug_client::device::{ClientDeviceCommandValue, ClientDeviceOutputCommand};
use buttplug_core::message::OutputType;

async fn squeeze(toy: &ButtplugClientDevice, l: i32) {
    for f in toy.outputs(OutputType::Constrict) { f.run_output(&ClientDeviceOutputCommand::Constrict(ClientDeviceCommandValue::Steps(l))).await.unwrap(); }
}
/// the last "Air:Level" and the last "Vibrate" before the link closed are 0
fn all_let_go(diary: &Diary) {
    let d = diary.lock().unwrap().clone();
    let end = d.iter().position(|x| x == "LINK CLOSED").unwrap_or(d.len());
    for (what, off) in [("Air:Level:", "Air:Level:0;"), ("Vibrate:", "Vibrate:0;")] {
        assert_eq!(d[..end].iter().filter(|x| x.starts_with(what)).next_back().map(String::as_str), Some(off), "{d:?}");
        assert!(d.iter().any(|x| x.starts_with(what) && x != off), "{what} never ran, so this proves nothing: {d:?}");
    }
}

#[tokio::test(flavor = "multi_thread")]
async fn a_max_2_connects_with_vibration_and_a_pump() {
    let (_c, devices, toy, diary) = connect_as(MAX2).await;
    assert!(toy.name().contains("Lovense Max"), "{}", toy.name());
    assert_eq!((toy.outputs(OutputType::Vibrate).len(), toy.outputs(OutputType::Constrict).len()), (1, 1));
    // connecting alone never squeezes, and neither does a vibration
    level(&toy, 0.5).await;
    tokio::time::sleep(Duration::from_millis(250)).await;
    let d = diary.lock().unwrap().clone();
    assert!(!d.iter().any(|x| x.starts_with("Air:") && x != "Air:Level:0;"), "{d:?}");
    squeeze(&toy, 2).await;
    tokio::time::sleep(Duration::from_millis(250)).await;
    assert!(diary.lock().unwrap().iter().any(|x| x == "Air:Level:2;"), "{:?}", diary.lock().unwrap());
    let _ = devices.shutdown().await;
}

#[tokio::test(flavor = "multi_thread")]
async fn a_stop_in_the_middle_of_a_squeeze_lets_go_of_both() {
    let (_c, devices, toy, diary) = connect_as(MAX2).await;
    level(&toy, 0.6).await; squeeze(&toy, 3).await;
    tokio::time::sleep(Duration::from_millis(250)).await;
    toy.stop().await.unwrap();
    tokio::time::sleep(Duration::from_millis(250)).await;
    all_let_go(&diary);
    let _ = devices.shutdown().await;
}

#[tokio::test(flavor = "multi_thread")]
async fn closing_or_hanging_up_in_the_middle_of_a_squeeze_lets_go_of_both() {
    for button in [false, true] {
        let (_c, devices, toy, diary) = connect_as(MAX2).await;
        level(&toy, 0.6).await; squeeze(&toy, 1).await;
        tokio::time::sleep(Duration::from_millis(250)).await;
        let _ = toy.stop().await;
        if button { devices.disconnect_device(toy.index()).await.unwrap(); tokio::time::sleep(Duration::from_millis(200)).await; } else { devices.shutdown().await.unwrap(); }
        all_let_go(&diary);
    }
}

// ---- 1.179.0 (TODO 232): toys that vibrate and thrust
async fn thrust(toy: &ButtplugClientDevice, l: f64) {
    let plan = crate::toy::describe_features(toy);
    let movers = crate::toy::thrust_features(&plan, &crate::toy::plan_outputs(&plan).unwrap());
    for f in toy.outputs(OutputType::Oscillate).into_iter().filter(|f| movers.contains(&f.feature_index())) {
        f.run_output(&ClientDeviceOutputCommand::Oscillate(ClientDeviceCommandValue::Percent(l))).await.unwrap();
    }
}
#[tokio::test(flavor = "multi_thread")]
async fn a_firedragon_and_a_bucue_thrust_and_every_way_out_ends_both() {
    for model in [DRAGON, BUCUE] {
        for way in ["stop", "close", "button"] {
            let (_c, devices, toy, diary) = connect_as(model).await;
            let plan = crate::toy::plan_outputs(&crate::toy::describe_features(&toy)).unwrap();
            assert_eq!((plan.uses.as_str(), plan.unused.clone()), ("vibration", vec!["thrusting".to_string()]), "{}", model.0);
            level(&toy, 0.6).await;
            tokio::time::sleep(Duration::from_millis(250)).await;
            let last = |d: &Diary| d.lock().unwrap().iter().filter(|x| x.starts_with("thrust")).next_back().cloned().unwrap_or_default();
            assert_eq!(last(&diary), "thrust 0 vibe 153", "{}: the vibration alone never thrusts", model.0);
            thrust(&toy, 0.2).await;
            tokio::time::sleep(Duration::from_millis(250)).await;
            assert_eq!(last(&diary), "thrust 51 vibe 153", "{}: both at once", model.0);
            toy.stop().await.unwrap();
            match way { "close" => { devices.shutdown().await.unwrap(); } "button" => { devices.disconnect_device(toy.index()).await.unwrap(); } _ => {} }
            tokio::time::sleep(Duration::from_millis(300)).await;
            assert_eq!(last(&diary), "thrust 0 vibe 0", "{} {way}: {:?}", model.0, diary.lock().unwrap());
            if way == "stop" { let _ = devices.shutdown().await; }
        }
    }
}

/// 1.24.0: something that blocks the window's workers for seconds doesn't hold up the toy's own ones
#[test]
fn the_toys_workers_dont_wait_for_others() {
    let others = tokio::runtime::Builder::new_multi_thread().worker_threads(2).enable_all().build().unwrap();
    for _ in 0..8 { others.spawn(async { std::thread::sleep(Duration::from_millis(700)) }); }
    let (tx, rx) = std::sync::mpsc::channel();
    let t0 = std::time::Instant::now();
    crate::toy::spawn(async move {
        let mut iv = tokio::time::interval(Duration::from_millis(10));
        for _ in 0..20 { iv.tick().await; }
        let _ = tx.send(t0.elapsed());
    });
    assert!(rx.recv_timeout(Duration::from_secs(5)).unwrap() < Duration::from_millis(600));
    others.shutdown_background();
}

// ---- 1.90.0 (bug 88): the speed test said "answers in 0 ms, every hit gets through", whatever the toy did
/// a command is only queued, so its time says nothing; the battery question goes to the toy and back, so its time is real
#[tokio::test(flavor = "multi_thread")]
async fn only_the_battery_question_measures_the_toy() {
    let (_c, devices, toy, _d) = connect().await;
    let t = std::time::Instant::now();
    level(&toy, 0.5).await;
    let queued = t.elapsed();
    let t = std::time::Instant::now();
    assert_eq!(toy.battery().await.unwrap(), 78);
    let asked = t.elapsed();
    assert!(asked >= Duration::from_millis(60), "{asked:?}");
    assert!(queued < asked / 2, "queued {queued:?}, asked {asked:?}");
    let _ = devices.shutdown().await;
}

/// look only: how many on / off commands reach the toy when one goes out every `gap` ms (Buttplug collects for 75 ms)
/// cargo test --lib -- --ignored --nocapture how_many_hits_arrive
#[tokio::test(flavor = "multi_thread")]
#[ignore]
async fn how_many_hits_arrive() {
    for gap in [125u64, 100, 83, 75, 62, 50] {
        let (_c, devices, toy, diary) = connect().await;
        tokio::time::sleep(Duration::from_millis(200)).await;
        let before = diary.lock().unwrap().len();
        let mut tick = tokio::time::interval(Duration::from_millis(gap));
        for i in 0..40 { tick.tick().await; level(&toy, if i % 2 == 0 { 0.6 } else { 0.0 }).await; }
        tokio::time::sleep(Duration::from_millis(250)).await;
        let d = diary.lock().unwrap()[before..].to_vec();
        let mut bursts = 0; let mut on = false;
        for x in d.iter().filter(|x| x.starts_with("Vibrate")) { let now = x != "Vibrate:0;"; if now && !on { bursts += 1; } on = now; }
        println!("every {gap} ms: {} of 40 commands written, {bursts} of 20 hits apart", d.iter().filter(|x| x.starts_with("Vibrate")).count());
        let _ = devices.shutdown().await;
    }
}

/// 1.98.0 (TODO 89): the same through steamytoy's own sending. Square hits, half on and half off, `per_s` a second, for `secs`
/// → (hits asked, hits that arrive apart, commands a second, the shortest pause that arrived, how late the last "off" was)
#[derive(Debug)]
struct Felt { asked: usize, apart: usize, per_s: f64, pause: f64, brake: f64, late: f64 }
async fn hits_through(per_s: f64, lim: crate::engine::SendLimits, secs: f64) -> Felt {
    let (_c, devices, toy, diary) = connect().await;
    tokio::time::sleep(Duration::from_millis(300)).await;
    let (t0, period) = (std::time::Instant::now(), 1000.0 / per_s);
    let asked = (secs * per_s).round() as usize;
    let mut o = crate::engine::Out::default();
    let mut tick = tokio::time::interval(Duration::from_millis(10));
    loop {
        tick.tick().await;
        let el = t0.elapsed().as_secs_f64() * 1000.0;
        let on = el < asked as f64 * period && el.rem_euclid(period) < period / 2.0;
        if let Some(l) = crate::engine::next_vibe(&mut o, if on { 0.75 } else { 0.0 }, std::time::Instant::now(), &lim) { level(&toy, l).await; }
        if el > asked as f64 * period + 600.0 { break; }
    }
    let v = levels(&diary.lock().unwrap(), t0);
    let _ = devices.shutdown().await;
    let (mut apart, mut was, mut pause, mut off) = (0, 0, 1e9f64, None);
    for &(t, l) in &v { if l > 0 && was == 0 { apart += 1; if let Some(x) = off { pause = pause.min(t - x); } } if l == 0 { off = Some(t); } was = l; }
    let end = (asked as f64 - 0.5) * period;
    Felt { asked, apart, per_s: v.len() as f64 / secs, pause, brake: v.last().map_or(0.0, |x| x.0) - end, late: v.first().map_or(0.0, |x| x.0) }
}
/// cargo test --lib -- --ignored --nocapture hits_by_speed
#[tokio::test(flavor = "multi_thread")]
#[ignore]
async fn hits_by_speed() {
    use crate::engine::SendLimits;
    for (name, lim) in [("fast", SendLimits::FAST), ("safe", SendLimits::SAFE)] {
        for per_s in [2.0, 3.0, 4.0, 5.0, 6.0, 7.0, 8.0, 10.0] {
            let f = hits_through(per_s, lim, 6.0).await;
            println!("{name} {per_s:>4} a second: {:>2} of {:>2} hits apart, {:>4.1} commands a second, shortest pause {:>3.0} ms, the first one after {:>3.0} ms, the last off {:>4.0} ms after it was asked", f.apart, f.asked, f.per_s, f.pause, f.late, f.brake);
        }
    }
}

/// 1.100.1 (the user: "im pretty sure the hits are delayed"): a hit as Beat draws it, 10 ms up, reaches the toy at its full height with
/// the first command. Before, the toy got a piece of it first and the rest 75 ms later. The square hits above never showed that.
#[tokio::test(flavor = "multi_thread")]
async fn a_drawn_hit_arrives_at_full_height_at_once() {
    let line = crate::engine::Funscript::from_actions((0..8).flat_map(|i| { let t = 400.0 + i as f64 * 503.0; [(t - 10.0, 0.0), (t, 95.0), (t + 20.0, 95.0), (t + 40.0, 0.0)] }).collect());
    let (_c, devices, toy, diary) = connect().await;
    tokio::time::sleep(Duration::from_millis(300)).await;
    let (t0, mut o, mut st) = (std::time::Instant::now(), crate::engine::Out::default(), (0.0, 0.0, f64::NEG_INFINITY));
    let mut tick = tokio::time::interval(Duration::from_millis(10));
    loop {
        tick.tick().await;
        let t = t0.elapsed().as_secs_f64() * 1000.0; if t > 4300.0 { break; }
        let v = crate::engine::hit_hold(&mut st, line.hit_at(t) / 100.0, t, crate::engine::HIT_FALL_PUNCHY);
        if let Some(l) = crate::engine::next_vibe(&mut o, v, std::time::Instant::now(), &crate::engine::SendLimits::FAST) { level(&toy, l).await; }
    }
    let got = levels(&diary.lock().unwrap(), t0);
    let _ = devices.shutdown().await;
    for i in 0..8 {
        let t = 400.0 + i as f64 * 503.0;
        let first = got.iter().find(|x| x.0 > t - 40.0 && x.1 > 0).expect("a hit");
        assert!(first.1 >= 18 && first.0 < t + 100.0, "hit {i} at {t}: the toy got {} of 20 after {:.0} ms. All: {got:?}", first.1, first.0 - t);
    }
}

/// (1.151.2, "Play every dot") Hero's dots every `gap` ms in one shape, through steamytoy's sending to the made-up Gush
/// -> how many of 32 arrive apart, how many commands, the middle of the times between them
async fn dots_through(gap: f64, shape: u8, lim: crate::engine::SendLimits, crisp: bool) -> (usize, usize, f64) {
    let beats: Vec<f64> = (0..32).map(|i| 400.0 + i as f64 * gap).collect();
    let p = crate::autoscript::AutoParams { hero_shape: shape, hero_width: 90.0, ..Default::default() };
    let pts = crate::autoscript::hero_line(&beats, &p);
    line_through(pts, lim, crisp).await
}
/// the same for any line (1.207.0: a stretch of a Beat)
async fn line_through(mut pts: Vec<(f64, f64)>, lim: crate::engine::SendLimits, crisp: bool) -> (usize, usize, f64) {
    let end = pts.last().map_or(0.0, |x| x.0);
    if crisp { pts = crate::engine::hero_dots(&pts); }
    let line = crate::engine::Funscript::from_actions(pts);
    let (_c, devices, toy, diary) = connect().await;
    tokio::time::sleep(Duration::from_millis(300)).await;
    let (t0, mut o) = (std::time::Instant::now(), crate::engine::Out::default());
    let mut tick = tokio::time::interval(Duration::from_millis(10));
    // toy.rs command_worker's own waiting: the newest level goes out when the last one is long enough ago
    let (mut wait, mut out_at): (Option<f64>, Option<std::time::Instant>) = (None, None);
    let mut poll = tokio::time::interval(Duration::from_millis(4));
    loop {
        let (now, t) = (std::time::Instant::now(), t0.elapsed().as_secs_f64() * 1000.0); if t > end + 400.0 { break; }
        let l = if crate::engine::near_dots(&line.actions, t) { lim } else { crate::engine::SendLimits::FAST };
        tokio::select! {
            _ = tick.tick() => if let Some(l) = crate::engine::next_vibe(&mut o, line.pos_at(t) / 100.0, now, &l) { wait = Some(l); },
            _ = poll.tick() => {}
        }
        if wait.is_some() && out_at.is_none_or(|a| a.elapsed() >= l.gap - Duration::from_millis(5)) { out_at = Some(std::time::Instant::now()); level(&toy, wait.take().unwrap()).await; }
    }
    let got = levels(&diary.lock().unwrap(), t0); let _ = devices.shutdown().await;
    let (mut ups, mut low, mut last) = (vec![], 0i64, 0i64);
    for &(t, l) in &got { let l = l as i64; if l < last { low = l; } if l >= low + 6 && last <= low { ups.push(t); } if l > last { low = l; } last = l; }
    let mut g: Vec<f64> = ups.windows(2).map(|w| w[1] - w[0]).collect(); g.sort_by(f64::total_cmp);
    (ups.len(), got.len(), g.get(g.len() / 2).copied().unwrap_or(0.0))
}
/// (1.207.0, TODO 318) STEAMY_LINES=<json of a try>;…  STEAMY_AT=from,to (ms): how many hits of that stretch the toy gets apart
#[tokio::test(flavor = "multi_thread")]
#[ignore]
async fn a_stretch_arrives() {
    let (a, b) = std::env::var("STEAMY_AT").ok().and_then(|v| v.split_once(',').and_then(|(a, b)| Some((a.parse::<f64>().ok()?, b.parse::<f64>().ok()?)))).expect("STEAMY_AT");
    buttplug_server::device::set_quick_gap(crate::engine::DOTS_GAP_MS);
    for f in std::env::var("STEAMY_LINES").expect("STEAMY_LINES").split(';') {
        let v: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(f).unwrap()).unwrap();
        let pts: Vec<(f64, f64)> = serde_json::from_value::<Vec<(f64, f64)>>(v["pts"].clone()).unwrap().into_iter().filter(|x| x.0 >= a && x.0 <= b).map(|x| (x.0 - a + 400.0, x.1)).collect();
        for (w, lim, crisp) in [("as Beat was sent", crate::engine::SendLimits::FAST, false), ("as Hero's dots", crate::engine::SendLimits::DOTS, true)] {
            let r = line_through(pts.clone(), lim, crisp).await; println!("{f}: {w}: {} hits arrive, {} commands, {:.0} ms apart", r.0, r.1, r.2);
        }
    }
}
/// cargo test --lib -- --ignored --nocapture heros_fast_dots
#[tokio::test(flavor = "multi_thread")]
#[ignore]
async fn heros_fast_dots() {
    use crate::engine::SendLimits;
    let ms = Duration::from_millis;
    let mut set = tokio::task::JoinSet::new();
    let quick: u64 = std::env::var("STEAMY_GAP").ok().and_then(|x| x.parse().ok()).unwrap_or(crate::engine::DOTS_GAP_MS);
    buttplug_server::device::set_quick_gap(quick);
    let lim = SendLimits { gap: ms(quick), min_on: ms(quick), ..SendLimits::DOTS };
    for gap in [250.0, 170.0, 150.0, 140.0, 122.0, 110.0, 100.0] { for shape in 0..10u8 {
        set.spawn(async move { let r = dots_through(gap, shape, lim, true).await; (gap as i32, shape, format!("{gap:>4} ms {:<6} {:>2} of 32, {:>3} commands, {:>4.0} ms apart", crate::autoscript::HERO_SHAPES[shape as usize], r.0, r.1, r.2)) });
    } }
    let mut all = vec![]; while let Some(Ok(x)) = set.join_next().await { all.push(x); }
    all.sort(); for x in all { println!("{}", x.2); }
}
/// six hits a second are six hits (before 1.98.0: 12 of 36)
#[tokio::test(flavor = "multi_thread")]
async fn six_hits_a_second_all_arrive() {
    let f = hits_through(6.0, crate::engine::SendLimits::FAST, 3.0).await;
    assert!(f.apart >= f.asked - 1 && f.pause >= 50.0, "{f:?}");
}
/// a line that never rests: not more than the toy can take (at 20 commands a second Lovense toys fell seconds behind), off at
/// once when it ends, and a Stop in the middle of it is the last thing the toy hears
#[tokio::test(flavor = "multi_thread")]
async fn a_busy_line_doesnt_queue_up() {
    for stop in [false, true] {
        let (_c, devices, toy, diary) = connect().await;
        tokio::time::sleep(Duration::from_millis(300)).await;
        let (t0, mut o) = (std::time::Instant::now(), crate::engine::Out::default());
        let mut tick = tokio::time::interval(Duration::from_millis(10));
        for i in 0..300u32 {
            tick.tick().await;
            let v = 0.2 + 0.7 * ((i * 7919) % 101) as f64 / 101.0;
            if let Some(l) = crate::engine::next_vibe(&mut o, v, std::time::Instant::now(), &crate::engine::SendLimits::FAST) { level(&toy, l).await; }
        }
        let end = t0.elapsed().as_secs_f64() * 1000.0;
        if stop { toy.stop().await.unwrap(); }
        if let (false, Some(l)) = (stop, crate::engine::next_vibe(&mut o, 0.0, std::time::Instant::now() + Duration::from_millis(200), &crate::engine::SendLimits::FAST)) { level(&toy, l).await; }
        tokio::time::sleep(Duration::from_millis(600)).await;
        let v = levels(&diary.lock().unwrap(), t0);
        let _ = devices.shutdown().await;
        let rate = v.iter().filter(|x| x.0 <= end).count() as f64 / (end / 1000.0);
        println!("stop {stop}: {rate:.1} commands a second, off {:.0} ms after the end", v.last().unwrap().0 - end);
        assert!((8.0..=13.5).contains(&rate), "{rate} commands a second");
        // a write that's on its way (20 ms here) is waited for, nothing else
        let off = v.iter().find(|x| x.0 > end && x.1 == 0).expect("off").0 - end;
        assert!(off < if stop { 80.0 } else { 160.0 } && v.last().unwrap().1 == 0, "off after {off} ms, {v:?}");
        assert!(v.iter().filter(|x| x.0 > end && x.1 > 0).count() <= 1, "it ran on: {v:?}");
    }
}
/// two motors are told together, though each gets its own command
#[tokio::test(flavor = "multi_thread")]
async fn two_motors_get_their_level_together() {
    let (_c, devices, toy, diary) = connect_as(EDGE).await;
    assert_eq!(toy.outputs(OutputType::Vibrate).len(), 2, "{}", toy.name());
    tokio::time::sleep(Duration::from_millis(300)).await;
    let n = diary.lock().unwrap().len();
    level(&toy, 0.5).await;
    tokio::time::sleep(Duration::from_millis(300)).await;
    let d = diary.lock().unwrap().clone();
    let (t, at) = (&d.text[n..], &d.at[n..]);
    let both = t.iter().any(|x| x.matches("10").count() == 2) || (t.len() == 2 && at[1] - at[0] < Duration::from_millis(60));
    assert!(both, "{t:?}");
    let _ = devices.shutdown().await;
}

/// 1.100.2 (the user: "Now even the sync test is uneven. Some vibrations are shorter or longer than others"): the sync test's pulses, 130 ms
/// each, arrive with the same length and at the same moment every time. Without the fine clock they were 110 to 159 ms long.
#[tokio::test(flavor = "multi_thread")]
async fn every_sync_pulse_is_as_long_as_the_others() {
    crate::engine::fine_clock();
    let (_c, devices, toy, diary) = connect().await;
    tokio::time::sleep(Duration::from_millis(300)).await;
    let (t0, mut o) = (std::time::Instant::now(), crate::engine::Out::default());
    let mut tick = tokio::time::interval(Duration::from_millis(10));
    tick.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
    while t0.elapsed() < Duration::from_millis(6300) {
        tick.tick().await;
        let on = (t0.elapsed().as_secs_f64() * 1000.0).rem_euclid(600.0) < 130.0;
        if let Some(l) = crate::engine::next_vibe(&mut o, if on { 0.75 } else { 0.0 }, std::time::Instant::now(), &crate::engine::SendLimits::FAST) { level(&toy, l).await; }
    }
    let v = levels(&diary.lock().unwrap(), t0); let _ = devices.shutdown().await;
    let (mut on, mut got) = (None, vec![]);
    for &(t, l) in &v { if l > 0 { on = Some(t); } else if let Some(a) = on.take() { got.push((a.rem_euclid(600.0).round(), (t - a).round())); } }
    println!("(start after the beat, length) {got:?}");
    // (one may be off: the other tests run at the same time)
    let even = got.iter().filter(|x| (120.0..=140.0).contains(&x.1) && x.0 < 60.0).count();
    assert!(got.len() >= 10 && even + 1 >= got.len(), "{got:?}");
}

// ---- 1.172.0: Stop really stops a stroker (bug hunt F107)
async fn stroke(toy: &ButtplugClientDevice, pos: f64, ms: u32) {
    for f in toy.outputs(OutputType::HwPositionWithDuration) { f.run_output(&ClientDeviceOutputCommand::HwPositionWithDuration(ClientDeviceCommandValue::Percent(pos), ms)).await.unwrap(); }
}
const MS: fn(u64) -> tokio::time::Sleep = |ms| tokio::time::sleep(Duration::from_millis(ms));
/// everything it was told since `n`
fn since(diary: &Diary, n: usize) -> Vec<String> { diary.lock().unwrap().text[n..].to_vec() }

#[tokio::test(flavor = "multi_thread")]
async fn stop_halts_a_handy_in_the_middle_of_a_stroke() {
    let (_c, devices, toy, diary) = connect_as(HANDY).await;
    assert!(toy.name().contains("Handy 2 Pro"), "{}", toy.name());
    let n = diary.lock().unwrap().len();
    stroke(&toy, 0.9, 10_000).await;
    MS(400).await;
    toy.stop().await.unwrap();
    assert_eq!(since(&diary, n), ["move to 90 in 10000", "HALT"]);   // (written before Stop says "done")
    MS(300).await;
    assert_eq!(since(&diary, n).len(), 2, "something came after the stop: {:?}", since(&diary, n));
    // the same move again after a Stop isn't a repeat
    stroke(&toy, 0.9, 10_000).await;
    MS(300).await;
    assert_eq!(since(&diary, n), ["move to 90 in 10000", "HALT", "move to 90 in 10000"]);
    let _ = devices.shutdown().await;
    assert_eq!(since(&diary, n)[3..], ["HALT", "LINK CLOSED"]);
}
#[tokio::test(flavor = "multi_thread")]
async fn a_move_that_still_waits_never_goes_out_after_a_stop() {
    for model in [HANDY, LAUNCH] {
        let (_c, devices, toy, diary) = connect_as(model).await;
        MS(200).await;
        let n = diary.lock().unwrap().len();
        stroke(&toy, 0.9, 3_000).await;
        toy.stop().await.unwrap();
        MS(300).await;
        let d = since(&diary, n);
        assert_eq!(d, if model.0 == HANDY.0 { vec!["HALT"] } else { vec![] }, "{}", model.0);
        stroke(&toy, 0.9, 3_000).await;
        MS(300).await;
        assert_eq!(since(&diary, n).len(), d.len() + 1, "{}: the same move after the stop: {:?}", model.0, since(&diary, n));
        let _ = devices.shutdown().await;
    }
}
/// a vibrator hears exactly what it heard before 1.172.0
#[tokio::test(flavor = "multi_thread")]
async fn a_lovenses_stop_is_the_same_as_ever() {
    for (model, want) in [(GUSH, vec!["Vibrate:0;"]), (MAX2, vec!["Vibrate:0;", "Air:Level:0;"])] {
        let (_c, devices, toy, diary) = connect_as(model).await;
        level(&toy, 0.6).await;
        MS(300).await;
        let n = diary.lock().unwrap().len();
        level(&toy, 0.9).await;   // (still waiting when the stop comes)
        toy.stop().await.unwrap();
        MS(300).await;
        assert_eq!(since(&diary, n), want, "{}", model.0);
        let _ = devices.shutdown().await;
    }
}

// ---- 1.172.0: "done" only when it's true (bug hunt F104, F106)
#[tokio::test(flavor = "multi_thread")]
async fn a_stop_that_got_lost_is_never_called_done() {
    for model in [GUSH, HANDY] {
        let (_c, devices, toy, diary) = connect_as(model).await;
        if model.0 == GUSH.0 { level(&toy, 0.6).await; } else { stroke(&toy, 0.9, 10_000).await; }
        MS(300).await;
        let n = diary.lock().unwrap().len();
        diary.lock().unwrap().fail = 1;
        assert!(toy.stop().await.is_err(), "{}: the stop got lost and it said done", model.0);
        assert!(toy.stop().await.is_ok(), "{}", model.0);
        let off = if model.0 == GUSH.0 { "Vibrate:0;" } else { "HALT" };
        assert_eq!(since(&diary, n), [format!("LOST {off}"), off.into()]);
        let _ = devices.shutdown().await;
    }
}
/// one of the two commands of a Max 2's stop gets lost: the other one still goes out, and it isn't "done"
#[tokio::test(flavor = "multi_thread")]
async fn a_lost_command_doesnt_hold_up_the_rest_of_a_stop() {
    let (_c, devices, toy, diary) = connect_as(MAX2).await;
    level(&toy, 0.6).await; squeeze(&toy, 3).await;
    MS(300).await;
    let n = diary.lock().unwrap().len();
    diary.lock().unwrap().fail = 1;
    assert!(toy.stop().await.is_err());
    assert_eq!(since(&diary, n), ["LOST Vibrate:0;", "Air:Level:0;"]);
    let _ = devices.shutdown().await;
}
/// a "0" sent the normal way that got lost isn't remembered as sent
#[tokio::test(flavor = "multi_thread")]
async fn a_lost_level_can_be_sent_again() {
    let (_c, devices, toy, diary) = connect().await;
    level(&toy, 0.6).await;
    MS(300).await;
    let n = diary.lock().unwrap().len();
    diary.lock().unwrap().fail = 1;
    level(&toy, 0.0).await;
    MS(200).await;
    level(&toy, 0.0).await;
    MS(200).await;
    level(&toy, 0.0).await;   // (that one arrived: a repeat still isn't written)
    MS(200).await;
    assert_eq!(since(&diary, n), ["LOST Vibrate:0;", "Vibrate:0;"]);
    let _ = devices.shutdown().await;
}
/// a link that hangs: Stop says so in under a second, and closing still ends and lets go
#[tokio::test(flavor = "multi_thread")]
async fn a_link_that_hangs_holds_up_nobody() {
    let (_c, devices, toy, diary) = connect().await;
    level(&toy, 0.6).await;
    MS(300).await;
    diary.lock().unwrap().hang = true;
    let t = std::time::Instant::now();
    assert!(toy.stop().await.is_err());
    assert!(t.elapsed() < Duration::from_millis(950), "{:?}", t.elapsed());
    let t = std::time::Instant::now();
    crate::toy::halt_device(&toy).await;
    let halted = t.elapsed();
    tokio::time::timeout(Duration::from_millis(2500), devices.shutdown()).await.expect("letting go took too long").unwrap();
    println!("three stops {halted:?}, all of it {:?}", t.elapsed());
    assert!(t.elapsed() < Duration::from_secs(5), "{:?}", t.elapsed());
    assert_eq!(diary.lock().unwrap().text.last().map(String::as_str), Some("LINK CLOSED"));
}
/// the stop that was given up while the link hung still arrives when it's back, as the last thing
#[tokio::test(flavor = "multi_thread")]
async fn a_stop_waits_for_a_link_that_comes_back() {
    let (_c, devices, toy, diary) = connect().await;
    level(&toy, 0.6).await;
    MS(300).await;
    diary.lock().unwrap().hang = true;
    level(&toy, 0.9).await;
    MS(100).await;
    assert!(toy.stop().await.is_err());
    diary.lock().unwrap().hang = false;
    MS(300).await;
    assert_eq!(diary.lock().unwrap().text.last().map(String::as_str), Some("Vibrate:0;"), "{:?}", diary.lock().unwrap());
    let _ = devices.shutdown().await;
}
/// a toy that keeps itself awake sets that up with a stop while it connects: a lost one there is no reason to give up
#[tokio::test(flavor = "multi_thread")]
async fn a_lost_stop_while_connecting_doesnt_end_it() {
    let diary = Diary::default();
    diary.lock().unwrap().fail = 1;
    let (_c, devices, toy, diary) = connect_with(TAY, diary).await;
    let d = since(&diary, 0);
    assert!(d[0].starts_with("LOST"), "{d:?}");
    level(&toy, 0.5).await;
    MS(200).await;
    assert!(since(&diary, 0).iter().any(|x| x == "[161, 4, 10, 1]"), "{:?}", since(&diary, 0));
    let _ = devices.shutdown().await;
}

// ---- 1.172.0: one hiccup doesn't end the line to the toy (bug hunt F105)
#[tokio::test(flavor = "multi_thread")]
async fn a_lost_keepalive_doesnt_end_the_line() {
    let (_c, devices, toy, diary) = connect_as(TAY).await;
    level(&toy, 0.5).await;
    MS(300).await;
    diary.lock().unwrap().fail = 2;
    MS(500).await;
    assert_eq!(diary.lock().unwrap().fail, 0, "no keepalive went out, so this proves nothing");
    let n = diary.lock().unwrap().len();
    MS(400).await;
    assert!(since(&diary, n).contains(&"[161, 4, 10, 1]".to_string()), "the keepalive never came back: {:?}", since(&diary, n));
    level(&toy, 0.8).await;
    MS(200).await;
    assert!(since(&diary, n).contains(&"[161, 4, 16, 1]".to_string()), "{:?}", since(&diary, n));
    toy.stop().await.unwrap();
    assert_eq!(since(&diary, n).last().unwrap(), "[161, 4, 0, 1]");
    let _ = devices.shutdown().await;
}
/// the toy says more than fits into the line's memory: that's not a goodbye
#[tokio::test(flavor = "multi_thread")]
async fn a_toy_that_talks_too_much_isnt_gone() {
    let (_c, devices, toy, diary) = connect().await;
    diary.lock().unwrap().chatter = 300;
    level(&toy, 0.6).await;
    MS(300).await;
    let n = diary.lock().unwrap().len();
    level(&toy, 0.3).await;
    MS(200).await;
    toy.stop().await.unwrap();
    assert_eq!(since(&diary, n), ["Vibrate:6;", "Vibrate:0;"]);
    let _ = devices.shutdown().await;
}

// ---- 1.172.0: the part that talks to the toy crashes (bug 14)
#[tokio::test(flavor = "multi_thread")]
async fn a_crash_in_the_sending_part_stops_the_toy_and_it_runs_again() {
    let (_c, devices, toy, diary) = connect().await;
    // a small sending part like command_worker: it takes levels out of a mailbox; -1 crashes it, 0 is a Stop
    let (tx, rx) = tokio::sync::mpsc::unbounded_channel::<f64>();
    let (rx, told) = (Arc::new(tokio::sync::Mutex::new(rx)), Arc::new(Mutex::new(vec![])));
    let (t1, t2, told2, rx2) = (toy.clone(), toy.clone(), told.clone(), rx.clone());
    let keeper = tokio::spawn(crate::toy::keep_alive(
        move || { let (toy, rx) = (t1.clone(), rx2.clone()); async move {
            while let Some(v) = { let mut r = rx.lock().await; r.recv().await } {
                if v < 0.0 { panic!("a crash for a test"); }
                if v == 0.0 { toy.stop().await.unwrap(); } else { level(&toy, v).await; }
            }
        } },
        move |again| { let (toy, told) = (t2.clone(), told2.clone()); async move { let ok = crate::toy::halt_device(&toy).await; told.lock().unwrap().push((again, ok)); } },
    ));
    let send = |v: f64| { let _ = tx.send(v); };
    let n = diary.lock().unwrap().len();
    send(0.6); MS(200).await; send(-1.0); MS(400).await;
    assert_eq!(since(&diary, n), ["Vibrate:12;", "Vibrate:0;"], "a crash at 60 %: the toy gets its stop");
    send(0.3); MS(200).await; send(0.0); MS(200).await;
    assert_eq!(since(&diary, n)[2..], ["Vibrate:6;", "Vibrate:0;"], "the next level and the next Stop arrive");
    for _ in 0..3 { send(-1.0); MS(300).await; }
    assert_eq!(*told.lock().unwrap(), [(true, true), (true, true), (true, true), (false, true)], "the fourth crash in a minute: it stays off");
    assert!(keeper.is_finished());
    let _ = devices.shutdown().await;
}

/// 1.101.0: a REAL Gush, only with the user's OK in the chat and never in a normal run: the test clip twice (8 s), through Buttplug and
/// steamytoy's own sending, at 40 %. `cargo test --lib -- --ignored --nocapture a_real_gush_answers`
#[tokio::test(flavor = "multi_thread")]
#[ignore]
async fn a_real_gush_answers() {
    crate::engine::fine_clock();
    let (client, devices) = crate::toy::build_client(buttplug_server_hwmgr_btleplug::BtlePlugCommunicationManagerBuilder::default()).await.unwrap();
    client.start_scanning().await.unwrap();
    let mut toy = None;
    for _ in 0..60 { tokio::time::sleep(Duration::from_millis(500)).await; toy = client.devices().into_values().find(|d| d.name().contains("Gush")); if toy.is_some() { break; } }
    let _ = client.stop_scanning().await;
    let Some(toy) = toy else { println!("no Gush found"); let _ = devices.shutdown().await; return };
    tokio::time::sleep(Duration::from_millis(2500)).await;   // (the quick slots)
    println!("slots {:?} ms", crate::toy::echo::answers().slot_ms);
    let (t0, mut o) = (std::time::Instant::now(), crate::engine::Out::default());
    let mut tick = tokio::time::interval(Duration::from_millis(10));
    while t0.elapsed() < Duration::from_secs(8) {
        tick.tick().await;
        let on = crate::engine::clip_on(t0.elapsed().as_secs_f64() * 1000.0);
        if let Some(l) = crate::engine::next_vibe(&mut o, if on { 0.4 } else { 0.0 }, std::time::Instant::now(), &crate::engine::SendLimits::FAST) { let _ = tokio::time::timeout(Duration::from_millis(500), level(&toy, l)).await; }
    }
    for _ in 0..2 { let _ = tokio::time::timeout(Duration::from_secs(1), toy.stop()).await; }
    tokio::time::sleep(Duration::from_millis(400)).await;
    println!("{:?}", crate::toy::echo::answers());
    let _ = devices.shutdown().await;
}
