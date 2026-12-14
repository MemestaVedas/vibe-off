$env:PATH = "$PSScriptRoot\node_modules\.bin;$env:PATH"
$env:NODE_OPTIONS = "--experimental-strip-types --max-old-space-size=2048"
$env:UV_THREADPOOL_SIZE = "4"
$env:RAYON_NUM_THREADS = "4"
$env:CARGO_BUILD_JOBS = "3"

if (Get-Command sccache -ErrorAction SilentlyContinue) {
  $env:RUSTC_WRAPPER = "sccache"
}

if ($args.Count -eq 0) {
  vp exec tauri dev
} else {
  & vp @args
}
