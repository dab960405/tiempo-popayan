#!/usr/bin/env bash
# Instalación opcional, local al usuario y sin sudo.
set -euo pipefail
[[ "$(uname -s)" == Linux && "$(uname -m)" == x86_64 ]] || { echo "Solo Linux x86-64" >&2; exit 1; }
version=1.27.5
dest="$HOME/.local/go-$version"
if [[ ! -e "$dest" ]]; then
  mkdir -p "$HOME/.local"
  work="$(mktemp -d "$HOME/.local/go-setup.XXXXXXXX")"
  trap 'rm -rf -- "$work"' EXIT
  curl -fsSL --proto '=https' --proto-redir '=https' --retry 2 "https://go.dev/dl/go$version.linux-amd64.tar.gz" -o "$work/go.tgz"
  (cd "$work" && echo "174b28eaedab04ef98bf14ee72d24122d14f66fcde618c76028b61d9f88fff91  go.tgz" | sha256sum --check)
  tar -xzf "$work/go.tgz" -C "$work"
  mv -T "$work/go" "$dest"
fi
"$dest/bin/go" version
printf 'Activa Go en la terminal actual con\nexport PATH="$HOME/.local/go-%s/bin:$PATH"\n' "$version"
