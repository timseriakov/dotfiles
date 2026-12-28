import test from "node:test";
import assert from "node:assert/strict";
import { localClients } from "./tmux-clipboard.mjs";

test("tmux clipboard follows visible clients, not the pane launch environment", () => {
  const tree =
    "1 0 kitty\n2 1 login\n3 2 tmux\n4 0 sshd\n5 4 fish\n6 5 tmux\n7 0 alacritty\n8 7 tmux";
  const local = (clients) => localClients("@1", clients, tree);
  assert.ok(local("3 @1\n6 @2"));
  assert.ok(local("8 @1"));
  for (const clients of ["6 @1", "3 @1\n6 @1", "9 @1", "", "3 @2"])
    assert.equal(local(clients), false);
});
