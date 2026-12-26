require("editors")

rex.bind("cmd+o", "open_editor")
rex.bind("alt+cmd+v", "open_editor", { editor = "vscode" })
rex.bind("alt+cmd+z", "open_editor", { editor = "zed" })
