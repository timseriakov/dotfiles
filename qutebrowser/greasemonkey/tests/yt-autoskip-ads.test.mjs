import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT_PATH = path.resolve(__dirname, "..", "yt-autoskip-ads.user.js");
const SCRIPT_SOURCE = await fs.readFile(SCRIPT_PATH, "utf8");

function createPage({
  paused = false,
  duration = 6,
  hasSkipButton = false,
} = {}) {
  const dom = new JSDOM(
    `<!doctype html><html><head></head><body>
      <div id="movie_player" class="ad-showing">
        <div id="ytd-player"><video class="html5-main-video" src="blob:https://www.youtube.com/ad"></video></div>
        ${hasSkipButton ? '<button class="ytp-skip-ad-button">Skip</button>' : ""}
      </div>
    </body></html>`,
    {
      url: "https://www.youtube.com/watch?v=test",
      runScripts: "dangerously",
      pretendToBeVisual: true,
    },
  );
  const { window } = dom;
  const timers = [];
  window.setInterval = () => 1;
  window.clearInterval = () => {};
  window.setTimeout = (callback) => {
    timers.push(callback);
    return timers.length;
  };

  const video = window.document.querySelector("video");
  const currentTimeSets = [];
  let currentTime = 0;
  let clicked = 0;
  const legacyCalls = [];

  Object.defineProperty(video, "paused", { value: paused, configurable: true });
  Object.defineProperty(video, "duration", {
    value: duration,
    configurable: true,
  });
  Object.defineProperty(video, "currentTime", {
    get: () => currentTime,
    set: (value) => {
      currentTime = value;
      currentTimeSets.push(value);
    },
    configurable: true,
  });

  const player = window.document.querySelector("#ytd-player");
  player.loadVideoWithPlayerVars = (...args) =>
    legacyCalls.push(["with", args]);
  player.loadVideoByPlayerVars = (...args) => legacyCalls.push(["by", args]);

  const skipButton = window.document.querySelector(".ytp-skip-ad-button");
  if (skipButton) {
    skipButton.getClientRects = () => [{}];
    skipButton.addEventListener("click", () => {
      clicked += 1;
    });
  }

  window.eval(SCRIPT_SOURCE);
  return {
    dom,
    window,
    video,
    timers,
    currentTimeSets,
    legacyCalls,
    clicked: () => clicked,
  };
}

test("fast-forwards a playing ad without reloading the player", () => {
  const page = createPage();
  try {
    assert.deepEqual(page.currentTimeSets, [6]);
    assert.equal(page.video.muted, true);
    assert.deepEqual(page.legacyCalls, []);
  } finally {
    page.dom.window.close();
  }
});

test("does not touch a paused ad video", () => {
  const page = createPage({ paused: true });
  try {
    assert.deepEqual(page.currentTimeSets, []);
    assert.equal(page.video.muted, false);
  } finally {
    page.dom.window.close();
  }
});

test("clicks a visible native skip button before seeking", () => {
  const page = createPage({ hasSkipButton: true });
  try {
    assert.equal(page.clicked(), 1);
    assert.deepEqual(page.currentTimeSets, []);
    assert.deepEqual(page.legacyCalls, []);
  } finally {
    page.dom.window.close();
  }
});

test("restores audio after the ad finishes", () => {
  const page = createPage();
  try {
    assert.equal(page.video.muted, true);
    page.window.document
      .querySelector(".ad-showing")
      .classList.remove("ad-showing");
    for (const callback of page.timers) callback();
    assert.equal(page.video.muted, false);
  } finally {
    page.dom.window.close();
  }
});
