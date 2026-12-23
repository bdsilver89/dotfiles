---@type Native.SnippetDefinitions
local snippets = {
  bash = [[
#!/usr/bin/env bash

$0]],

  sh = [[
#!/bin/sh

$0]],

  strict = "set -euo pipefail$0",

  fn = [[
${1:name}() {
	$0
}]],

  ["if"] = [=[
if [[ ${1:condition} ]]; then
	$0
fi]=],

  ifelse = [=[
if [[ ${1:condition} ]]; then
	${2}
else
	$0
fi]=],

  ["for"] = [[
for ${1:item} in ${2:items}; do
	$0
done]],

  forargs = [[
for arg in "\$@"; do
	$0
done]],

  ["while"] = [=[
while [[ ${1:condition} ]]; do
	$0
done]=],

  case = [[
case ${1:expression} in
	${2:pattern})
		${3}
		;;
	*)
		$0
		;;
esac]],

  trap = "trap '${1:command}' ${2:EXIT}$0",
  export = "export ${1:NAME}=${2:value}$0",
  readonly = "readonly ${1:NAME}=${2:value}$0",
  var = '${1:name}="${2:value}"$0',
  cmdsub = '${1:name}="\\$(${2:command})"$0',

  exists = [=[
if command -v ${1:command} >/dev/null 2>&1; then
	$0
fi]=],

  isfile = [=[
if [[ -f "${1:path}" ]]; then
	$0
fi]=],

  isdir = [=[
if [[ -d "${1:path}" ]]; then
	$0
fi]=],

  printf = [[printf '%s\\n' "${1:message}"$0]],
  read = "read -r ${1:variable}$0",
  source = 'source "${1:file}"$0',
}

return snippets

