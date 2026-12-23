---@type Native.SnippetDefinitions
local snippets = {
  main = [[
package main

func main() {
	$0
}]],

  pkg = "package ${1:name}$0",
  imp = 'import "${1:package}"$0',

  func = [[
func ${1:name}(${2:args}) ${3:Type} {
	$0
}]],

  method = [[
func (${1:r} ${2:Type}) ${3:name}(${4:args}) ${5:ReturnType} {
	$0
}]],

  struct = [[
type ${1:Name} struct {
	$0
}]],

  interface = [[
type ${1:Name} interface {
	$0
}]],

  ["if"] = [[
if ${1:condition} {
	$0
}]],

  iferr = [[
if err != nil {
	return ${1:err}
}$0]],

  fori = [[
for ${1:i} := 0; $1 < ${2:limit}; $1++ {
	$0
}]],

  forr = [[
for ${1:i}, ${2:value} := range ${3:collection} {
	$0
}]],

  switch = [[
switch ${1:value} {
case ${2:expression}:
	${3}
default:
	$0
}]],

  select = [[
select {
case ${1:expression}:
	$0
}]],

  goroutine = [[
go func() {
	$0
}()]],

  defer = [[
defer func() {
	$0
}()]],

  test = [[
func Test${1:Name}(t *testing.T) {
	$0
}]],

  bench = [[
func Benchmark${1:Name}(b *testing.B) {
	for b.Loop() {
		$0
	}
}]],

  printf = 'fmt.Printf("${1:format}", ${2:args})$0',
  println = "fmt.Println(${1:value})$0",
  errf = 'fmt.Errorf("${1:message}: %w", ${2:err})$0',
  ctx = "ctx context.Context$0",
  make = "make(${1:Type}, ${2:size})$0",
  chan = "make(chan ${1:Type}, ${2:capacity})$0",
}

return snippets

