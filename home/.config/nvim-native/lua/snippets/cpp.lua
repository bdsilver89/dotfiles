---@type Native.SnippetDefinitions
local snippets = {
  main = [[
int main(int argc, char* argv[]) {
	$0
	return 0;
}]],

  inc = "#include <${1:header}>$0",
  incl = '#include "${1:header}"$0',

  guard = [[
#ifndef ${1:HEADER_HPP}
#define $1

$0

#endif // $1]],

  ns = [[
namespace ${1:name} {

$0

} // namespace $1]],

  cls = [[
class ${1:Name} {
public:
	$0

private:
};]],

  struct = [[
struct ${1:Name} {
	$0
};]],

  fn = [[
${1:void} ${2:name}(${3:args}) {
	$0
}]],

  tpl = "template <typename ${1:T}>$0",

  lambda = [[
[${1:capture}](${2:args}) {
	$0
}]],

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
for (std::size_t ${1:i} = 0; $1 < ${2:size}; ++$1) {
	$0
}]],

  forr = [[
for (const auto& ${1:item} : ${2:container}) {
	$0
}]],

  ["while"] = [[
while (${1:condition}) {
	$0
}]],

  try = [[
try {
	${1}
} catch (const ${2:std::exception}& ${3:e}) {
	$0
}]],

  cout = "std::cout << ${1:message} << '\\n';$0",
  cerr = "std::cerr << ${1:message} << '\\n';$0",
  uniq = "std::make_unique<${1:Type}>(${2:args})$0",
  shared = "std::make_shared<${1:Type}>(${2:args})$0",
}

return snippets

