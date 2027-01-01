//! 1.24.0 – a picture of steamytoy's own window on the clipboard (Ctrl + D, censor.js covers everything first). Windows draws
//! the window once more for it, so nothing that lies in front of it and nothing of the desktop is in the picture.
#[cfg(windows)]
pub fn to_clipboard(h: isize, at: (i32, i32), size: (i32, i32), outer: (i32, i32)) -> Result<(), String> {
    let (dib, file) = grab(h, at, size, outer)?;
    // (a test run leaves the user's clipboard alone)
    if let (Some(_), Some(f)) = (crate::store::profile(), std::env::var_os("STEAMYTOY_SHOT")) { return std::fs::write(f, &file).map_err(|e| e.to_string()); }
    put(&[(8, &dib), (png_format(), &file)])   // 8 = CF_DIB
}

/// (1.39.1) the window's picture as a PNG file's bytes – for the feedback key
#[cfg(windows)]
pub fn png(h: isize, at: (i32, i32), size: (i32, i32), outer: (i32, i32)) -> Result<Vec<u8>, String> { grab(h, at, size, outer).map(|g| g.1) }

/// the window's picture: (the clipboard's DIB, a PNG)
#[cfg(windows)]
fn grab(h: isize, at: (i32, i32), size: (i32, i32), outer: (i32, i32)) -> Result<(Vec<u8>, Vec<u8>), String> {
    use windows_sys::Win32::Graphics::Gdi::*;
    use windows_sys::Win32::Storage::Xps::PrintWindow;
    let (w, hh) = outer;
    if w < 8 || hh < 8 || size.0 < 8 || size.1 < 8 { return Err("the window is too small".into()); }
    let head = |w: i32, h: i32| BITMAPINFOHEADER {
        biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32, biWidth: w, biHeight: h, biPlanes: 1, biBitCount: 32, biCompression: BI_RGB,
        biSizeImage: (w * h.abs() * 4) as u32, biXPelsPerMeter: 0, biYPelsPerMeter: 0, biClrUsed: 0, biClrImportant: 0,
    };
    let mut px = vec![0u8; (w * hh * 4) as usize];
    // SAFETY: plain GDI calls, everything that's made is let go of again; `px` is as large as the header says
    let ok = unsafe {
        let screen = GetDC(std::ptr::null_mut());
        let dc = CreateCompatibleDC(screen);
        let bmp = CreateCompatibleBitmap(screen, w, hh);
        let old = SelectObject(dc, bmp as _);
        let a = PrintWindow(h as _, dc, 2);   // PW_RENDERFULLCONTENT: the page and the video too
        if a != 0 { mouse(h, dc); }
        SelectObject(dc, old);
        let mut bi = BITMAPINFO { bmiHeader: head(w, -hh), bmiColors: [RGBQUAD { rgbBlue: 0, rgbGreen: 0, rgbRed: 0, rgbReserved: 0 }] };
        let n = GetDIBits(dc, bmp, 0, hh as u32, px.as_mut_ptr() as _, &mut bi, DIB_RGB_COLORS);
        DeleteObject(bmp as _);
        DeleteDC(dc);
        ReleaseDC(std::ptr::null_mut(), screen);
        a != 0 && n == hh
    };
    if !ok { return Err("Windows didn't give a picture of the window".into()); }
    let (pic, pw, ph) = cut(&px, w as usize, hh as usize, (at.0.max(0) as usize, at.1.max(0) as usize), (size.0 as usize, size.1 as usize));
    if pic.chunks_exact(4).all(|p| p == &pic[..4]) { return Err("the picture came out empty".into()); }
    // the usual format (bottom row first) and a PNG beside it
    let h = head(pw as i32, ph as i32);
    // SAFETY: the header is plain numbers
    let mut dib = unsafe { std::slice::from_raw_parts(&h as *const _ as *const u8, std::mem::size_of::<BITMAPINFOHEADER>()) }.to_vec();
    for y in (0..ph).rev() { dib.extend_from_slice(&pic[y * pw * 4..(y + 1) * pw * 4]); }
    let mut file = vec![];
    {
        let rgb: Vec<u8> = pic.chunks_exact(4).flat_map(|p| [p[2], p[1], p[0]]).collect();
        let mut e = png::Encoder::new(&mut file, pw as u32, ph as u32);
        e.set_color(png::ColorType::Rgb);
        e.set_depth(png::BitDepth::Eight);
        e.write_header().and_then(|mut w| w.write_image_data(&rgb)).map_err(|e| e.to_string())?;
    }
    Ok((dib, file))
}

/// 1.66.5 (the user: "The mouse should be visible on screenshots. do it now."): Windows leaves the pointer out of a window's picture,
/// so it's drawn in afterwards – the one on screen now (an arrow, a hand …), at its place over the window, when it's over it
#[cfg(windows)]
unsafe fn mouse(h: isize, dc: windows_sys::Win32::Graphics::Gdi::HDC) { unsafe {
    use windows_sys::Win32::Foundation::RECT;
    use windows_sys::Win32::Graphics::Gdi::DeleteObject;
    use windows_sys::Win32::UI::WindowsAndMessaging::*;
    let mut ci: CURSORINFO = std::mem::zeroed(); ci.cbSize = std::mem::size_of::<CURSORINFO>() as u32;
    if GetCursorInfo(&mut ci) == 0 || ci.flags & CURSOR_SHOWING == 0 || ci.hCursor.is_null() { return; }
    let mut r: RECT = std::mem::zeroed();
    if GetWindowRect(h as _, &mut r) == 0 { return; }
    let (x, y) = (ci.ptScreenPos.x - r.left, ci.ptScreenPos.y - r.top);
    if x < 0 || y < 0 || x >= r.right - r.left || y >= r.bottom - r.top { return; }
    let mut ii: ICONINFO = std::mem::zeroed();
    let (hx, hy) = if GetIconInfo(ci.hCursor, &mut ii) != 0 {
        if !ii.hbmMask.is_null() { DeleteObject(ii.hbmMask as _); }
        if !ii.hbmColor.is_null() { DeleteObject(ii.hbmColor as _); }
        (ii.xHotspot as i32, ii.yHotspot as i32)
    } else { (0, 0) };
    DrawIconEx(dc, x - hx, y - hy, ci.hCursor, 0, 0, 0, std::ptr::null_mut(), DI_NORMAL);
}}

/// the part of a BGRA picture (the page, without Windows' frame around it), see-through nowhere
fn cut(px: &[u8], w: usize, h: usize, at: (usize, usize), size: (usize, usize)) -> (Vec<u8>, usize, usize) {
    let (x0, y0) = (at.0.min(w - 1), at.1.min(h - 1));
    let (pw, ph) = (size.0.min(w - x0), size.1.min(h - y0));
    let mut o = Vec::with_capacity(pw * ph * 4);
    for y in y0..y0 + ph { o.extend_from_slice(&px[(y * w + x0) * 4..(y * w + x0 + pw) * 4]); }
    for p in o.chunks_exact_mut(4) { p[3] = 255; }
    (o, pw, ph)
}

#[cfg(windows)]
fn png_format() -> u32 {
    let n: Vec<u16> = "PNG\0".encode_utf16().collect();
    // SAFETY: a name that ends with 0
    unsafe { windows_sys::Win32::System::DataExchange::RegisterClipboardFormatW(n.as_ptr()) }
}

#[cfg(windows)]
fn put(list: &[(u32, &[u8])]) -> Result<(), String> {
    use windows_sys::Win32::Foundation::GlobalFree;
    use windows_sys::Win32::System::{DataExchange::*, Memory::*};
    // SAFETY: the clipboard is closed on every way out; a block it took belongs to Windows, the others are freed
    unsafe {
        let mut open = false;
        for _ in 0..20 {
            if OpenClipboard(std::ptr::null_mut()) != 0 { open = true; break; }
            std::thread::sleep(std::time::Duration::from_millis(25));
        }
        if !open { return Err("another program is using the clipboard, try again".into()); }
        EmptyClipboard();
        let mut n = 0;
        for (f, d) in list {
            if *f == 0 { continue; }
            let m = GlobalAlloc(GMEM_MOVEABLE, d.len());
            if m.is_null() { continue; }
            let p = GlobalLock(m) as *mut u8;
            if p.is_null() { GlobalFree(m); continue; }
            std::ptr::copy_nonoverlapping(d.as_ptr(), p, d.len());
            GlobalUnlock(m);
            if SetClipboardData(*f, m as _).is_null() { GlobalFree(m); } else { n += 1; }
        }
        CloseClipboard();
        if n == 0 { return Err("Windows didn't take the picture".into()); }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    #[test]
    fn only_the_page_is_cut_out() {
        let (w, h) = (6, 4);
        let px: Vec<u8> = (0..w * h).flat_map(|i| [i as u8, 0, 0, 0]).collect();
        let (o, pw, ph) = super::cut(&px, w, h, (1, 1), (4, 2));
        assert_eq!((pw, ph, o.len()), (4, 2, 32));
        assert_eq!((o[0], o[3], o[16]), (7, 255, 13));
        let (_, pw, ph) = super::cut(&px, w, h, (4, 3), (9, 9));
        assert_eq!((pw, ph), (2, 1));
    }
}
