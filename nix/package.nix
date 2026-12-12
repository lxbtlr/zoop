{
  lib,
  rustPlatform,
  fetchPnpmDeps,
  pnpmConfigHook,
  pnpm_10,
  nodejs,
  cargo-tauri,
  pkg-config,
  wrapGAppsHook3,
  webkitgtk_4_1,
  libsoup_3,
  glib-networking,
  openssl,
  dbus,
}:

let
  cargoToml = lib.importTOML ../src-tauri/Cargo.toml;
in
rustPlatform.buildRustPackage (finalAttrs: {
  pname = "zoop";
  inherit (cargoToml.package) version;

  src = lib.fileset.toSource {
    root = ../.;
    fileset = lib.fileset.difference ../. (
      lib.fileset.unions [
        ../flake.nix
        (lib.fileset.maybeMissing ../flake.lock)
        ../nix
        (lib.fileset.maybeMissing ../node_modules)
        (lib.fileset.maybeMissing ../dist)
        (lib.fileset.maybeMissing ../src-tauri/target)
      ]
    );
  };

  cargoRoot = "src-tauri";
  buildAndTestSubdir = finalAttrs.cargoRoot;
  cargoLock.lockFile = ../src-tauri/Cargo.lock;

  pnpmDeps = fetchPnpmDeps {
    inherit (finalAttrs) pname version src;
    pnpm = pnpm_10;
    fetcherVersion = 4;
    hash = "sha256-kX7NkjLpQ63t2VrjTu9DHKFWTBsRE14s3wH8idn7UDo=";
  };

  nativeBuildInputs = [
    cargo-tauri.hook
    pnpmConfigHook
    pnpm_10
    nodejs
    pkg-config
    wrapGAppsHook3
  ];

  buildInputs = [
    webkitgtk_4_1
    libsoup_3
    glib-networking
    openssl
    dbus
  ];

  meta = {
    description = "Alternative Zulip client";
    mainProgram = "zoop";
    platforms = lib.platforms.linux;
  };
})
