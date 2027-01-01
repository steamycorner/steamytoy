//! 1.3.15 – a video's real frame rate for steamyedit's frame steps (user: "Fix them" – steamyedit showed 30 fps and
//! stepped 1/30 s on a 23.98 fps video, so a "frame" wasn't one of the video's frames).
//! MP4 / MOV / M4V: read straight from the file – the video track's time scale (mdhd) and its most common frame
//! duration (stts), no ffmpeg needed. Anything else: ffmpeg's report, when ffmpeg is there. Else None (steamyedit then
//! measures it while the video plays, as before).
use std::io::{Read, Seek, SeekFrom};
use std::path::Path;

/// The frame rate of the video at `path`, or None.
pub fn video_fps(path: &Path, ffmpeg: Option<&Path>) -> Option<f64> {
    let ext = path.extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase();
    let from_file = if matches!(ext.as_str(), "mp4" | "m4v" | "mov" | "3gp") { mp4_fps(path) } else { None };
    from_file.or_else(|| ffmpeg.and_then(|ff| crate::gpu::probe(ff, &path.to_string_lossy()).map(|p| p.3))).map(snap)
}

/// 23.98 → 24000/1001 and the like: the usual NTSC rates exactly, so frame steps don't drift
pub(crate) fn snap(f: f64) -> f64 {
    for exact in [24000.0 / 1001.0, 30000.0 / 1001.0, 60000.0 / 1001.0, 120000.0 / 1001.0] {
        if (f - exact).abs() < 0.02 { return exact; }
    }
    if (f - f.round()).abs() < 0.02 { f.round() } else { f }
}

/// (1.150.5; Beat too since 1.151.0, the user: "Make Beat sample at the video's actual fps too") the video's own frame rate, exactly:
/// from the file itself, else `told` (ffmpeg's report) put right. A file whose frames come unevenly: its average, from ffmpeg
pub fn own(video: &Path, told: f64) -> f64 {
    let fps = video_fps(video, None).filter(|f| (f / told.max(1.0) - 1.0).abs() < 0.02).unwrap_or_else(|| snap(told));
    if fps > 1.0 { fps } else { 30.0 }
}
/// the same rate for ffmpeg's `fps=`, or every `nth` frame of it: 23.976… as 24000/1001, so nothing drifts
pub fn rate(fps: f64, nth: usize) -> String {
    let ntsc = (fps * 1.001).round();
    if (ntsc * 1000.0 / 1001.0 - fps).abs() < 1e-6 { format!("{ntsc:.0}000/{}", 1001 * nth) } else { format!("{}", fps / nth as f64) }
}

/// box header at `pos` in a reader: (size incl. header, type, header length)
fn header<R: Read + Seek>(r: &mut R, pos: u64, end: u64) -> Option<(u64, [u8; 4], u64)> {
    if pos + 8 > end { return None; }
    r.seek(SeekFrom::Start(pos)).ok()?;
    let mut h = [0u8; 8]; r.read_exact(&mut h).ok()?;
    let mut size = u32::from_be_bytes([h[0], h[1], h[2], h[3]]) as u64;
    let kind = [h[4], h[5], h[6], h[7]];
    let mut hl = 8;
    if size == 1 { let mut b = [0u8; 8]; r.read_exact(&mut b).ok()?; size = u64::from_be_bytes(b); hl = 16; }
    else if size == 0 { size = end - pos; }
    // (bug hunt F21) a box may not reach past what it lies in: a broken size overflowed the position (a crash in a test build,
    // an endless loop in the shipped one)
    (size >= hl && pos.checked_add(size).is_some_and(|e| e <= end)).then_some((size, kind, hl))
}

fn mp4_fps(path: &Path) -> Option<f64> { moov_of(path).and_then(|m| moov_fps(&m)) }

/// How long the picture is (s) – MP4 / MOV; the sound can be a little longer or shorter (1.14.0, for clips that repeat)
pub fn video_len(path: &Path) -> Option<f64> {
    let moov = moov_of(path)?;
    children(&moov).into_iter().filter(|(k, _)| k == b"trak").find_map(|(_, trak)| {
        let mdia = child(trak, b"mdia")?;
        if child(mdia, b"hdlr")?.get(8..12) != Some(b"vide") { return None; }
        let mdhd = child(mdia, b"mdhd")?;
        let ts = if mdhd.first() == Some(&1) { u32_at(mdhd, 20)? } else { u32_at(mdhd, 12)? } as f64;
        let stts = child(child(child(mdia, b"minf")?, b"stbl")?, b"stts")?;
        let sum: f64 = (0..u32_at(stts, 4)? as usize).map_while(|k| Some(u32_at(stts, 8 + k * 8)? as f64 * u32_at(stts, 12 + k * 8)? as f64)).sum();
        (ts > 0.0 && sum > 0.0).then_some(sum / ts)
    })
}

fn moov_of(path: &Path) -> Option<Vec<u8>> {
    let mut f = std::fs::File::open(path).ok()?;
    let end = f.metadata().ok()?.len();
    // the moov box (at the start or the end of the file) – read it whole, it's small
    let mut pos = 0;
    while let Some((size, kind, hl)) = header(&mut f, pos, end) {
        if &kind == b"moov" {
            if size > 64 << 20 { return None; }
            let mut buf = vec![0u8; (size - hl) as usize];
            f.seek(SeekFrom::Start(pos + hl)).ok()?; f.read_exact(&mut buf).ok()?;
            return Some(buf);
        }
        pos += size;
    }
    None
}

/// the boxes directly inside `b`: (type, content)
fn children(b: &[u8]) -> Vec<([u8; 4], &[u8])> {
    let mut out = vec![]; let mut c = std::io::Cursor::new(b); let mut pos = 0u64; let end = b.len() as u64;
    while let Some((size, kind, hl)) = header(&mut c, pos, end) {
        if pos + size > end { break; }
        out.push((kind, &b[(pos + hl) as usize..(pos + size) as usize]));
        pos += size;
    }
    out
}
fn child<'a>(b: &'a [u8], kind: &[u8; 4]) -> Option<&'a [u8]> { children(b).into_iter().find(|(k, _)| k == kind).map(|(_, c)| c) }
fn u32_at(b: &[u8], i: usize) -> Option<u32> { b.get(i..i + 4).map(|s| u32::from_be_bytes([s[0], s[1], s[2], s[3]])) }

/// the first video track: time scale / its most common frame duration
pub fn moov_fps(moov: &[u8]) -> Option<f64> {
    for (kind, trak) in children(moov) {
        if &kind != b"trak" { continue; }
        let mdia = child(trak, b"mdia")?;
        let hdlr = child(mdia, b"hdlr")?;
        if hdlr.get(8..12) != Some(b"vide") { continue; }
        let mdhd = child(mdia, b"mdhd")?;
        let timescale = if mdhd.first() == Some(&1) { u32_at(mdhd, 20)? } else { u32_at(mdhd, 12)? } as f64;
        let stts = child(child(child(mdia, b"minf")?, b"stbl")?, b"stts")?;
        let n = u32_at(stts, 4)? as usize;
        // the frame duration most frames have
        let (mut best, mut best_count) = (0u32, 0u64);
        for k in 0..n.min(100_000) {
            let (count, delta) = (u32_at(stts, 8 + k * 8)?, u32_at(stts, 12 + k * 8)?);
            if delta > 0 && count as u64 > best_count { best = delta; best_count = count as u64; }
        }
        if best > 0 && timescale > 0.0 {
            let fps = timescale / best as f64;
            if (1.0..=480.0).contains(&fps) { return Some(fps); }
        }
    }
    None
}

#[cfg(test)]
mod tests {
    /// bug hunt F21: a box whose size is broken ends the reading, it doesn't overflow or loop
    #[test]
    fn a_broken_box_size_ends_the_reading() {
        let mut b = vec![0u8, 0, 0, 1, b'f', b'r', b'e', b'e']; b.extend_from_slice(&u64::MAX.to_be_bytes()); b.extend_from_slice(&[0u8; 16]);
        let mut c = std::io::Cursor::new(&b[..]);
        assert_eq!(super::header(&mut c, 0, b.len() as u64), None);
        assert!(super::children(&b).is_empty());
        let ok = [0u8, 0, 0, 12, b'f', b'r', b'e', b'e', 1, 2, 3, 4];
        assert_eq!(super::children(&ok).len(), 1);
    }
    fn bx(kind: &[u8; 4], body: &[u8]) -> Vec<u8> { let mut v = ((body.len() + 8) as u32).to_be_bytes().to_vec(); v.extend_from_slice(kind); v.extend_from_slice(body); v }
    fn trak(handler: &[u8; 4], timescale: u32, entries: &[(u32, u32)]) -> Vec<u8> {
        let mut mdhd = vec![0u8; 24]; mdhd[12..16].copy_from_slice(&timescale.to_be_bytes());
        let mut hdlr = vec![0u8; 24]; hdlr[8..12].copy_from_slice(handler);
        let mut stts = vec![0u8; 4]; stts.extend_from_slice(&(entries.len() as u32).to_be_bytes());
        for (c, d) in entries { stts.extend_from_slice(&c.to_be_bytes()); stts.extend_from_slice(&d.to_be_bytes()); }
        let stbl = bx(b"stbl", &bx(b"stts", &stts)); let minf = bx(b"minf", &stbl);
        let mdia = bx(b"mdia", &[bx(b"mdhd", &mdhd), bx(b"hdlr", &hdlr), minf].concat());
        bx(b"trak", &mdia)
    }
    #[test]
    fn reads_the_video_tracks_frame_rate() {
        // a sound track first (ignored), then the video: 24000 / 1001 = 23.976
        let moov = [trak(b"soun", 48000, &[(500, 1024)]), trak(b"vide", 24000, &[(4000, 1001), (1, 500)])].concat();
        let f = super::moov_fps(&moov).unwrap();
        assert!((f - 23.976).abs() < 0.001, "{f}");
        assert!((super::snap(23.98) - 24000.0 / 1001.0).abs() < 1e-9);
        assert_eq!(super::snap(29.999), 30.0);
        // 30 fps at time scale 15360 (a common ffmpeg one)
        assert_eq!(super::snap(super::moov_fps(&trak(b"vide", 15360, &[(900, 512)])).unwrap()), 30.0);
    }
    /// a real file: STEAMY_FPS_FILE=… cargo test real_file -- --ignored --nocapture
    #[test] #[ignore]
    fn real_file() {
        let p = std::env::var("STEAMY_FPS_FILE").unwrap();
        println!("fps = {:?}", super::video_fps(std::path::Path::new(&p), None));
    }
}
