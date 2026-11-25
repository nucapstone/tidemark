printf '%s\n' "${0##*/} $*" >> "$CALLS"
[ -z "${FAILS-}" ] || case "${0##*/} $*" in
  *"$FAILS"*) exit "${STATUS:-1}" ;;
esac
case ${0##*/} in
  curl)
    for written; do :; done
    case $* in
      *tidemark.fyi/mise\ *)
        printf '%s\n' \
          'test -f "$MISE_INSTALL_PATH" || {' \
          '  mkdir -p "${MISE_INSTALL_PATH%/*}"' \
          "  cp '${0%/*}/mise' \"\$MISE_INSTALL_PATH\"" \
          '  [ "${MISE_QUIET-}" = 1 ] || echo "mise: installed successfully to $MISE_INSTALL_PATH" >&2' \
          '}' \
          'exec -a "$0" "$MISE_INSTALL_PATH" "$@"' > "$written"
        ;;
      *) : > "$written" ;;
    esac
    ;;
  mise)
    case $1 in
      --version) echo '2026.11.12 macos-arm64 (2026-11-21)' ;;
      -q)
        printf '%s\n' "MISE_GLOBAL_CONFIG_FILE=$MISE_GLOBAL_CONFIG_FILE" \
          "TIDEMARK_START=$TIDEMARK_START" >> "$CALLS"
        [ -z "${HOLD-}" ] || { echo held; read -r _ <> "$HOLD"; }
        ;;
    esac
    ;;
esac
