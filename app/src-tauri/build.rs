fn main() {
  // (bug hunt D11, the user's yes 2026-12-22) the feedback picture key, which posts to a helper on this same PC, is part of our own
  // builds only. A build made with STEAMYTOY_PUBLIC_BUILD set (any value) has none of that code. Every other build keeps it,
  // so nothing changes for a normal build.
  println!("cargo:rerun-if-env-changed=STEAMYTOY_PUBLIC_BUILD");
  println!("cargo:rustc-check-cfg=cfg(feedback_desk)");
  if std::env::var_os("STEAMYTOY_PUBLIC_BUILD").is_none() { println!("cargo:rustc-cfg=feedback_desk"); }
  tauri_build::build()
}
