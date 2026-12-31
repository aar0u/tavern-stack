// The rules of the extension, without SillyTavern or the page: what a card can need from every reply, how that is seen in the card, and the
// prompt that asks for it. index.js does the page and the API calls; node tests this file (rules.test.mjs).
// A rule looks at what the card does, never at its name, so it also works for cards nobody has tried yet.

// MVU reads the card's own settings from an entry named [config_override], and only while that entry is disabled.
function cardUpdateMode(entries) {
    const override = entries
        .filter((entry) => entry.disable === true && (entry.comment ?? "").trim().toLowerCase() === "[config_override]")
        .sort((a, b) => (a.displayIndex ?? 0) - (b.displayIndex ?? 0))[0];
    try {
        return JSON.parse(override?.content ?? "{}")?.更新方式;
    } catch {
        return undefined;
    }
}

// Whether the reply itself has to carry the variable update: the card's world book asks for one, and MVU does not get it from a second
// request. MVU sends that request only for books with its tags, so an untagged book is written inline in either mode.
function writesUpdateInline({ book, mvuMode }) {
    const entries = Object.values(book?.entries ?? {});
    const asks = entries.some((entry) => !entry.disable && (/\[mvu_update\]/i.test(entry.comment ?? "") || /<UpdateVariable>/i.test(entry.content ?? "")));
    if (!asks) return false;
    const tagged = entries.some((entry) => /\[mvu_(?:update|plot)\]/i.test(entry.comment ?? ""));
    return !(tagged && (cardUpdateMode(entries) ?? mvuMode) === "额外模型解析");
}

export const RULES = [
    {
        // The model leaves the update block out in many replies when only the card asks for it, under a long preset with a format of its own.
        id: "update",
        label: "变量更新不漏写",
        needed: writesUpdateInline,
        text: `每轮回复的最后（正文、行动选项、小贴士等全部写完之后）必须输出且只输出一个 <UpdateVariable> 块，含 <Analysis> 和 <JSONPatch>，按变量更新规则填写。本轮没有变量变化时，JSONPatch 写 []，不得省略整个块。`,
    },
];

const flag = (value, fallback) => (typeof value === "boolean" ? value : fallback);
const number = (value) => (Number.isFinite(value) ? value : null);

// Settings read from disk may be missing or edited by hand: every field gets a value of the right type.
export const normalizeSettings = (raw) => ({
    rules: Object.fromEntries(RULES.map(({ id }) => [id, flag(raw?.rules?.[id], true)])),
    ball: { show: flag(raw?.ball?.show, true), x: number(raw?.ball?.x), y: number(raw?.ball?.y) },
});

// card: { book, mvuMode }, or null when there is no single character (a group chat).
export const neededRules = (card) => (card ? RULES.filter((rule) => rule.needed(card)) : []);
