---@type Native.SnippetDefinitions
local snippets = {
  main = [[
def main():
	$0


if __name__ == "__main__":
	main()]],

  def = [[
def ${1:name}(${2:args}) -> ${3:None}:
	$0]],

  adef = [[
async def ${1:name}(${2:args}) -> ${3:None}:
	$0]],

  cls = [[
class ${1:Name}:
	$0]],

  init = [[
def __init__(self, ${1:args}) -> None:
	$0]],

  method = [[
def ${1:name}(self, ${2:args}) -> ${3:None}:
	$0]],

  dataclass = [[
@dataclass
class ${1:Name}:
	$0]],

  property = [[
@property
def ${1:name}(self) -> ${2:Type}:
	$0]],

  imp = "import ${1:module}$0",
  from = "from ${1:module} import ${2:name}$0",

  ["if"] = [[
if ${1:condition}:
	$0]],

  ifelse = [[
if ${1:condition}:
	${2}
else:
	$0]],

  ["for"] = [[
for ${1:item} in ${2:iterable}:
	$0]],

  fore = [[
for ${1:i}, ${2:item} in enumerate(${3:iterable}):
	$0]],

  ["while"] = [[
while ${1:condition}:
	$0]],

  with = [[
with ${1:expression} as ${2:resource}:
	$0]],

  try = [[
try:
	${1}
except ${2:Exception} as ${3:exc}:
	$0]],

  match = [[
match ${1:value}:
	case ${2:pattern}:
		$0]],

  test = [[
def test_${1:name}():
	$0]],

  print = "print(${1:value})$0",
  bp = "breakpoint()$0",
  doc = '"""${1:Description}."""$0',
}

return snippets
