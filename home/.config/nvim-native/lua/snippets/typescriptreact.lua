---@type Native.SnippetDefinitions
local snippets = {
  component = [[
export function ${1:Name}() {
	return (
		<div>
			$0
		</div>
	);
}]],

  componentp = [[
interface ${1:Name}Props {
	${2}
}

export function $1(props: $1Props) {
	return (
		<div>
			$0
		</div>
	);
}]],

  props = [[
interface ${1:Name}Props {
	$0
}]],

  hook = [[
export function use${1:Name}() {
	$0
}]],

  state = [[
const [${1:value}, ${2:setValue}] = useState<${3:Type}>(${4:initialValue});$0]],

  effect = [[
useEffect(() => {
	${1}
}, [${2}]);$0]],

  memo = [[
const ${1:value} = useMemo(() => {
	${2}
}, [${3}]);$0]],

  callback = [[
const ${1:name} = useCallback(() => {
	${2}
}, [${3}]);$0]],

  ref = "const ${1:ref} = useRef<${2:Type}>(null);$0",

  context = "const ${1:value} = useContext(${2:Context});$0",

  jsx = "<${1:div}>$0</$1>",
  fragment = "<>$0</>",

  onclick = "onClick={() => ${1:handler}()}$0",

  renderlist = [[
{${1:items}.map((${2:item}) => (
	<${3:div} key={$2.id}>
		$0
	</$3>
))}]],

  renderif = [[
{${1:condition} && (
	$0
)}]],
}

return vim.tbl_extend(
  "force",
  require("snippets.typescript"),
  snippets
)

