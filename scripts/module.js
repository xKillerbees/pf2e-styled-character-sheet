/**
 * PF2e Styled Character Sheet
 *
 * An alternate character sheet: portrait as the centre column, an icon rail for
 * navigation, dark gilded framing.
 *
 * The design decision that makes this tractable: rather than writing a sheet from
 * scratch, it subclasses the system's own CharacterSheetPF2e and overrides only
 * `template`. Everything behavioural — strikes, spellcasting, crafting, inventory,
 * drag and drop, every `data-action` handler — is inherited untouched, and the
 * replacement template re-includes the system's own tab partials verbatim. A
 * from-scratch sheet would mean reimplementing thousands of lines of PF2e logic and
 * losing a feature every time one was missed.
 *
 * This is viable because PF2e 8.x still builds on ApplicationV1
 * (`ActorSheetPF2e extends fav1.sheets.ActorSheet`), where the template is a single
 * overridable getter.
 */

const MODULE_ID = "pf2e-styled-character-sheet";
const SHEET_ID = `${MODULE_ID}.StyledCharacterSheetPF2e`;

/**
 * Stylesheets, injected as unlayered <link>s rather than declared in module.json.
 *
 * Foundry v13+ assigns manifest-declared styles to a CSS cascade layer, and
 * unlayered rules beat layered ones ahead of specificity. The system's own sheet
 * CSS is what this has to override — the template reuses PF2e's partials, so PF2e's
 * rules apply throughout — and fighting that from inside a layer means losing every
 * contested rule regardless of how specific the selector is.
 */
const STYLESHEETS = ["styles/sheet.css"];

function injectStyles() {
  const version = game.modules.get(MODULE_ID)?.version ?? "0";
  for (const path of STYLESHEETS) {
    const id = `${MODULE_ID}-${path.split("/").pop().replace(".css", "")}`;
    document.getElementById(id)?.remove();
    const link = document.createElement("link");
    link.id = id;
    link.rel = "stylesheet";
    link.href = `modules/${MODULE_ID}/${path}?v=${version}`;
    document.head.appendChild(link);
  }
}

/**
 * Resolves the system's registered character sheet class.
 *
 * Taken from the sheet registry rather than a global, because PF2e does not export
 * its sheet classes on `game.pf2e`. Returns null if PF2e is not the active system or
 * has not registered yet, so the caller can degrade rather than throw.
 *
 * @returns {typeof foundry.appv1.sheets.ActorSheet | null}
 */
function getSystemCharacterSheet() {
  const registered = CONFIG.Actor?.sheetClasses?.character ?? {};
  // Prefer the canonical id, but fall back to any pf2e-provided character sheet so a
  // rename upstream degrades into a warning instead of a hard failure.
  const entry =
    registered["pf2e.CharacterSheetPF2e"] ??
    Object.entries(registered).find(([key]) => key.startsWith("pf2e."))?.[1];
  return entry?.cls ?? null;
}

/**
 * Reads a module setting, tolerating being called before registration completes.
 * @param {string} key
 * @param {unknown} fallback
 */
function getSetting(key, fallback) {
  try {
    return game.settings.get(MODULE_ID, key) ?? fallback;
  } catch {
    return fallback;
  }
}

/**
 * Registered in `init` so the value is available to `registerSheet` during `setup`.
 *
 * `makeDefault` is consumed at registration time, so it cannot take effect until the
 * next load — hence `requiresReload`. Without it the setting appears to do nothing,
 * which is a worse experience than being told to reload.
 */
function registerSettings() {
  game.settings.register(MODULE_ID, "makeDefault", {
    name: "PF2E_STYLED_SHEET.settings.makeDefault.name",
    hint: "PF2E_STYLED_SHEET.settings.makeDefault.hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: false,
    requiresReload: true,
  });
}

/**
 * The size and position the sheet should open at, measured against the viewport as it
 * is right now.
 *
 * Lives at module scope because both consumers need it and neither can reach the
 * other: `defaultOptions` is static, and the first-render correction is not.
 *
 * @returns {{width: number, height: number, left: number, top: number}}
 */
function openingGeometry() {
  const margin = 80;
  const preferredWidth = window.innerWidth - margin;
  const preferredHeight = window.innerHeight - margin;
  // The viewport cap is applied last, after the floor. Clamping in the other order
  // can hand back a window larger than the screen it has to fit on — a 640 floor
  // against an available 560 gives 640.
  const width = Math.min(Math.max(640, Math.min(preferredWidth, 1180)), window.innerWidth);
  const height = Math.min(Math.max(480, Math.min(preferredHeight, 880)), window.innerHeight);
  return {
    width,
    height,
    left: Math.max(0, Math.round((window.innerWidth - width) / 2)),
    top: Math.max(0, Math.round((window.innerHeight - height) / 2)),
  };
}

/** Set once registration succeeds, so the retry below is a no-op afterwards. */
let sheetRegistered = false;

/**
 * Builds and registers the sheet, if PF2e's own is available yet.
 *
 * Called from both `setup` and `ready` because the timing is a race that cannot be
 * won by picking one hook. PF2e calls `registerSheets()` from inside its own
 * `Hooks.once("setup")` (scripts/hooks/setup.ts), and Foundry evaluates module
 * scripts before the system's — so a module's `setup` listener is attached first and
 * therefore fires first, finding the sheet registry still empty. Registering only on
 * `ready` would work today, but would break the moment that load order changed.
 * Trying at `setup` and again at `ready` is correct under either ordering.
 *
 * @param {"setup"|"ready"} phase
 */
function registerSheet(phase) {
  if (sheetRegistered) return;

  const SystemSheet = getSystemCharacterSheet();
  if (!SystemSheet) {
    // Not an error at `setup` — it's the expected state when we win the race.
    console.debug(
      `${MODULE_ID} | PF2e's character sheet is not registered yet (phase: ${phase}); will retry.`
    );
    return;
  }

  class StyledCharacterSheetPF2e extends SystemSheet {
    /**
     * The intended geometry, declared the way ApplicationV1 asks for it.
     *
     * Kept because it is what seeds `this.position`, which drag and resize carry on
     * from — but on its own it has never been enough. See `#applyOpeningGeometry`.
     */
    static get defaultOptions() {
      const options = super.defaultOptions;
      return foundry.utils.mergeObject(options, {
        classes: [...(options.classes ?? []), "pf2e-styled-sheet"],
        ...openingGeometry(),
        resizable: true,
      });
    }

    /** Set once the opening geometry has been forced onto the element. */
    #positioned = false;

    /**
     * Forces the opening geometry onto the window element, bypassing `setPosition`.
     *
     * Four earlier versions tried to get this right *through* Foundry: clamping the
     * size in `defaultOptions`, re-centring after `_render`, waiting two animation
     * frames before measuring, then supplying `left`/`top` as options so there was
     * nothing to measure at all. Every one of them still opened in the top-left corner,
     * and they all shared exactly one assumption — that `Application#setPosition` would
     * honour what it was handed.
     *
     * The symptom says it does not. The window opens *narrower than the 640px floor*
     * and *taller than the viewport*, which is not a mispositioned window: it is a
     * window with no inline `width`/`height` at all, sizing to its content, with the
     * absolute positioning falling back to the top-left. `setPosition` clamps against
     * `el.style.maxWidth || innerWidth / scale` and writes the result as a template
     * string, so a single non-finite intermediate produces `"NaNpx"` — which the
     * browser discards outright, leaving no declaration behind. Nothing downstream of
     * that call can tell the difference between "not applied" and "applied badly", which
     * is why four rounds of adjusting *what* was passed to it changed nothing.
     *
     * So this writes the four values directly and keeps `this.position` in step, so
     * dragging and the resize handle still start from the right numbers. Applied once
     * per instance and never on re-renders, which would yank a window the user has
     * since moved; applied again on the next frame in case anything repositions the
     * window after this render resolves.
     */
    #applyOpeningGeometry() {
      // jQuery under ApplicationV1, but unwrapped defensively — and null altogether if
      // the render failed before the element existed, or if the sheet was closed
      // between the render and the queued frame.
      const el = this.element?.[0] ?? this.element;
      if (!(el instanceof HTMLElement)) return false;

      const geometry = openingGeometry();
      el.style.width = `${geometry.width}px`;
      el.style.height = `${geometry.height}px`;
      el.style.left = `${geometry.left}px`;
      el.style.top = `${geometry.top}px`;
      Object.assign(this.position, geometry);
      return true;
    }

    /**
     * The `finally` is the whole point of this override.
     *
     * Five releases of positioning fixes did nothing because a system exception was
     * being thrown partway through `super._render` — `#activateNavListeners`, on a
     * `.panel-title` this template did not provide. That unwound the render chain
     * before anything sequenced after it could run, Foundry's own
     * `setPosition(this.position)` included, which is why the window opened unsized in
     * the corner while `this.position` held perfectly good numbers.
     *
     * The template supplies that element now, so the specific throw is gone. This stays
     * because the general shape of it will not be: any future system or module error in
     * the render path would silently take the geometry with it again, and the symptom
     * (a window in the corner) points nowhere near the cause. The error is re-thrown
     * rather than swallowed, so it still reaches the console and Foundry's own handler —
     * the sheet just ends up somewhere usable while it is being diagnosed.
     */
    /**
     * Mirrors the nav's panel title into the heading above the tab content.
     *
     * The reference heads the content column with the active tab's name. That name is
     * the system's to maintain — it writes it into `nav > .panel-title` on render and
     * again on every nav click — so this copies from there rather than tracking the
     * active tab a second time and risking the two disagreeing.
     *
     * The listener is attached after `super.activateListeners`, so it runs after the
     * system's own click handler has updated the source.
     */
    activateListeners(html) {
      super.activateListeners(html);

      const root = html?.[0] ?? html;
      if (!(root instanceof HTMLElement)) return;

      const nav = root.querySelector("nav.sheet-navigation");
      const source = nav?.querySelector(":scope > .panel-title");
      const target = root.querySelector(".pss-content-title > span");
      if (!nav || !source || !target) return;

      const mirror = () => {
        target.textContent = source.textContent ?? "";
      };
      mirror();
      nav.addEventListener("click", mirror);
    }

    async _render(force, options) {
      try {
        await super._render(force, options);
      } finally {
        if (!this.#positioned && this.#applyOpeningGeometry()) {
          this.#positioned = true;
          // Once more next frame, in case anything repositions the window after this
          // render resolves.
          requestAnimationFrame(() => this.#applyOpeningGeometry());
        }
      }
    }

    /**
     * The one override that matters. Limited-permission actors fall through to the
     * system's own limited sheet: it shows a deliberately reduced view, and
     * reimplementing that would risk leaking data this sheet has no business showing.
     */
    get template() {
      if (this.actor.limited) return super.template;
      return `modules/${MODULE_ID}/templates/character-sheet.hbs`;
    }

    /**
     * Adds only what the frame needs, under a `pss` namespace so nothing can collide
     * with the system's context. Everything else the template renders comes from
     * PF2e's own context, untouched.
     */
    async getData(options) {
      const data = await super.getData(options);
      const actor = this.actor;
      const hp = actor.system?.attributes?.hp ?? {};

      data.pss = {
        level: actor.system?.details?.level?.value ?? 1,
        className: actor.class?.name ?? "",
        ancestryName: actor.ancestry?.name ?? "",
        heritageName: actor.heritage?.name ?? "",
        portrait: actor.img,

        // Only values the system's own context does not already expose in a form the
        // template can use directly. Everything else the tiles render — ac, abilities,
        // saves, perception, initiative — is read straight from PF2e's context using
        // the same expressions its own partials use, so it cannot drift out of sync.
        speed: actor.system?.attributes?.speed?.total ?? actor.system?.attributes?.speed?.value ?? 0,

        // The reference shows each attribute as a score above its modifier. PF2e stores
        // only the modifier — the score stopped being a stored field when the system
        // moved to modifier-first data — so it is derived here with the rule the system
        // itself uses: a score is 10 + twice its modifier. Derived rather than read from
        // `value` so it cannot silently become `undefined` if that field goes away.
        abilities: Object.entries(actor.system?.abilities ?? {}).map(([slug, ability]) => {
          const mod = Number(ability?.mod) || 0;
          return { slug, mod, score: 10 + mod * 2 };
        }),
        classDC: actor.classDC?.value ?? null,
        // Percentage for the HP bar's width. Clamped because temporary overheal and
        // a zero max both produce values that break the bar.
        hpPct: Math.max(0, Math.min(100, hp.max ? Math.round((hp.value / hp.max) * 100) : 0)),
        // Drives the bar's colour shift. A threshold beats a gradient here: the point is
        // to be noticeable across the table mid-combat, not to be subtle.
        hpLow: hp.max ? hp.value / hp.max <= 0.25 : false,

        // Dying / wounded / doomed, as pip arrays the template can iterate. Built here
        // rather than with a Handlebars counting helper so the filled/empty state is
        // decided in one place. `max` is read from the actor because dying's maximum
        // moves with the doomed condition — hardcoding 4 would misreport a doomed PC.
        conditions: ["dying", "wounded", "doomed"].map((slug) => {
          const c = actor.system?.attributes?.[slug] ?? {};
          const max = Number(c.max) || (slug === "dying" ? 4 : 3);
          const value = Math.max(0, Math.min(max, Number(c.value) || 0));
          return {
            slug,
            value,
            max,
            active: value > 0,
            pips: Array.from({ length: max }, (_, i) => ({ filled: i < value })),
          };
        }),

        xp: (() => {
          const xp = actor.system?.details?.xp ?? {};
          const max = Number(xp.max) || 1000;
          const value = Number(xp.value) || 0;
          return { value, max, pct: Math.max(0, Math.min(100, Math.round((value / max) * 100))) };
        })(),
      };
      return data;
    }
  }

  const Actors = foundry.documents?.collections?.Actors ?? globalThis.Actors;
  if (typeof Actors?.registerSheet !== "function") {
    console.error(`${MODULE_ID} | Actors.registerSheet is unavailable — not registering.`, Actors);
    return;
  }

  const makeDefault = getSetting("makeDefault", false);

  try {
    Actors.registerSheet(MODULE_ID, StyledCharacterSheetPF2e, {
      types: ["character"],
      makeDefault,
      // Localised here rather than passed as a key. Foundry does not localise this
      // label, so passing the raw key made the sheet show up in the picker as
      // "PF2E_STYLED_SHEET.sheetName" — present, but not obviously the right entry.
      label: game.i18n.localize("PF2E_STYLED_SHEET.sheetName"),
    });
  } catch (err) {
    console.error(`${MODULE_ID} | sheet registration threw:`, err);
    return;
  }

  sheetRegistered = !!CONFIG.Actor.sheetClasses?.character?.[SHEET_ID];
  console.log(
    `${MODULE_ID} | registered=${sheetRegistered} as "${SHEET_ID}" ` +
      `(phase: ${phase}, makeDefault: ${makeDefault})\n` +
      (makeDefault
        ? `${MODULE_ID} | it is the default character sheet; actors with an explicit ` +
          `sheet override still need switching individually.`
        : `${MODULE_ID} | not the default — pick it per actor from the sheet's ⚙ Sheet ` +
          `button, or enable "Use as default character sheet" in this module's settings.`)
  );
}

Hooks.once("init", () => {
  registerSettings();
  injectStyles();
});

// Attempted twice on purpose — see the note on registerSheet(). PF2e registers its
// own sheets from inside its `setup` listener, and module scripts are evaluated
// before the system's, so a module `setup` listener fires first and finds nothing.
Hooks.once("setup", () => {
  if (game.system.id !== "pf2e") {
    console.warn(`${MODULE_ID} | requires the PF2e system; not registering.`);
    return;
  }
  registerSheet("setup");
});

Hooks.once("ready", () => {
  if (game.system.id === "pf2e") {
    registerSheet("ready");
    if (!sheetRegistered) {
      // Genuinely wrong by this point: PF2e has finished setting up and its sheet
      // still is not in the registry.
      console.error(
        `${MODULE_ID} | could not find PF2e's character sheet class in ` +
          `CONFIG.Actor.sheetClasses.character. Registered keys: ` +
          `${Object.keys(CONFIG.Actor?.sheetClasses?.character ?? {}).join(", ") || "(none)"}`
      );
      ui.notifications?.error(game.i18n.localize("PF2E_STYLED_SHEET.notifications.registerFailed"), {
        permanent: true,
      });
    }
  }
  injectStyles();
});
