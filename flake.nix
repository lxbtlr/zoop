{
  description = "Zoop, an alternative Zulip client";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
    crane.url = "github:ipetkov/crane";
  };

  outputs =
    {
      self,
      nixpkgs,
      crane,
    }:
    let
      inherit (nixpkgs) lib;

      # The package builds on Linux only; the dev shell also works on macOS.
      linuxSystems = [
        "x86_64-linux"
        "aarch64-linux"
      ];
      allSystems = linuxSystems ++ [
        "x86_64-darwin"
        "aarch64-darwin"
      ];
      forSystems = systems: f: lib.genAttrs systems (system: f nixpkgs.legacyPackages.${system});

      # Libraries Tauri links against on Linux.
      linuxLibs =
        pkgs: with pkgs; [
          webkitgtk_4_1
          libsoup_3
          glib-networking
          openssl
          dbus
        ];
    in
    {
      overlays.default = final: _prev: {
        zoop = final.callPackage ./nix/package.nix { craneLib = crane.mkLib final; };
      };

      packages = forSystems linuxSystems (pkgs: {
        zoop = pkgs.callPackage ./nix/package.nix { craneLib = crane.mkLib pkgs; };
        default = self.packages.${pkgs.stdenv.hostPlatform.system}.zoop;
      });

      devShells = forSystems allSystems (pkgs: {
        default = pkgs.mkShell {
          packages =
            with pkgs;
            [
              nodejs
              pnpm_10
              cargo
              rustc
              rustfmt
              clippy
              rust-analyzer
              cargo-tauri
              pkg-config
            ]
            ++ lib.optionals stdenv.hostPlatform.isLinux (linuxLibs pkgs);

          RUST_SRC_PATH = "${pkgs.rustPlatform.rustLibSrc}";

          # Let WebKitGTK find GSettings schemas and the TLS module when the app
          # runs straight from `pnpm tauri dev` rather than a wrapped binary.
          shellHook = lib.optionalString pkgs.stdenv.hostPlatform.isLinux ''
            export XDG_DATA_DIRS="${pkgs.gsettings-desktop-schemas}/share/gsettings-schemas/${pkgs.gsettings-desktop-schemas.name}:${pkgs.gtk3}/share/gsettings-schemas/${pkgs.gtk3.name}''${XDG_DATA_DIRS:+:$XDG_DATA_DIRS}"
            export GIO_MODULE_DIR="${pkgs.glib-networking}/lib/gio/modules"
          '';
        };
      });

      formatter = forSystems allSystems (pkgs: pkgs.nixfmt);
    };
}
