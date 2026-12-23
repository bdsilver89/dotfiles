---@type Native.SnippetDefinitions
local snippets = {
  imp = 'import { ${1:name} } from "${2:module}";$0',
  impd = 'import ${1:name} from "${2:module}";$0',

  interface = [[
interface ${1:Name} {
	$0
}]],

  type = "type ${1:Name} = ${2:Type};$0",

  enum = [[
enum ${1:Name} {
	$0
}]],

  cls = [[
class ${1:Name} {
	constructor(${2:args}) {
		$0
	}
}]],

  fn = [[
function ${1:name}(${2:args}): ${3:void} {
	$0
}]],

  afn = [[
async function ${1:name}(${2:args}): Promise<${3:void}> {
	$0
}]],

  arrow = [[
const ${1:name} = (${2:args}): ${3:void} => {
	$0
};]],

  aarrow = [[
const ${1:name} = async (${2:args}): Promise<${3:void}> => {
	$0
};]],

  const = "const ${1:name} = ${2:value};$0",
  let = "let ${1:name} = ${2:value};$0",

  ["if"] = [[
if (${1:condition}) {
	$0
}]],

  ifelse = [[
if (${1:condition}) {
	${2}
} else {
	$0
}]],

  fori = [[
for (let ${1:i} = 0; $1 < ${2:limit}; $1++) {
	$0
}]],

  forof = [[
for (const ${1:item} of ${2:items}) {
	$0
}]],

  forin = [[
for (const ${1:key} in ${2:object}) {
	$0
}]],

  ["while"] = [[
while (${1:condition}) {
	$0
}]],

  try = [[
try {
	${1}
} catch (${2:error}) {
	$0
}]],

  log = "console.log(${1:value});$0",
  err = "console.error(${1:error});$0",
  warn = "console.warn(${1:message});$0",

  describe = [[
describe("${1:description}", () => {
	$0
});]],

  test = [[
test("${1:description}", () => {
	$0
});]],

  expect = "expect(${1:actual}).toBe(${2:expected});$0",
}

return snippets

