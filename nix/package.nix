{
  lib,
  stdenv,
  rust,
  craneLib,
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

  cargoVendorDir = craneLib.vendorCargoDeps { cargoLock = ../src-tauri/Cargo.lock; };

  commonArgs = {
    inherit pname version cargoVendorDir;
    strictDeps = true;
    doCheck = false;

    # cargo-tauri.hook sets this so stdenv does the stripping.
    CARGO_PROFILE_RELEASE_STRIP = "false";

    # wrapGAppsHook3 is only needed for the app, but it adds to PKG_CONFIG_PATH,
    # which the -sys crates' build scripts watch.
    nativeBuildInputs = [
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
  };

  # The Rust dependencies, built on their own so they're only rebuilt when
  # Cargo.lock changes. The flags and environment have to match what
  # cargo-tauri.hook gives cargo, or cargo throws these away and compiles
  # everything again.
  cargoArtifacts = craneLib.buildDepsOnly (
    commonArgs
    // {
      src = craneLib.cleanCargoSource ../src-tauri;
      buildPhaseCargoCommand = ''
        ${rust.envVars.setEnv} cargo build --profile release --locked \
          --target ${rust.envVars.rustHostPlatformSpec} \
          --features tauri/custom-protocol
      '';
    }
  );
in
craneLib.mkCargoDerivation (
  commonArgs
  // {
    inherit src cargoArtifacts;
    cargoLock = ../src-tauri/Cargo.lock;
    doInstallCargoArtifacts = false;

    pnpmDeps = fetchPnpmDeps {
      inherit pname version src;
      pnpm = pnpm_10;
      fetcherVersion = 4;
      hash = "sha256-kX7NkjLpQ63t2VrjTu9DHKFWTBsRE14s3wH8idn7UDo=";
    };

    nativeBuildInputs = commonArgs.nativeBuildInputs ++ [
      cargo-tauri.hook
      pnpmConfigHook
      pnpm_10
      nodejs
    ];

    # Crane brings its own build and install phases; use the Tauri hook's.
    buildAndTestSubdir = "src-tauri";
    buildPhaseCargoCommand = "";
    buildPhase = "tauriBuildHook";
    installPhase = "tauriInstallHook";

    meta = {
      description = "Alternative Zulip client";
      mainProgram = "zoop";
      platforms = lib.platforms.linux;
    };
  }
)
