// node --test rules.test.mjs
import assert from "node:assert/strict";
import test from "node:test";
import { RULES, neededRules, normalizeSettings } from "./rules.js";

const INLINE = "随AI输出";
const EXTRA = "额外模型解析";
const TAGGED = { comment: "[mvu_update]rules" };
const override = (mode, disable = true) => ({ comment: "[config_override]", disable, content: JSON.stringify({ 更新方式: mode }) });
const needsUpdate = (mvuMode, ...entries) => {
    const book = { entries: Object.fromEntries(entries.map((entry, uid) => [uid, { uid, disable: false, comment: "", content: "", ...entry }])) };
    return neededRules({ book, mvuMode }).some(({ id }) => id === "update");
};

test("only a card that asks for a variable update needs the update rule", () => {
    assert.deepEqual(neededRules(null), [], "a group chat");
    assert.deepEqual(neededRules({ book: undefined, mvuMode: INLINE }), [], "no world book");
    assert.equal(needsUpdate(INLINE, { content: "a town" }), false);
    assert.equal(needsUpdate(INLINE, TAGGED), true);
    assert.equal(needsUpdate(undefined, TAGGED), true, "MVU without saved settings writes inline");
    assert.equal(needsUpdate(INLINE, { content: "end with <UpdateVariable>" }), true);
    assert.equal(needsUpdate(INLINE, { ...TAGGED, disable: true }), false);
});

test("the update rule stays off when MVU sends a second request, and the card's own mode wins", () => {
    assert.equal(needsUpdate(EXTRA, TAGGED), false);
    assert.equal(needsUpdate(EXTRA, { content: "<UpdateVariable>" }), true, "MVU sends no second request for an untagged book");
    assert.equal(needsUpdate(EXTRA, TAGGED, override(INLINE)), true);
    assert.equal(needsUpdate(INLINE, TAGGED, override(EXTRA)), false);
    assert.equal(needsUpdate(INLINE, TAGGED, override(EXTRA, false)), true, "an enabled override entry is not read");
    assert.equal(needsUpdate(INLINE, TAGGED, { ...override(EXTRA), content: "{broken" }), true);
});

test("the update rule asks for one block, also when nothing changed", () => {
    const { text } = RULES.find(({ id }) => id === "update");
    assert.match(text, /必须输出且只输出一个 <UpdateVariable> 块/);
    assert.match(text, /JSONPatch 写 \[\]/);
});

test("settings from disk are completed, and wrong types fall back to the default", () => {
    const defaults = { rules: { update: true }, ball: { show: true, x: null, y: null } };
    assert.deepEqual(normalizeSettings(undefined), defaults);
    assert.deepEqual(normalizeSettings("junk"), defaults);
    assert.deepEqual(normalizeSettings({ rules: { update: "no" }, ball: { x: 10, y: "no" } }), { ...defaults, ball: { show: true, x: 10, y: null } });
    assert.deepEqual(normalizeSettings({ rules: { update: false, gone: true } }).rules, { update: false });
});
