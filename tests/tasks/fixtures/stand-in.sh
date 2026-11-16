printf '%s\n' "${0##*/} $*" >> "$CALLS"
case ${0##*/} in
  curl)
    [ "${INSTALLS-1}" = 0 ] ||
      echo "mkdir -p \"\$HOME/.local/bin\" && cp '${0%/*}/git' \"\$HOME/.local/bin/mise\""
    ;;
  dd) [ -z "${INTERRUPT-}" ] || kill -INT 0 ;;
  date) echo $(($(grep -c '' "$CALLS") * ${TICK:-0})) ;;
  dpkg-query)
    [ "${LACKING-}" = build-essential ] && echo not-installed || echo installed
    ;;
  gh)
    case "$1 $2" in
      'api user') echo octocat ;;
      'auth setup-git')
        case $GH_AT in
          *[' $\']*) echo "!'$GH_AT' auth git-credential" > "$HOME/.helper" ;;
          *) echo "!$GH_AT auth git-credential" > "$HOME/.helper" ;;
        esac
        ;;
      'auth status') exit "${STATUS:-0}" ;;
      'release view') echo 1.3.0 ;;
      'repo view') exit "${READABLE:-0}" ;;
    esac
    ;;
  git)
    case $1 in
      -C) cat "$2/.git/origin" ;;
      clone) mkdir -p "$3/.git" && echo "$2" > "$3/.git/origin" ;;
      config) cat "$HOME/.helper" 2> /dev/null ;;
    esac
    ;;
  mise)
    case $1 in
      -C)
        [ "$3" != test ] || {
          command -v mise > /dev/null || exit 127
          [ "${TESTS:-0}" = 0 ] || echo 'FAILED tests/sources/gauges.py'
          exit "${TESTS:-0}"
        }
        [ "$3" != replay ] || {
          if [ -n "${FAILING-}" ]; then
            echo "Replay of $5 failed: $FAILING"
          elif [ -n "${HOLDER-}" ]; then
            echo "Replay of $5 passed every check"
          fi
          for port in 4173 4174; do
            [ -z "${HOLDER-}" ] ||
              echo "Port $port is taken by $HOLDER, so stop it and run the replay again"
          done
          exit "${REPLAYS:-0}"
        }
        ;;
      x) shift 3; [ "$1" = gh ] || { echo "$GH_AT"; exit; }; shift; exec gh "$@" ;;
    esac
    ;;
  uname) echo "${UNAME:-Linux}" ;;
  xcode-select) [ "${LACKING-}" != xcode ] ;;
esac
