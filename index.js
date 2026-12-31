// Tavern Stack: rules that keep the replies complete for the card in use, and a floating panel, as one SillyTavern extension.
// It uses SillyTavern's own extension context only (SillyTavern.getContext()), not the Tavern Helper scripts.
import { createActions } from "./actions.js";
import { fill, h } from "./dom.js";
import { RULES, neededRules, normalizeSettings } from "./rules.js";
import { mountSchemaRepair } from "./schema.js";
import { mountTail } from "./tail.js";

const MODULE = "tavern_stack";
// SillyTavern's own numbers (extension_prompt_types.IN_CHAT and extension_prompt_roles.USER); the extension context does not export them.
// The rules are user messages because some presets and APIs move every system message to the top, where the model forgets them.
const IN_CHAT = 1;
const USER = 1;
const context = () => SillyTavern.getContext();
const settings = () => context().extensionSettings[MODULE];
const save = () => context().saveSettingsDebounced();
let tail = null;
let actions = null;

let needed = [];
async function readCard() {
    const { groupId, characters, characterId, loadWorldInfo, extensionSettings } = context();
    const world = groupId ? null : characters?.[characterId]?.data?.extensions?.world;
    return world ? { book: await loadWorldInfo(world), mvuMode: extensionSettings.mvu_settings?.更新方式 } : null;
}

// SillyTavern waits for the listeners of GENERATION_STARTED, so the prompts are in place before the request is built. An empty text removes
// an extension prompt. Depth 0 is after the last message.
async function apply() {
    const id = context().characterId;
    const card = await readCard().catch((error) => (console.warn("[Tavern Stack] world book not read", error), null));
    if (context().characterId !== id) return; // the change of character runs its own apply
    needed = neededRules(card);
    // After a tool call SillyTavern asks again for the same reply, so asking for its parts there makes a preset that writes through a tool never stop.
    const continues = Boolean(context().chat.at(-1)?.extra?.tool_invocations);
    for (const rule of RULES) {
        const text = !continues && needed.includes(rule) && settings().rules[rule.id] ? rule.text : "";
        context().setExtensionPrompt(`${MODULE}:${rule.id}`, text, IN_CHAT, 0, false, USER);
    }
    if (panel) drawPanel();
}

const check = (label, checked, set) => h("label", { class: "ts-check" }, h("input", { type: "checkbox", checked, onchange: (e) => (set(e.target.checked), save()) }), h("span", {}, label));

// The way back to the ball when it is switched off.
function mountSettings() {
    const host = document.getElementById("extensions_settings2") ?? document.getElementById("extensions_settings");
    host?.append(h("div", { id: "tavern-stack-settings" }, check("Tavern Stack 悬浮按钮", settings().ball.show, (value) => ((settings().ball.show = value), placeBall()))));
}

// The floating button and its panel.
let ball = null;
let panel = null;
const BALL = 44;
const clamp = (value, low, high) => Math.min(Math.max(value, low), Math.max(low, high));

function placeBall() {
    const s = settings();
    ball.hidden = !s.ball.show;
    if (!s.ball.show) return closePanel();
    const x = s.ball.x ?? window.innerWidth - BALL - 12;
    const y = s.ball.y ?? window.innerHeight * 0.6;
    ball.style.left = `${clamp(x, 4, window.innerWidth - BALL - 4)}px`;
    ball.style.top = `${clamp(y, 4, window.innerHeight - BALL - 4)}px`;
    if (panel) drawPanel();
}

function buildBall() {
    ball = h("div", { id: "ts-ball", title: "Tavern Stack" }, h("img", { src: new URL("./mascot.svg", import.meta.url).href, alt: "" }));
    let start = null;
    ball.addEventListener("pointerdown", (e) => {
        start = { x: e.clientX, y: e.clientY, left: ball.offsetLeft, top: ball.offsetTop, moved: false };
        ball.setPointerCapture(e.pointerId);
    });
    ball.addEventListener("pointermove", (e) => {
        if (!start) return;
        if (Math.abs(e.clientX - start.x) + Math.abs(e.clientY - start.y) > 6) start.moved = true;
        if (!start.moved) return;
        ball.style.left = `${clamp(start.left + e.clientX - start.x, 4, window.innerWidth - BALL - 4)}px`;
        ball.style.top = `${clamp(start.top + e.clientY - start.y, 4, window.innerHeight - BALL - 4)}px`;
    });
    ball.addEventListener("pointerup", () => {
        if (!start) return;
        const { moved } = start;
        start = null;
        if (moved) {
            Object.assign(settings().ball, { x: ball.offsetLeft, y: ball.offsetTop });
            save();
            if (panel) drawPanel();
        } else panel ? closePanel() : openPanel();
    });
    document.body.append(ball);
    window.addEventListener("resize", placeBall);
}

const closePanel = () => (panel?.remove(), (panel = null));

function openPanel() {
    panel = h("div", { id: "ts-panel" });
    document.body.append(panel);
    drawPanel();
}

// The choices are written into the card under the latest reply, so the chat is scrolled there.
function suggestHere() {
    const result = tail.generate();
    const chat = document.getElementById("chat");
    chat?.scrollTo({ top: chat.scrollHeight, behavior: "smooth" });
    return result;
}

function drawPanel() {
    // Everything is on the panel, none of it behind a menu. It closes first: what a button writes goes into the input box.
    const button = (label, action) => h("button", { class: "menu_button ts-action", onclick: () => (closePanel(), action()) }, label);
    const group = (title, ...buttons) => h("div", { class: "ts-group" }, h("div", { class: "ts-title" }, title), h("div", { class: "ts-actions" }, buttons));
    const rule = (item) => check(needed.includes(item) ? item.label : `${item.label}（当前卡不需要）`, settings().rules[item.id], (value) => ((settings().rules[item.id] = value), apply()));
    fill(
        panel,
        h("div", { class: "ts-head" }, h("b", {}, "Tavern Stack"), h("span", { class: "ts-close", onclick: closePanel }, "✕")),
        group("写", button("代写候选", suggestHere)),
        actions.pictures() &&
            group(
                "画（标签放进输入框，改完回车出图）",
                button("此刻", () => actions.pic("last")),
                button("POV", () => actions.pic("pov")),
                button("NPC", () => actions.pic("you")),
                button("输入框", () => actions.pic()),
            ),
        h("div", { class: "ts-group" }, h("div", { class: "ts-title" }, "规则"), RULES.map(rule)),
    );
    // Next to the ball, so it follows where the ball was put: right edges aligned, above the ball in the lower half of the screen and
    // below it in the upper half. The ball does not move while the panel is open, so the panel stays put. (By left and top, not bottom
    // and right: SillyTavern's style.css puts a transform on <html>, which makes it the containing block of fixed elements.)
    const width = panel.offsetWidth;
    const height = panel.offsetHeight;
    const below = ball.offsetTop + BALL / 2 < window.innerHeight / 2;
    const left = ball.offsetLeft + BALL - width;
    const top = below ? ball.offsetTop + BALL + 8 : ball.offsetTop - height - 8;
    Object.assign(panel.style, {
        left: `${clamp(left, 8, window.innerWidth - width - 8)}px`,
        top: `${clamp(top, 8, window.innerHeight - height - 8)}px`,
    });
}

function init() {
    const store = context().extensionSettings;
    store[MODULE] = normalizeSettings(store[MODULE]);
    mountSettings();
    buildBall();
    actions = createActions({ context });
    actions.installTts();
    // For the scripts of the page (Alt+/ in page.js), which are not modules of the extension.
    window.tavernStack = { suggest: suggestHere };
    tail = mountTail({ context, suggest: actions.suggest });
    placeBall();
    apply();
    const { eventSource, eventTypes } = context();
    mountSchemaRepair({ eventSource });
    // MESSAGE_SENT as well: the message of the player joins the chat only after GENERATION_STARTED, and apply looks at the last one.
    for (const name of ["CHAT_CHANGED", "CHARACTER_EDITED", "WORLDINFO_UPDATED", "GENERATION_STARTED", "MESSAGE_SENT"]) if (eventTypes[name]) eventSource.on(eventTypes[name], apply);
}

// The emitter calls a late listener of APP_READY at once, so this works whenever the extension is loaded.
context().eventSource.on(context().eventTypes.APP_READY, init);
