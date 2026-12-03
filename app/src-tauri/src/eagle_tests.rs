//! Tests only (1.5.8): a made-up Eagle that answers like the real one, with a library of its own open. steamytoy may only put
//! something into Eagle (or its trash) when the open library is the one the video is in.
use super::*;

/// what it was asked, with the body
type Asked = std::sync::Arc<parking_lot::Mutex<Vec<String>>>;

/// A made-up Eagle with `open` as its open library. It puts added files into that library, like the real one.
async fn fake_eagle(open: String) -> Asked {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    let l = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    *FAKE_EAGLE.lock() = Some(format!("http://{}", l.local_addr().unwrap()));
    let asked = Asked::default();
    let a2 = asked.clone();
    tokio::spawn(async move {
        let mut items: Vec<Value> = vec![];
        while let Ok((mut c, _)) = l.accept().await {
            let (mut b, mut buf) = (Vec::new(), [0u8; 65536]);
            let (head, body) = loop {
                let n = c.read(&mut buf).await.unwrap_or(0);
                b.extend_from_slice(&buf[..n]);
                if let Some(p) = b.windows(4).position(|w| w == b"\r\n\r\n") {
                    let head = String::from_utf8_lossy(&b[..p]).into_owned();
                    let len = head.lines().find_map(|x| x.to_lowercase().strip_prefix("content-length:").map(|v| v.trim().parse::<usize>().unwrap())).unwrap_or(0);
                    if b.len() >= p + 4 + len { break (head, String::from_utf8_lossy(&b[p + 4..]).into_owned()); }
                }
                if n == 0 { break (String::new(), String::new()); }
            };
            let path = head.split(' ').nth(1).unwrap_or("").split('?').next().unwrap_or("").to_string();
            a2.lock().push(format!("{path} {body}"));
            let data = match path.as_str() {
                "/api/library/info" => serde_json::json!({ "library": { "path": open, "name": "x" } }),
                "/api/folder/create" => serde_json::json!({ "id": "NEWFOLDER" }),
                "/api/item/addFromPath" => {
                    let v: Value = serde_json::from_str(&body).unwrap();
                    let (id, name) = (format!("ADDED{}", items.len()), v["name"].as_str().unwrap().to_string());
                    let d = Path::new(&open).join("images").join(format!("{id}.info"));
                    std::fs::create_dir_all(&d).unwrap();
                    std::fs::copy(v["path"].as_str().unwrap(), d.join(format!("{name}.funscript"))).unwrap();
                    items.push(serde_json::json!({ "id": id, "name": name, "ext": "funscript", "btime": now_secs() as f64 * 1000.0 }));
                    Value::Null
                }
                "/api/item/list" if head.contains("RESTORED") => serde_json::json!([{ "id": "EDIT", "name": "eagle-test clip", "ext": "funscript" }]),
                "/api/item/list" => serde_json::json!(items),
                _ => Value::Null,
            };
            let out = serde_json::json!({ "status": "success", "data": data }).to_string();
            let _ = c.write_all(format!("HTTP/1.1 200 OK\r\ncontent-type: application/json\r\ncontent-length: {}\r\nconnection: close\r\n\r\n{out}", out.len()).as_bytes()).await;
        }
    });
    asked
}

fn made_up_library(dir: &Path, name: &str) -> PathBuf {
    let lib = dir.join(format!("{name}.library"));
    let v = lib.join("images").join("VIDEO.info");
    std::fs::create_dir_all(&v).unwrap();
    std::fs::write(lib.join("metadata.json"), r#"{"folders":[]}"#).unwrap();
    std::fs::write(v.join("metadata.json"), r#"{"id":"VIDEO","name":"eagle-test clip","ext":"mp4","folders":[]}"#).unwrap();
    std::fs::write(v.join("eagle-test clip.mp4"), b"video").unwrap();
    lib
}

#[tokio::test]
async fn with_another_library_open_eagle_is_left_alone() {
    let dir = std::env::temp_dir().join(format!("steamytoy-eagle-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    let (mine, other) = (made_up_library(&dir, "Mine"), made_up_library(&dir, "Other"));
    let db = Db::open(&dir).unwrap();
    let video = mine.join("images").join("VIDEO.info").join("eagle-test clip.mp4");
    let vs = video.to_string_lossy().into_owned();
    let acts = vec![(0.0, 0.0), (500.0, 90.0), (1000.0, 0.0)];
    let p = crate::autoscript::AutoParams { toy: "vibrate".into(), ..Default::default() };
    let (vref, extra) = (crate::autoscript::VideoRef { name: "eagle-test clip.mp4".into(), size: 5, length: 1.0 }, crate::autoscript::Extra::default());
    let save = || save_auto(&vs, "eagle-test clip", &acts, &p, None, &db, "", &vref, None, &extra);
    let count = |lib: &Path| std::fs::read_dir(lib.join("images")).unwrap().count();
    let wrote = |a: &Asked| a.lock().iter().filter(|x| !x.starts_with("/api/library/info") && !x.starts_with("/api/item/list")).cloned().collect::<Vec<_>>();
    // a script saved from steamyedit: one on its way into Eagle, one that's in there
    let tmp = dir.join("eagle-test clip.funscript");
    std::fs::write(&tmp, r#"{"actions":[],"metadata":{"steamyedit":true}}"#).unwrap();
    let inside = mine.join("images").join("EDIT.info");
    std::fs::create_dir_all(&inside).unwrap();
    let script = inside.join("eagle-test clip.funscript");
    std::fs::copy(&tmp, &script).unwrap();

    // ---- the other library is open
    let asked = fake_eagle(other.to_string_lossy().into_owned()).await;
    assert_eq!(eagle_now(&mine).await, EagleNow::Other("Other".into()));
    let (path, place) = save().await.unwrap();
    assert!(place.contains("another library") && Path::new(&path).starts_with(crate::autoscript::fallback_dir()), "{place} {path}");
    std::fs::remove_file(&path).unwrap();
    let e = save_edit_eagle(&vs, &tmp, "", &db).await.unwrap_err().to_string();
    assert!(e.contains("“Other”") && e.contains("“Mine”") && tmp.exists(), "{e}");
    assert!(!eagle_add_beside(&video, &tmp, "eagle-test clip x2").await);
    let e = delete_edited(&script, &dir.join("bin")).await.unwrap_err();
    assert!(e.contains("“Other”") && e.contains("“Mine”") && script.exists(), "{e}");
    assert!(wrote(&asked).is_empty(), "{:?}", wrote(&asked));
    assert_eq!((count(&mine), count(&other)), (2, 1));

    // ---- the right one is open, but its path is written differently (like a drive letter and the network path)
    let long = format!(r"\\?\{}", mine.display());
    assert!(!same_path(&long, &mine.to_string_lossy()));
    let asked = fake_eagle(long).await;
    assert_eq!(eagle_now(&mine).await, EagleNow::Here);
    let (path, place) = save().await.unwrap();
    assert!(place == "Eagle" && Path::new(&path).starts_with(&mine), "{place} {path}");
    assert!(eagle_add_beside(&video, &tmp, "eagle-test clip x2").await);
    assert_eq!(delete_edited(&script, &dir.join("bin")).await.unwrap(), "eagle");
    assert!(wrote(&asked).iter().any(|x| x.contains("moveToTrash") && x.contains("EDIT")), "{:?}", wrote(&asked));
    assert_eq!((count(&mine), count(&other)), (4, 1));

    // ---- Eagle is closed
    *FAKE_EAGLE.lock() = None;
    assert_eq!(eagle_now(&mine).await, EagleNow::Closed);
    assert!(save_edit_eagle(&vs, &tmp, "", &db).await.unwrap_err().to_string().contains("isn't running"));
    assert!(delete_edited(&script, &dir.join("bin")).await.unwrap_err().contains("Open Eagle first"));

    // ---- what was deleted above stays away, also when its metadata.json doesn't say so yet …
    std::fs::write(inside.join("metadata.json"), r#"{"id":"EDIT","name":"eagle-test clip","ext":"funscript","isDeleted":false}"#).unwrap();
    let there = || eagle_items_from_disk(&mine).unwrap().iter().any(|i| i.id == "EDIT" && !i.is_deleted);
    assert!(in_eagle_trash(&script) && !there());
    // … until Eagle lists it again (restored)
    fake_eagle(mine.to_string_lossy().into_owned()).await;
    gone().insert("EDIT".into(), now_secs() - 120);
    eagle_items("funscript").await.unwrap();
    assert!(!there(), "not in Eagle's list: still deleted");
    eagle_items("RESTORED").await.unwrap();
    assert!(!in_eagle_trash(&script) && there());
    *FAKE_EAGLE.lock() = None;
    let _ = std::fs::remove_dir_all(&dir);
}

/// a copy of a library is another library, even with the same name and the same contents
#[test]
fn a_copy_is_another_library() {
    let dir = std::env::temp_dir().join(format!("steamytoy-eagle-copy-{}", std::process::id()));
    let (a, b) = (made_up_library(&dir.join("1"), "Mine"), made_up_library(&dir.join("2"), "Mine"));
    let t = |p: &Path| p.to_string_lossy().into_owned();
    assert!(same_library(&t(&a), &t(&a).replace('\\', "/")) && !same_library(&t(&a), &t(&b)));
    assert!(!same_library(&t(&a), r"Q:\not\there.library"));
    let _ = std::fs::remove_dir_all(&dir);
}

/// By hand, with real paths: STEAMYTOY_A=<drive path> STEAMYTOY_B=<network path> cargo test two_ways -- --ignored --nocapture
#[test]
#[ignore]
fn two_ways_to_the_same_library() {
    let (a, b) = (std::env::var("STEAMYTOY_A").unwrap(), std::env::var("STEAMYTOY_B").unwrap());
    println!("same text: {} · same library: {}", same_path(&a, &b), same_library(&a, &b));
    assert!(same_library(&a, &b));
}
