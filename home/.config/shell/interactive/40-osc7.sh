# Report the directory over SSH so the local terminal can open it in an editor.
if [ -n "${SSH_CONNECTION:-}" ]; then
    _osc7_pwd() {
        _osc7_status=$?
        _osc7_path=${PWD//\%/%25}
        printf '\033]7;file://%s%s\033\\' "${HOSTNAME:-${HOST:-}}" "${_osc7_path// /%20}"
        return $_osc7_status
    }
    if [ -n "${ZSH_VERSION:-}" ]; then
        precmd_functions+=(_osc7_pwd)
    elif [ -n "${BASH_VERSION:-}" ]; then
        PROMPT_COMMAND="${PROMPT_COMMAND:+$PROMPT_COMMAND; }_osc7_pwd"
    fi
fi
