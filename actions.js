// The functions of story.js wired to the page: SillyTavern's own generateRaw (a clean request, nothing of the preset), the input box and
// toasts. The buttons of the panel and the card call these.
import { story } from "./story.js";

const inputBox = () => document.getElementById("send_textarea");

export function createActions({ context }) {
    // story.js gives the messages as ordered_prompts; SillyTavern's own generateRaw takes them as the prompt and returns the text.
    const generateRaw = ({ ordered_prompts }) => context().generateRaw({ prompt: ordered_prompts });
    const deps = { context, generateRaw, toastr: window.toastr };

    // Assigned, and an input event for SillyTavern to notice (its counters and draft saving listen to it).
    const setInput = (text) => {
        const box = inputBox();
        box.value = text;
        box.dispatchEvent(new Event("input", { bubbles: true }));
    };
    const focusInput = () => {
        const box = inputBox();
        box?.focus();
        box?.setSelectionRange(box.value.length, box.value.length);
    };

    const pic = story.createPic({ ...deps, setInput, focusInput });
    const suggest = story.createImpChoices(deps);
    return {
        // The seed's settings.story.pictures is false where there is nothing to draw with.
        pictures: () => context().extensionSettings?.story?.pictures !== false,
        // The box is what pic draws when it is not one of the kinds, and the draft the choices write out (empty: the player's next step).
        pic: (kind) => pic(kind ?? inputBox()?.value ?? ""),
        suggest: () => suggest(inputBox()?.value ?? ""),
        // The Edge TTS provider reads the story, not the whole reply.
        installTts: () => story.installTts((path) => import(path)),
    };
}
