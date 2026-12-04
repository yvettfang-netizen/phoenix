#!/bin/bash
set -euo pipefail
umask 077

if [[ $# -lt 2 || ! $2 =~ ^[a-f0-9]{40}$ ]]; then
  printf 'Usage: %s RELEASE_ROOT COMMIT [-- APPLY_AND_CHECK ...]\n' "$0" >&2
  exit 2
fi
root=$(realpath -e -- "$1")
revision=$2
shift 2
if (( $# > 0 )); then
  [[ $1 == -- && $# -gt 1 ]] || exit 2
  shift
fi
target="versions/$revision"
current="$root/current"
[[ -d $root/$target && ! -L $root/versions && ! -L $root/$target ]]
exec 9> "$root/switch-release.lock"
flock -n 9

check_release() (
  cd -- "$root/$1"
  sha256sum --check --status --strict SHA256SUMS
  node --input-type=module -e '
    import {readFileSync} from "node:fs";
    const manifest = JSON.parse(readFileSync("release.json", "utf8"));
    if (manifest.format !== 1 || manifest.sourceCommit !== process.argv[1]) process.exitCode = 1;
  ' "${1#versions/}"
)

check_release "$target"
previous=''
if [[ -e $current || -L $current ]]; then
  [[ -L $current ]]
  previous=$(readlink -- "$current")
  [[ $previous =~ ^versions/[a-f0-9]{40}$ && -d $root/$previous && ! -L $root/$previous ]]
  check_release "$previous"
fi

scratch=$(mktemp -d "$root/.release-switch.XXXXXXXX")
trap 'rm -f -- "$scratch/next"; rmdir -- "$scratch"' EXIT
promote() {
  ln -s -- "$1" "$scratch/next"
  mv -T -- "$scratch/next" "$current"
}

promote "$target"
if (( $# > 0 )) && ! "$@" "$root" "$revision"; then
  if [[ -n $previous ]]; then
    promote "$previous"
    if "$@" "$root" "${previous#versions/}"; then
      printf 'Candidate failed health checks; restored %s.\n' "$previous" >&2
    else
      printf 'Restored %s; retry its service health checks immediately.\n' "$previous" >&2
    fi
  else
    [[ $(readlink -- "$current") == "$target" ]]
    rm -- "$current"
    printf 'First deployment failed health checks; removed the candidate pointer.\n' >&2
  fi
  exit 1
fi
printf 'Current %s. Previous %s.\n' "$target" "${previous:-none}"
