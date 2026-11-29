import { test, expect } from "@playwright/test";
import { wordsFor } from "../../words.js";
import { dealRoles, fillPlayerNames, newGroup, setPlayerCount } from "./helpers.js";

for (const [count, imposters] of [
  [3, 1],
  [7, 2],
  [10, 3],
  [15, 3]
]) {
  test(`complete round and replay: ${count} players, ${imposters} imposters`, async ({ page }) => {
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto("/");
    await newGroup(page, count, imposters, ["Ada"]);
    const roles = await dealRoles(page, count);
    expect(roles.imposters).toHaveLength(imposters);
    await expect(page.locator("#play")).toBeVisible();
    await expect(page.locator("#play .topline .badge")).toHaveCount(0);
    await page.locator("#goToVoteBtn").click();
    await expect(page.locator("#showResultBtn")).toBeDisabled();
    if (count === 15) {
      const end = page.locator("#vote [data-end-round]");
      await expect(end).toBeInViewport({ ratio: 1 });
      await expect(page.locator("#voteProgress")).toBeInViewport({ ratio: 1 });
      await expect(page.locator("#showResultBtn")).toBeInViewport({ ratio: 1 });
      await page.locator("#votePlayers input").last().scrollIntoViewIfNeeded();
      await expect(end).toBeInViewport({ ratio: 1 });
      await expect(page.locator("#showResultBtn")).toBeInViewport({ ratio: 1 });
    }
    for (const index of roles.imposters)
      await page.locator("#votePlayers input").nth(index).check();
    await page.locator("#showResultBtn").click();
    await expect(page.locator("#resultTitle")).toHaveText("Spillerne vant!");
    await expect(page.locator("#result .topline .badge")).toHaveCount(0);
    await expect(page.locator("#resultWord")).toHaveText(new RegExp(roles.word, "i"));
    await page.locator("#samePlayersBtn").click();
    await expect(page.locator("#handoff")).toBeVisible();
    await expect(page.locator("#handoffName")).toHaveText("Ada");
    const nextRoles = await dealRoles(page, count);
    expect(nextRoles.word).not.toBe(roles.word);
    expect(errors).toEqual([]);
  });
}

test("the player stepper keeps the supported range and adjusts the imposter limit", async ({
  page
}) => {
  await page.goto("/");
  const players = page.locator("#playerCount");
  const imposters = page.locator("#imposterCount");
  await setPlayerCount(page, 3);
  await expect(page.locator("#fewerPlayersBtn")).toBeDisabled();
  await setPlayerCount(page, 10);
  await imposters.fill("3");
  await setPlayerCount(page, 12);
  await expect(players).toHaveText("12");
  await expect(imposters).toHaveValue("3");
  await setPlayerCount(page, 7);
  await expect(imposters).toHaveValue("2");
  await setPlayerCount(page, 15);
  await expect(page.locator("#morePlayersBtn")).toBeDisabled();
  await expect(page.locator("#nameInputs input")).toHaveCount(15);
});

test("rapid taps on plus still add two players", async ({ page }) => {
  await page.goto("/");
  const button = page.locator("#morePlayersBtn");
  const { x, y, width, height } = await button.boundingBox();
  await page.touchscreen.tap(x + width / 2, y + height / 2);
  await page.touchscreen.tap(x + width / 2, y + height / 2);
  await expect(page.locator("#playerCount")).toHaveText("6");
  await expect(page.locator("#nameInputs input")).toHaveCount(6);
});

test("a mixed round shows the drawn category, including after refresh", async ({ page }) => {
  const words = wordsFor("Blandet");
  await page.addInitScript(
    (draw) => {
      Math.random = () => draw;
    },
    (words.indexOf("Pizza") + 0.5) / words.length
  );
  await page.goto("/");
  await expect(page.locator("#categorySelect")).toHaveValue("Blandet");
  await fillPlayerNames(page);
  await page.locator("#startGameBtn").click();
  await page.locator("#confirmPlayerBtn").click();
  await page.locator("#toggleRevealBtn").click();
  await expect(page.locator("#secretBox strong")).toHaveText("Mat");
  await page.reload();
  await page.locator("#confirmPlayerBtn").click();
  await page.locator("#toggleRevealBtn").click();
  await expect(page.locator("#secretBox strong")).toHaveText("Mat");
});

test("the host can reach the end button from every active screen", async ({ page }) => {
  await page.goto("/");
  await newGroup(page, 3, 1, ["Ada"]);
  const dialog = page.locator("#endRoundDialog");
  const resume = dialog.getByRole("button", { name: "Fortsett å spille" });
  const end = (screen) => page.locator(`${screen} [data-end-round]`);
  await expect(end("#handoff")).toBeInViewport({ ratio: 1 });
  await end("#handoff").click();
  await expect(dialog).toBeVisible();
  await expect(resume).toBeFocused();
  await resume.click();
  await expect(page.locator("#handoffName")).toHaveText("Ada");

  await page.locator("#confirmPlayerBtn").click();
  await expect(end("#reveal")).toBeInViewport({ ratio: 1 });
  await expect(page.locator("#toggleRevealBtn")).toBeInViewport({ ratio: 1 });
  await page.locator("#toggleRevealBtn").click();
  await expect(page.locator("#secretBox .secret-word")).toBeVisible();
  await end("#reveal").click();
  await expect(dialog).toBeVisible();
  await expect(page.locator("#secretBox .secret-word")).toHaveCount(0);
  await resume.click();
  await expect(page.locator("#nextPlayerBtn")).toBeInViewport({ ratio: 1 });
  await page.locator("#nextPlayerBtn").click();
  await dealRoles(page, 2);
  await expect(end("#play")).toBeInViewport({ ratio: 1 });
  await expect(page.locator("#goToVoteBtn")).toBeInViewport({ ratio: 1 });
  await page.locator("#goToVoteBtn").click();
  await expect(end("#vote")).toBeInViewport({ ratio: 1 });
  await end("#vote").tap();
  await expect(dialog).toBeVisible();
  await page.locator("#confirmEndRoundBtn").click();
  await expect(page.locator("#setup")).toBeVisible();
  await expect(page.locator("#player-0")).toHaveValue("");
  await page.reload();
  await expect(page.locator("#setup")).toBeVisible();
  await expect(page.locator("#player-0")).toHaveValue("");
});

test("a round timer change survives reload and leaves the next round's standard intact", async ({
  page
}) => {
  await page.goto("/");
  await page.locator("#setup [data-settings]").click();
  await page.locator("#defaultTimerSelect").selectOption("180");
  await page.locator("#settingsDialog [data-close-dialog]").click();
  await newGroup(page, 3);
  const roles = await dealRoles(page, 3);
  const timer = page.locator("#timerSelect");
  await expect(timer).toHaveValue("180");
  await timer.selectOption("60");
  await page.addInitScript(() => {
    const saved = JSON.parse(sessionStorage.getItem("imposter_session"));
    if (!saved) return;
    saved.timer.remainingMs = 30_000;
    sessionStorage.setItem("imposter_session", JSON.stringify(saved));
  });
  await page.reload();
  await expect(timer).toHaveValue("60");
  await expect(page.locator("#timerDisplay")).toHaveText("00:30");
  await expect(page.locator("#timerStartBtn")).toHaveText("Fortsett");
  await page.locator("#goToVoteBtn").click();
  await page.locator("#votePlayers input").nth(roles.imposters[0]).check();
  await page.locator("#showResultBtn").click();
  await page.locator("#samePlayersBtn").click();
  await dealRoles(page, 3);
  await expect(timer).toHaveValue("180");
});

test("a second nearby finger tap cancels the browser gesture", async ({ page }) => {
  await page.goto("/");
  for (const selector of ["html", "#secretBox", "#settingsDialog", "#holdRevealBtn"]) {
    await expect(page.locator(selector)).toHaveCSS("touch-action", "manipulation");
  }
  const heading = await page.locator("#setupTitle").boundingBox();
  const scale = await page.evaluate(() => visualViewport.scale);
  const x = heading.x + heading.width / 2;
  const y = heading.y + heading.height / 2;
  await page.evaluate(() => {
    const cancellations = [];
    window.touchCancellations = cancellations;
    window.addEventListener("touchend", (event) => cancellations.push(event.defaultPrevented));
  });
  await page.touchscreen.tap(x, y);
  await page.touchscreen.tap(x, y);
  expect(await page.evaluate(() => window.touchCancellations)).toEqual([false, true]);
  expect(await page.evaluate(() => visualViewport.scale)).toBe(scale);
});

test("the touch guard leaves drags, pinches and separate taps alone", async ({ page }) => {
  await page.goto("/");
  const cancellations = await page.locator("#setupTitle").evaluate((target) => {
    const first = { identifier: 1, clientX: 20, clientY: 20 };
    const second = { identifier: 2, clientX: 90, clientY: 20 };
    const moved = { ...second, clientX: 140 };
    const dispatch = (type, touches, changedTouches = touches) => {
      const event = Object.assign(new Event(type, { bubbles: true, cancelable: true }), {
        touches,
        changedTouches
      });
      target.dispatchEvent(event);
      return event.defaultPrevented;
    };
    const tap = (touch) => {
      dispatch("touchstart", [touch]);
      return dispatch("touchend", [], [touch]);
    };

    const separate = [tap(first), tap(second)];
    dispatch("touchstart", [second]);
    const drag = dispatch("touchmove", [moved]);
    const dragEnd = dispatch("touchend", [], [second]);
    const afterDrag = tap(second);
    dispatch("touchstart", [second]);
    const pinch = dispatch("touchstart", [second, first], [first]);
    const pinchEnd = dispatch("touchend", [], [second, first]);
    return [...separate, drag, dragEnd, afterDrag, pinch, pinchEnd, tap(second)];
  });
  expect(cancellations).toEqual(Array(8).fill(false));
});

test("a repeated tap can hide an exposed role immediately", async ({ page }) => {
  await page.goto("/");
  await newGroup(page, 3);
  await page.locator("#confirmPlayerBtn").click();
  const toggle = page.locator("#toggleRevealBtn");
  await toggle.click();
  await expect(page.locator("#secretBox .secret-word")).toBeVisible();
  const secondTapWasCancelled = await toggle.evaluate((target) => {
    const touch = { identifier: 1, clientX: 20, clientY: 20 };
    const tap = () => {
      target.dispatchEvent(
        Object.assign(new Event("touchstart", { bubbles: true, cancelable: true }), {
          touches: [touch]
        })
      );
      return !target.dispatchEvent(
        Object.assign(new Event("touchend", { bubbles: true, cancelable: true }), {
          touches: [],
          changedTouches: [touch]
        })
      );
    };
    tap();
    return tap();
  });
  expect(secondTapWasCancelled).toBe(true);
  await expect(page.locator("#secretBox .secret-word")).toHaveCount(0);
});

test("settings and rules start at their headings after a mobile tap", async ({ page }) => {
  await page.goto("/");
  const top = page.locator("#setup .topline");
  await expect(top.getByRole("button", { name: "Innstillinger" })).toBeInViewport({ ratio: 1 });
  await expect(top.getByRole("button", { name: "Slik spiller dere" })).toBeInViewport({ ratio: 1 });
  await expect(top.locator(".badge")).toHaveCount(0);
  await page.locator("#setup [data-settings]").tap();
  await expect(page.locator("#settingsTitle")).toBeFocused();
  await expect(page.locator("#themeSelect")).toHaveValue("auto");
  await page.locator("#themeSelect").selectOption("dark");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.locator("#settingsDialog [data-close-dialog]").click();
  await page.locator("#setup [data-rules]").tap();
  await expect(page.locator("#rulesTitle")).toBeFocused();
  expect(await page.locator("#rulesDialog").evaluate((dialog) => dialog.scrollTop)).toBe(0);
});

test("draft names survive group size changes on the setup screen", async ({ page }) => {
  await page.goto("/");
  await page.locator("#player-0").fill("Åse");
  await page.locator("#player-3").fill("Bjørn");
  await setPlayerCount(page, 3);
  await expect(page.locator("#player-0")).toHaveValue("Åse");
  await expect(page.locator("#player-3")).toHaveCount(0);
  await setPlayerCount(page, 4);
  await expect(page.locator("#player-3")).toHaveValue("Bjørn");
});

test("setup requires a name for each player", async ({ page }) => {
  await page.goto("/");
  await setPlayerCount(page, 3);
  await fillPlayerNames(page, ["Ada", "  ", "Åse"]);
  const empty = page.locator("#player-1");
  await page.locator("#startGameBtn").click();
  await expect(page.locator("#setup")).toBeVisible();
  await expect(page.locator("#handoff")).toBeHidden();
  await expect(page.locator("#setupError")).toHaveText("Skriv inn navn på alle spillerne.");
  await expect(empty).toHaveAttribute("aria-invalid", "true");
  await expect(empty).toBeFocused();
  await empty.fill("Bjørn");
  await expect(page.locator("#setupError")).toBeHidden();
  await page.locator("#startGameBtn").click();
  await expect(page.locator("#handoffName")).toHaveText("Ada");
});

test("a fresh opening starts blank even with a previous round and legacy names", async ({
  page
}) => {
  await page.goto("/");
  await newGroup(page, 3, 1, ["Ada", "Bjørn", "Åse"]);
  await expect(page.locator("#handoffName")).toHaveText("Ada");
  expect(await page.evaluate(() => localStorage.getItem("imposter_players"))).toBeNull();
  await page.evaluate(() =>
    localStorage.setItem("imposter_players", JSON.stringify(["Ada", "Bjørn", "Åse"]))
  );
  await page.goto("/?fresh");
  await expect(page.locator("#setup")).toBeVisible();
  await expect(page.locator("#playerCount")).toHaveText("4");
  const fields = page.locator("#nameInputs input");
  await expect(fields).toHaveCount(4);
  expect(await fields.evaluateAll((inputs) => inputs.map((input) => input.value))).toEqual([
    "",
    "",
    "",
    ""
  ]);
  await expect(page.locator("#setup [type=submit]")).toHaveText("Start spill");
  expect(await page.evaluate(() => localStorage.getItem("imposter_players"))).toBeNull();
  expect(await page.evaluate(() => sessionStorage.getItem("imposter_session"))).toBeNull();
});

test("displayed text cannot be selected and names can still be edited", async ({ page }) => {
  await page.goto("/");
  await page.locator("#setupTitle").dblclick();
  expect(await page.evaluate(() => window.getSelection().toString())).toBe("");
  const field = page.locator("#player-0");
  const selectionStyle = await field.evaluate((input) => {
    const style = getComputedStyle(input);
    return style.getPropertyValue("user-select") || style.getPropertyValue("-webkit-user-select");
  });
  expect(selectionStyle).toBe("text");
  await field.fill("Ada");
  await field.selectText();
  await page.keyboard.insertText("Åse");
  await expect(field).toHaveValue("Åse");
});

test("duplicate names are rejected and HTML-looking names remain plain text", async ({ page }) => {
  await page.goto("/");
  await fillPlayerNames(page, ["Ada", "ada"]);
  await page.locator("#startGameBtn").click();
  await expect(page.locator("#setupError")).toContainText("ulike navn");
  const markup = '<b data-injected="yes">Ada</b>';
  await page.locator("#player-0").fill(markup);
  await page.locator("#player-1").fill("Bjørn");
  await page.locator("#startGameBtn").click();
  await expect(page.locator("#handoffName")).toHaveText(markup);
  await page.locator("#confirmPlayerBtn").click();
  await page.locator("#toggleRevealBtn").click();
  await expect(page.locator("#secretBox")).toContainText(markup);
  await expect(page.locator("[data-injected]")).toHaveCount(0);
});

test("hold can be repeated; focus and app loss always hide the secret", async ({ page }) => {
  await page.goto("/");
  await newGroup(page);
  await page.locator("#confirmPlayerBtn").click();
  await expect(page.locator("#nextPlayerBtn")).toBeHidden();
  const hold = page.locator("#holdRevealBtn");
  await hold.focus();
  await page.keyboard.down("Enter");
  await expect(page.locator("#secretBox .secret-word")).toBeVisible();
  await page.keyboard.press("Tab");
  await page.keyboard.up("Enter");
  await expect(page.locator("#secretBox .secret-word")).toHaveCount(0);
  await expect(page.locator("#nextPlayerBtn")).toBeVisible();
  for (let i = 0; i < 2; i++) {
    await hold.focus();
    await page.keyboard.down("Space");
    await expect(page.locator("#secretBox .secret-word")).toBeVisible();
    await page.keyboard.up("Space");
    await expect(page.locator("#secretBox .secret-word")).toHaveCount(0);
  }
  await page.locator("#toggleRevealBtn").click();
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await expect(page.locator("#secretBox .secret-word")).toHaveCount(0);
  await page.locator("#toggleRevealBtn").click();
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(page.locator("#secretBox .secret-word")).toHaveCount(0);
});

test("pointer hold hides on release and timed reveal expires", async ({ page }) => {
  await page.clock.install();
  await page.goto("/");
  await newGroup(page);
  await page.locator("#confirmPlayerBtn").click();
  const hold = page.locator("#holdRevealBtn");
  await hold.scrollIntoViewIfNeeded();
  const box = await hold.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await expect(page.locator("#secretBox .secret-word")).toBeVisible();
  await page.mouse.up();
  await expect(page.locator("#secretBox .secret-word")).toHaveCount(0);
  await page.locator("#toggleRevealBtn").click();
  await page.clock.fastForward(8000);
  await expect(page.locator("#secretBox .secret-word")).toHaveCount(0);
});

test("both roles have identical styling and long names and words stay inside mobile width", async ({
  page
}) => {
  await page.addInitScript(() => {
    let first = true;
    Math.random = () => {
      if (first) {
        first = false;
        return 0.31;
      }
      return 0;
    };
  });
  await page.goto("/");
  await newGroup(page, 4, 1, ["ÆØÅ".repeat(13)]);
  const styles = [];
  for (let i = 0; i < 4; i++) {
    await page.locator("#confirmPlayerBtn").click();
    await page.locator("#toggleRevealBtn").click();
    if (i === 0) {
      await expect(page.locator("#secretBox .secret-word")).toHaveText("Datamaskin");
      expect(
        await page
          .locator("#secretBox .secret-word")
          .evaluate((el) => el.clientHeight < parseFloat(getComputedStyle(el).lineHeight) * 1.5)
      ).toBe(true);
    }
    styles.push(
      await page.locator("#reveal").evaluate((el) => ({
        background: getComputedStyle(el).backgroundColor,
        cardBackground: getComputedStyle(document.getElementById("secretBox")).backgroundColor,
        cardHeight: document.getElementById("secretBox").offsetHeight
      }))
    );
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true
    );
    const contrast = await page.locator("#secretBox strong").evaluate((el) => ({
      text: getComputedStyle(el).color,
      bg: getComputedStyle(el.parentElement.parentElement).backgroundColor
    }));
    expect(contrast.text).not.toBe(contrast.bg);
    await page.locator("#toggleRevealBtn").click();
    await page.locator("#nextPlayerBtn").click();
  }
  expect(styles.every((style) => JSON.stringify(style) === JSON.stringify(styles[0]))).toBe(true);
});

test("refresh preserves the round but never reopens a secret", async ({ page }) => {
  await page.goto("/");
  await newGroup(page, 7, 2, ["Åse"]);
  await page.locator("#confirmPlayerBtn").click();
  await page.locator("#toggleRevealBtn").click();
  const firstSecret = await page.locator("#secretBox .secret-word").textContent();
  await page.evaluate(() => {
    for (const key of ["imposter_category", "imposter_imposter_count"])
      localStorage.removeItem(key);
  });
  await page.reload();
  await expect(page.locator("#handoffName")).toHaveText("Åse");
  await expect(page.locator("#playerCount")).toHaveText("7");
  await expect(page.locator("#imposterCount")).toHaveValue("2");
  await expect(page.locator("#categorySelect")).toHaveValue("Ting");
  await expect(page.locator("#secretBox .secret-word")).toHaveCount(0);
  await page.locator("#confirmPlayerBtn").click();
  await page.locator("#toggleRevealBtn").click();
  await expect(page.locator("#secretBox .secret-word")).toHaveText(firstSecret);
});

test("wall clock timer catches up after background time and stays paused", async ({ page }) => {
  await page.clock.install();
  await page.goto("/");
  await newGroup(page);
  await dealRoles(page);
  await page.locator("#timerStartBtn").click();
  await page.clock.fastForward(90_000);
  await expect(page.locator("#timerDisplay")).toHaveText("00:30");
  await page.locator("#timerStartBtn").click();
  await page.clock.fastForward(300_000);
  await expect(page.locator("#timerDisplay")).toHaveText("00:30");
  await page.locator("#timerStartBtn").click();
  await page.clock.fastForward(30_000);
  await expect(page.locator("#timerDisplay")).toHaveText("00:00");
  await expect(page.locator("#timerStartBtn")).toHaveText("Start på nytt");
  await page.locator("#timerSelect").selectOption("0");
  await expect(page.locator("#timerStartBtn")).toBeDisabled();
});

test("the result lets players edit their names after a resumed vote", async ({ page }) => {
  await page.goto("/");
  await newGroup(page, 7, 2, ["Ada"]);
  const roles = await dealRoles(page, 7);
  await page.locator("#goToVoteBtn").click();
  await page.locator("#votePlayers input").nth(roles.imposters[0]).check();
  await page.reload();
  await expect(page.locator("#voteProgress")).toHaveText("1 av 2 valgt");
  await expect(page.locator("#votePlayers input").nth(roles.imposters[0])).toBeChecked();
  await expect(page.locator("#showResultBtn")).toBeDisabled();
  await page.locator("#votePlayers input").nth(roles.imposters[1]).check();
  await page.locator("#showResultBtn").click();
  await page.getByRole("button", { name: "Endre spillere" }).click();
  await expect(page.locator("#playerCount")).toHaveText("7");
  await expect(page.locator("#player-0")).toHaveValue("");
  await expect(page.locator("#player-6")).toHaveValue("");
  await fillPlayerNames(page, ["Åse"]);
  await page.locator("#startGameBtn").click();
  await expect(page.locator("#handoffName")).toHaveText("Åse");
});

test("blocked storage still allows a full game", async ({ page }) => {
  await page.addInitScript(() => {
    for (const name of ["localStorage", "sessionStorage"])
      Object.defineProperty(window, name, {
        get() {
          throw new DOMException("Blocked", "SecurityError");
        }
      });
  });
  await page.goto("/");
  await newGroup(page);
  const roles = await dealRoles(page);
  await page.locator("#goToVoteBtn").click();
  await page.locator("#votePlayers input").nth(roles.imposters[0]).check();
  await page.locator("#showResultBtn").click();
  await expect(page.locator("#resultTitle")).toHaveText("Spillerne vant!");
});

test("incorrect accusation awards imposters the win, with votes adjustable before confirmation", async ({
  page
}) => {
  await page.goto("/");
  await newGroup(page, 7, 2);
  const roles = await dealRoles(page, 7);
  await page.locator("#goToVoteBtn").click();
  const innocent = Array.from({ length: 7 }, (_, i) => i).find((i) => !roles.imposters.includes(i));
  await page.locator("#votePlayers input").nth(roles.imposters[0]).check();
  await page.locator("#votePlayers input").nth(innocent).check();
  await expect(page.locator("#showResultBtn")).toBeEnabled();
  await page.locator("#votePlayers input").nth(innocent).uncheck();
  await expect(page.locator("#showResultBtn")).toBeDisabled();
  await page.locator("#votePlayers input").nth(innocent).check();
  await page.locator("#showResultBtn").click();
  await expect(page.locator("#resultTitle")).toHaveText("Impostorene vant!");
});

test("settings persist when the app opens with a blank group", async ({ page }) => {
  await page.goto("/");
  await page.locator("#setup [data-settings]").click();
  await page.locator("#themeSelect").selectOption("dark");
  await page.locator("#defaultTimerSelect").selectOption("60");
  await page.locator("#settingsDialog [data-close-dialog]").click();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await newGroup(page, 3, 1, ["Ada", "Bjørn", "Åse"]);
  await dealRoles(page, 3);
  await expect(page.locator("#timerDisplay")).toHaveText("01:00");
  await page.goto("/?reopen");
  await expect(page.locator("#setup")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator("#playerCount")).toHaveText("4");
  await expect(page.locator("#player-0")).toHaveValue("");
});
