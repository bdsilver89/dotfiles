// devkit: developer panels for the `developer` layout. One mod, one view per
// `props.view`, so every panel shares the helpers in lib/.
import { View, div } from "gpui-kit";
import { props } from "./lib/host.js";
import TabBar from "./views/tabbar.js";
import Status from "./views/status.js";
import Files from "./views/files.js";
import Changes from "./views/changes.js";
import Ci from "./views/ci.js";
import Slack from "./views/slack.js";
import Diff from "./views/diff.js";
import FileView from "./views/file.js";
import Setup from "./views/setup.js";
import Detail from "./views/detail.js";
import BoardPicker from "./views/boardpicker.js";
import Work from "./views/work.js";
import Start from "./views/start.js";
import NewIssue from "./views/newissue.js";
import Markdown from "./views/markdown.js";
import Goto from "./views/goto.js";
import Search from "./views/search.js";
import Keys from "./views/keys.js";
import Actions from "./views/actions.js";

const VIEWS = { tabbar: TabBar, status: Status, files: Files, changes: Changes, ci: Ci, slack: Slack, diff: Diff, file: FileView, setup: Setup, detail: Detail, boardpicker: BoardPicker, work: Work, start: Start, newissue: NewIssue, markdown: Markdown, goto: Goto, search: Search, keys: Keys, actions: Actions };

export default class Devkit extends View {
  init(_p, cx) {
    const p = props() ?? {};
    const V = VIEWS[p.view];
    this.impl = V ? new V() : null;
    this.impl?.init(p, cx);
  }

  render(cx) {
    return this.impl ? this.impl.render(cx) : div().p(12).child(`devkit: unknown view "${props()?.view}"`);
  }

  async close(cx) {
    await this.impl?.close?.(cx);
  }
}
