---@type Native.SnippetDefinitions
local snippets = {
  main = [[
fn main() {
	$0
}]],

  fn = [[
fn ${1:name}(${2:args}) -> ${3:Type} {
	$0
}]],

  afn = [[
async fn ${1:name}(${2:args}) -> ${3:Type} {
	$0
}]],

  struct = [[
struct ${1:Name} {
	$0
}]],

  enum = [[
enum ${1:Name} {
	$0
}]],

  trait = [[
trait ${1:Name} {
	$0
}]],

  impl = [[
impl ${1:Type} {
	$0
}]],

  implt = [[
impl ${1:Trait} for ${2:Type} {
	$0
}]],

  derive = "#[derive(${1:Debug, Clone})]$0",

  ["use"] = "use ${1:path};$0",
  let = "let ${1:name} = ${2:value};$0",
  letm = "let mut ${1:name} = ${2:value};$0",
  const = "const ${1:NAME}: ${2:Type} = ${3:value};$0",

  ["if"] = [[
if ${1:condition} {
	$0
}]],

  iflet = [[
if let ${1:Some(value)} = ${2:expression} {
	$0
}]],

  letelse = [[
let ${1:Some(value)} = ${2:expression} else {
	$0
};]],

  ["for"] = [[
for ${1:item} in ${2:iterator} {
	$0
}]],

  ["while"] = [[
while ${1:condition} {
	$0
}]],

  match = [[
match ${1:expression} {
	${2:pattern} => ${3:expression},
	_ => $0,
}]],

  test = [[
#[test]
fn ${1:test_name}() {
	$0
}]],

  tests = [[
#[cfg(test)]
mod tests {
	use super::*;

	$0
}]],

  println = 'println!("${1:message}");$0',
  eprintln = 'eprintln!("${1:message}");$0',
  dbg = "dbg!(${1:expression});$0",
  assert = "assert!(${1:condition});$0",
  asserteq = "assert_eq!(${1:actual}, ${2:expected});$0",
  todo = 'todo!("${1:message}");$0',
  vec = "vec![${1:elements}]$0",
  result = "Result<${1:T}, ${2:E}>$0",
  option = "Option<${1:T}>$0",
}

return snippets

