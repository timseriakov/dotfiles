import type { ExtensionAPI, ExtensionContext } from "@oh-my-pi/pi-coding-agent";

export default function starshipMinimalEditor(pi: ExtensionAPI): void {
  type CompactMode = "smolscan" | "shake";
  const compact = (mode?: CompactMode) => async (ctx: ExtensionContext) => {
    if (!ctx.isIdle()) {
      if (ctx.hasUI) {
        ctx.ui.notify(
          "Wait for current turn to finish before compacting.",
          "info",
        );
      }
      return;
    }

    if (ctx.hasPendingMessages()) {
      if (ctx.hasUI) {
        ctx.ui.notify("Process queued messages before compacting.", "info");
      }
      return;
    }

    if (ctx.hasUI) {
      ctx.ui.notify("Compaction started", "info");
    }

    ctx.compact({
      ...(mode ? { mode } : {}),
      onComplete: () => {
        if (ctx.hasUI) {
          ctx.ui.notify("Compaction completed", "success");
        }
      },
      onError: (error) => {
        if (ctx.hasUI) {
          ctx.ui.notify(`Compaction failed: ${error.message}`, "error");
        }
      },
    });
  };

  pi.registerShortcut("ctrl+alt+k", {
    description: "Compact context with smolscan",
    handler: compact("smolscan"),
  });

  pi.registerShortcut("alt+k", {
    description: "Compact context with shake",
    handler: compact("shake"),
  });

  pi.registerShortcut("ctrl+b", {
    description: "Commit current changes",
    handler: async (ctx) => {
      if (!ctx.isIdle()) {
        if (ctx.hasUI)
          ctx.ui.notify(
            "Wait for current turn to finish before committing.",
            "info",
          );
        return;
      }

      if (ctx.hasPendingMessages()) {
        if (ctx.hasUI)
          ctx.ui.notify("Process queued messages before committing.", "info");
        return;
      }

      pi.sendUserMessage("commit");
    },
  });
}
