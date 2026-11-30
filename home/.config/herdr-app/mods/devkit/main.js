// devkit: developer panels for the `developer` layout. One mod, one view per
// `props.view`, so every panel shares the helpers in lib/.
import { View, div } from "gpui-kit";
import { props } from "./lib/host.js";
import TabBar from "./views/tabbar.js";
import Status from "./views/status.js";
import Files from "./views/files.js";
import Changes from "./views/changes.js";
import Prs from "./views/prs.js";
import Issues from "./views/issues.js";
import Ci from "./views/ci.js";
import Slack from "./views/slack.js";
import Diff from "./views/diff.js";
import FileView from "./views/file.js";
import Setup from "./views/setup.js";
import Detail from "./views/detail.js";
import Inbox from "./views/inbox.js";
import Board from "./views/board.js";
import BoardPicker from "./views/boardpicker.js";

const VIEWS = { tabbar: TabBar, status: Status, files: Files, changes: Changes, prs: Prs, issues: Issues, ci: Ci, slack: Slack, diff: Diff, file: FileView, setup: Setup, detail: Detail, inbox: Inbox, board: Board, boardpicker: BoardPicker };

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
