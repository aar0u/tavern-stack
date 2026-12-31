// MVU drops every new entry (a person, an item) unless a card script has registered the shape of the variables. Such a script can give up before MVU
// has loaded, and nothing is reported. This runs the script again, once MVU is there, and leaves a card alone when its registration worked.
const ZOD_EVENT = "mag_command_parsed_for_zod"; // mvu_zod.js, which cards register through, listens to it from the registration on
const GRACE = 3000; // a script that is still waiting for MVU polls it several times a second

const source = async (frame) => frame.srcdoc || (await fetch(frame.src).then((response) => response.text()));

export function mountSchemaRepair({ eventSource }) {
    eventSource.on("global_Mvu_initialized", () =>
        setTimeout(async () => {
            for (const frame of document.querySelectorAll('iframe[id^="TH-script--"]')) {
                const text = await source(frame).catch(() => "");
                if (eventSource.events[ZOD_EVENT]?.length) return;
                if (!text.includes("registerMvuSchema")) continue;
                console.info("[Tavern Stack] variable schema not registered, running again:", frame.name);
                if (frame.srcdoc) frame.srcdoc = frame.srcdoc;
                else frame.src = frame.src;
            }
        }, GRACE),
    );
}
