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
const NPC_SHEET_ID = `${MODULE_ID}.StyledNPCSheetPF2e`;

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

/** Icons on the saving throw tiles: the ones PF2e HUD uses. The other tiles have theirs in the templates. */
const SAVE_ICONS = { fortitude: "fa-chess-rook", reflex: "fa-person-running", will: "fa-brain" };

/** Conditions tracked on the Character tab, with the icon used for each pip. */
const CONDITION_ICONS = {
  dying: "fa-skull",
  wounded: "fa-heart-crack",
  doomed: "fa-hourglass-half",
};

const CHAT_MODULE_ID = "pf2e-styled-chat";

/** Palettes defined in sheet.css, by slug. The same list, in the same order, as PF2e Styled Chat. */
const THEME_GROUPS = {
  main: ["classic", "nightfall"],
  dark: ["gilded", "crimson", "arcane", "verdant", "frost", "obsidian"],
  light: ["parchment", "rulebook", "marble"],
  extra: ["stainedglass", "waxseal", "journal", "contrast"],
  dorako: ["bgbrown", "bgblue", "foundry2", "discorddark", "discordlight", "crusade", "exile"],
};

/** Every theme's slug, with the i18n key of its name. */
const THEMES = Object.fromEntries(
  Object.values(THEME_GROUPS)
    .flat()
    .map((slug) => [slug, `PF2E_STYLED_SHEET.themes.${slug}`])
);

const DEFAULT_THEME = "classic";

/** The setting's value for an NPC sheet that looks the way PF2e made it. */
const NO_THEME = "none";

/** The user's theme, or the default if the stored one no longer exists. */
function currentTheme() {
  const theme = getSetting("theme", DEFAULT_THEME);
  return theme in THEMES ? theme : DEFAULT_THEME;
}

/** The user's theme for NPC sheets, or null for none. */
function currentNPCTheme() {
  const theme = getSetting("npcTheme", NO_THEME);
  return theme in THEMES ? theme : null;
}

/** The setting, per kind of actor, for whether this user wants the styled sheet at all. */
const USE_SETTINGS = { character: "useCharacterSheet", npc: "useNPCSheet" };
const usesStyledSheet = (type) => getSetting(USE_SETTINGS[type], true);

/** The styled and the system's own sheet class for each kind of actor, once registered. */
const sheetPairs = {};

/**
 * Has the styled sheet's registry entry open the system's own sheet, for a user who prefers it.
 *
 * Which sheet an actor uses is stored in the world, as its default or on the actor, so it is
 * the same for everyone. The registry is this browser's own, and both of those lead to it.
 */
function applySheetChoice(type) {
  const pair = sheetPairs[type];
  const entry = CONFIG.Actor.sheetClasses?.[type]?.[pair?.id];
  if (entry) entry.cls = usesStyledSheet(type) ? pair.styled : pair.system;
}

/** Actors whose sheet has been open. Includes those of unlinked tokens, which no collection lists. */
const shownActors = new Set();

/** Applies a changed choice of sheet, swapping any that are open. */
async function onSheetChoiceChange(type) {
  applySheetChoice(type);
  // An actor keeps its sheet once made. Foundry's own method for a changed sheet discards
  // it, and opens the new one if the old one was open.
  for (const actor of new Set([...game.actors, ...shownActors])) {
    if (actor.type !== type || actor._sheet === null) continue;
    try {
      await actor._onSheetChange();
    } catch (err) {
      console.error(`${MODULE_ID} | could not change the sheet of ${actor.name}; reload to finish.`, err);
    }
  }
}

/** The styled NPC sheet always needs a theme, so without one for NPCs it uses the character sheet's. */
const styledNPCTheme = () => currentNPCTheme() ?? currentTheme();

/**
 * The theme saved on one actor, for everyone who opens its styled sheet, or null.
 * A user can turn these off, and then sees their own choice throughout.
 */
function actorTheme(actor) {
  const theme = actor?.flags?.[MODULE_ID]?.theme;
  return theme in THEMES && getSetting("actorThemes", true) ? theme : null;
}

/** The theme a styled sheet shows: the actor's own, or else the user's for that kind of sheet. */
const sheetTheme = (actor) => actorTheme(actor) ?? (actor.type === "npc" ? styledNPCTheme() : currentTheme());

/**
 * What the palette menu offers for the actor's own theme. Someone who can edit the actor
 * can set it; anyone else can only choose whether to see it, and until they stop, the
 * themes in the menu are locked because picking one would change nothing.
 */
function ownTheme(app) {
  const isSet = app.actor.flags?.[MODULE_ID]?.theme in THEMES;
  const use = getSetting("actorThemes", true);
  const canSet = app.isEditable && use;
  return { canSet, use, active: isSet && use, canIgnore: isSet && !canSet, locked: isSet && use && !canSet };
}

/** Characters start with a small portrait, NPCs with a full one. */
const hasSmallPortrait = (type) => getSetting("smallPortraits", {})[type] ?? type === "character";

/** The size to open a sheet at: as this user last left one of its kind, within the screen. */
function openingSize(type) {
  const preferred = { character: { width: 760, height: 880 }, npc: { width: 970, height: 910 } }[type];
  const { width, height } = { ...preferred, ...getSetting("sizes", {})[type] };
  // The screen's limit comes last, so that a small screen still gets a window that fits.
  return {
    width: Math.min(Math.max(width, 480), window.innerWidth),
    height: Math.min(Math.max(height, 400), window.innerHeight),
  };
}

/** Remembers a closing sheet's size, unless it was showing one of the system's reduced views. */
function rememberSize(app) {
  const el = app.element?.[0] ?? app.element;
  if (!el?.querySelector?.("form.pss-sheet")) return;
  const { type } = app.actor;
  const width = Math.round(app.position?.width);
  const height = Math.round(app.position?.height);
  if (!(width > 0 && height > 0)) return;
  const sizes = getSetting("sizes", {});
  if (sizes[type]?.width === width && sizes[type]?.height === height) return;
  game.settings.set(MODULE_ID, "sizes", { ...sizes, [type]: { width, height } });
}

/** Conditions the Character tab has its own counters for. */
const COUNTED_CONDITIONS = Object.keys(CONDITION_ICONS);

/** The conditions and effects on an actor, for the row of them under its vitals. */
function activeEffects(actor) {
  const conditions = (actor.conditions?.active ?? []).filter(
    (c) => actor.type !== "character" || !COUNTED_CONDITIONS.includes(c.slug)
  );
  // As on the Effects tab, only the GM sees those that are unidentified.
  const effects = (actor.itemTypes?.effect ?? []).filter((e) => e.isIdentified || game.user.isGM);
  return [...conditions, ...effects].map((item) => {
    const { name, img, badge, type } = item;
    const count = type === "effect" && badge?.type === "counter" ? (badge.label ?? badge.value) : null;
    return {
      name,
      img,
      count,
      isCondition: type === "condition",
      // "Spell Effect: Bless" is long, and says no more than "Bless" does here.
      label: name.replace(/^[^:]*\beffect:\s*/i, "") || name,
    };
  });
}

/** Has the row of effects open the Effects tab. */
function activateEffectChips(html) {
  html.querySelector(".pss-chips")?.addEventListener("click", (event) => {
    if (event.target.closest(".pss-chip")) html.querySelector('nav.pss-nav > [data-tab="effects"]')?.click();
  });
}

const SCALE_MODULE_ID = "pf2e-see-simple-scale-statistics";

/**
 * Shows the marks of PF2e See Simple Scale Statistics on the numbers of the styled NPC sheet.
 *
 * That module marks the fields of PF2e's sheet, which here are hidden except while editing.
 * It does so after each render and again when toggled, with its tooltips a moment later, so
 * the marks are copied over whenever they change.
 */
function mirrorScaleMarks(html) {
  if (!game.modules.get(SCALE_MODULE_ID)?.active) return;
  for (const target of html.querySelectorAll("[data-pss-scale]")) {
    const key = CSS.escape(target.dataset.pssScale);
    const source = html.querySelector(`[data-property="${key}"], [data-pss-scale-source="${key}"]`);
    if (!source) continue;
    const copy = () => {
      const isMark = (name) => name.startsWith(SCALE_MODULE_ID);
      target.classList.remove(...[...target.classList].filter(isMark));
      target.classList.add(...[...source.classList].filter(isMark));
      // The tooltip stays on the field after the marks are turned off.
      const isMarked = source.classList.contains("pf2e-ssss");
      for (const name of ["tooltipHtml", "tooltipClass"]) {
        if (isMarked && source.dataset[name]) target.dataset[name] = source.dataset[name];
        else delete target.dataset[name];
      }
    };
    new MutationObserver(copy).observe(source, { attributeFilter: ["class", "data-tooltip-html"] });
  }
}

/**
 * Opens an actor's art here and for every player. Given the actor's UUID and no choice about
 * the title, Foundry shows its name only to those with permission to see it.
 */
function shareArt(actor) {
  const title = actor.token?.name ?? actor.prototypeToken?.name ?? actor.name;
  const popout = new foundry.applications.apps.ImagePopout({ src: actor.img, uuid: actor.uuid, window: { title } });
  popout.render({ force: true });
  popout.shareImage();
}

/** The palette menu's entries, by heading. */
const themeMenu = () =>
  Object.entries(THEME_GROUPS).map(([group, slugs]) => ({
    label: `PF2E_STYLED_SHEET.themeGroups.${group}`,
    themes: slugs.map((slug) => ({ slug, label: THEMES[slug] })),
  }));

/** Sheets whose palette menu is open, so that it survives the render that saving a theme causes. */
const openMenus = new WeakSet();

/** Keeps an open palette menu inside its window, which would cut off whatever stuck out. */
function placeThemeMenu(html) {
  const menu = html.querySelector(".pss-themes[open] .pss-theme-menu");
  const form = menu?.closest("form.pss-sheet");
  if (!form?.clientHeight) return;
  const margin = 6;
  menu.classList.remove("is-beside");
  menu.style.translate = "";
  menu.style.maxHeight = `${form.clientHeight - 2 * margin}px`;
  menu.style.maxWidth = `${form.clientWidth - 2 * margin}px`;
  const bounds = form.getBoundingClientRect();
  if (menu.getBoundingClientRect().top < bounds.top + margin) menu.classList.add("is-beside");
  const rect = menu.getBoundingClientRect();
  // A window can be drawn scaled, and `translate` is in the pixels from before that.
  const scale = bounds.width / form.offsetWidth || 1;
  const x = Math.min(0, bounds.right - margin * scale - rect.right) / scale;
  const y = Math.max(0, bounds.top + margin * scale - rect.top) / scale;
  menu.style.translate = `${x}px ${y}px`;
}

/**
 * Wires up a sheet's palette menu.
 * @param {ActorSheet} app
 * @param {HTMLElement} html
 * @param {(choice: HTMLElement) => boolean | void} onChoose Handles what is particular to this
 *   kind of sheet. Returns true to keep the menu open
 */
function activateThemeMenu(app, html, onChoose) {
  const themes = html.querySelector(".pss-themes");
  if (!themes) return;
  themes.open = openMenus.has(app);
  const setOpen = (open) => {
    themes.open = open;
    openMenus[open ? "add" : "delete"](app);
    placeThemeMenu(html);
  };
  // Also runs once the sheet is in the page, for a menu left open through a render.
  new ResizeObserver(() => placeThemeMenu(html)).observe(themes.closest("form.pss-sheet"));
  // Not the `toggle` event, which arrives late enough to be lost to a render.
  themes.querySelector("summary").addEventListener("click", (event) => {
    event.preventDefault();
    setOpen(!themes.open);
  });

  /** Returns true to keep the menu open. */
  const apply = (choice) => {
    const { actor } = app;
    const own = ownTheme(app);
    if (choice.matches(".pss-theme-own")) {
      // Turned off by value rather than by removing the flag, so that a token can also
      // turn off a theme it inherits from its actor.
      actor.setFlag(MODULE_ID, "theme", own.active ? NO_THEME : sheetTheme(actor));
      return true;
    }
    if (choice.matches(".pss-theme-off")) {
      game.settings.set(MODULE_ID, USE_SETTINGS[actor.type], false);
      ui.notifications.info(game.i18n.localize("PF2E_STYLED_SHEET.standardSheet.done"), { permanent: true });
      return;
    }
    if (choice.matches(".pss-theme-ignore")) {
      game.settings.set(MODULE_ID, "actorThemes", !own.use);
      return true;
    }
    if (!choice.matches(".pss-theme") || !own.active) return onChoose(choice);
    if (own.locked) return true;
    actor.setFlag(MODULE_ID, "theme", choice.dataset.pssTheme);
  };
  const choose = (event) => {
    const choice = event.target.closest(".pss-theme-menu [role^=menuitem]");
    if (!choice || (event.type === "keydown" && event.key !== "Enter")) return;
    event.preventDefault();
    if (!apply(choice)) setOpen(false);
  };
  themes.addEventListener("click", choose);
  themes.addEventListener("keydown", choose);
  html.addEventListener("pointerdown", (event) => {
    if (themes.open && !themes.contains(event.target)) setOpen(false);
  });
}

/** Lets the portrait be made small, by its button or a right-click. Kept per kind of sheet. */
function activatePortrait(app, html) {
  const toggle = (event) => {
    event.preventDefault();
    const { type } = app.actor;
    game.settings.set(MODULE_ID, "smallPortraits", { ...getSetting("smallPortraits", {}), [type]: !hasSmallPortrait(type) });
  };
  html.querySelector(".pss-portrait-toggle")?.addEventListener("click", toggle);
  html.querySelector("img.pss-portrait, .pss-npc-portrait img")?.addEventListener("contextmenu", toggle);
}

/**
 * The colour of the player whose character this is, and whether light or dark text reads
 * better on it. Follows PF2e Styled Chat, so that a character has one colour in both.
 */
function playerColour(actor) {
  const players = game.users?.filter((user) => !user.isGM) ?? [];
  const owner =
    players.find((user) => user.character?.id === actor.id) ??
    players.find((user) => actor.ownership?.[user.id] === CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER) ??
    game.user;
  const css = String(owner?.color?.css ?? owner?.color ?? "");
  const colour = /^#[0-9a-f]{6}$/i.test(css) ? css : "#6b5b4b";
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(colour.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const ink = 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.3 ? "dark" : "light";
  return { colour, ink };
}

const isChatActive = () => !!game.modules.get(CHAT_MODULE_ID)?.active;

/**
 * Gives PF2e Styled Chat the sheet's theme, if the user wants that and it has one by that name.
 * Chat that has been set to no theme is left that way, unless the user has just asked for the sync.
 */
function syncChat({ force = false } = {}) {
  if (!isChatActive() || !getSetting("syncChat", true)) return;
  const theme = currentTheme();
  const choices = game.settings.settings.get(`${CHAT_MODULE_ID}.theme`)?.choices ?? {};
  const current = game.settings.get(CHAT_MODULE_ID, "theme");
  if (current === NO_THEME && !force) return;
  if (theme in choices && current !== theme) {
    game.settings.set(CHAT_MODULE_ID, "theme", theme);
  }
}

/** Recolours every open sheet in place, so that unsaved text and scroll survive. */
function refreshSheets() {
  for (const app of Object.values(ui.windows ?? {})) {
    const form = (app.element?.[0] ?? app.element)?.querySelector?.("form.pss-sheet");
    if (!form) continue;
    const isNPC = form.classList.contains("pss-npc-sheet");
    const own = actorTheme(app.actor);
    const theme = sheetTheme(app.actor);
    const chosen = own ?? (isNPC ? (currentNPCTheme() ?? NO_THEME) : theme);
    const { colour, ink } = playerColour(app.actor);
    form.style.setProperty("--pss-player", colour);
    form.dataset.pssInk = ink;
    form.dataset.pssTheme = theme;
    const small = hasSmallPortrait(app.actor.type);
    form.classList.toggle("has-small-portrait", small);
    form.querySelector(".pss-portrait-toggle")?.setAttribute("aria-pressed", String(small));
    for (const choice of form.querySelectorAll("[role=menuitemradio]")) {
      choice.setAttribute("aria-checked", String((choice.dataset.pssChoice ?? choice.dataset.pssTheme) === chosen));
    }
    form.querySelector(".pss-theme-sync")?.setAttribute("aria-checked", String(getSetting("syncChat", true)));
  }
}

/**
 * Puts the theme for NPCs on one of the system's NPC sheets, or takes it off.
 *
 * It goes on the window's content rather than the form, because Foundry replaces the form
 * on each render. The sheet itself is left alone, so whatever it can do is unaffected.
 */
function applyNPCTheme(app) {
  if (app?.actor?.type !== "npc") return;
  const el = app.element?.[0] ?? app.element;
  const content = el?.querySelector?.(".window-content");
  if (!content || !el.classList.contains("npc")) return;
  // The styled NPC sheet themes itself, except for the system's reduced views, which it
  // passes through: those are recoloured like any other.
  const isStyled = !!content.querySelector(":scope > form.pss-sheet");
  // An actor's own theme belongs to the styled sheet, so PF2e's own sheets do not show it.
  const isOurs = app.options?.classes?.includes("pf2e-styled-sheet");
  const theme = isStyled ? null : ((isOurs ? actorTheme(app.actor) : null) ?? (usesStyledSheet("npc") ? currentNPCTheme() : null));
  el.classList.toggle("pf2e-styled-sheet", isStyled || !!theme);
  content.classList.toggle("pss-npc", !!theme);
  if (!theme) {
    delete content.dataset.pssTheme;
    delete content.dataset.pssInk;
    content.style.removeProperty("--pss-player");
    return;
  }
  const { colour, ink } = playerColour(app.actor);
  content.dataset.pssTheme = theme;
  content.dataset.pssInk = ink;
  content.style.setProperty("--pss-player", colour);
}

function refreshNPCSheets() {
  refreshSheets();
  for (const app of Object.values(ui.windows ?? {})) applyNPCTheme(app);
}

/** Renders the open styled sheets again, for a change that alters what their menus offer. */
function renderStyledSheets() {
  for (const app of Object.values(ui.windows ?? {})) {
    if (app.actor && app.options?.classes?.includes("pf2e-styled-sheet")) app.render(false);
  }
}

function onThemeChange() {
  refreshSheets();
  syncChat();
}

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
  // Per client, so that anyone can go back to the system's sheets without changing them for others.
  for (const [type, key] of Object.entries(USE_SETTINGS)) {
    game.settings.register(MODULE_ID, key, {
      name: `PF2E_STYLED_SHEET.settings.${key}.name`,
      hint: `PF2E_STYLED_SHEET.settings.${key}.hint`,
      scope: "client",
      config: true,
      type: Boolean,
      default: true,
      onChange: () => onSheetChoiceChange(type),
    });
  }
  // Per client: a player's choice of colours is theirs. The sheet's palette button sets
  // the same setting.
  game.settings.register(MODULE_ID, "theme", {
    name: "PF2E_STYLED_SHEET.settings.theme.name",
    hint: "PF2E_STYLED_SHEET.settings.theme.hint",
    scope: "client",
    config: true,
    type: String,
    choices: THEMES,
    default: DEFAULT_THEME,
    onChange: onThemeChange,
  });
  game.settings.register(MODULE_ID, "npcTheme", {
    name: "PF2E_STYLED_SHEET.settings.npcTheme.name",
    hint: "PF2E_STYLED_SHEET.settings.npcTheme.hint",
    scope: "client",
    config: true,
    type: String,
    choices: { [NO_THEME]: "PF2E_STYLED_SHEET.settings.npcTheme.none", ...THEMES },
    default: NO_THEME,
    onChange: refreshNPCSheets,
  });
  game.settings.register(MODULE_ID, "actorThemes", {
    name: "PF2E_STYLED_SHEET.settings.actorThemes.name",
    hint: "PF2E_STYLED_SHEET.settings.actorThemes.hint",
    scope: "client",
    config: true,
    type: Boolean,
    default: true,
    onChange: renderStyledSheets,
  });
  // Set from the sheets themselves, by actor type.
  game.settings.register(MODULE_ID, "smallPortraits", {
    scope: "client",
    config: false,
    type: Object,
    default: {},
    onChange: refreshSheets,
  });
  // Kept on closing a sheet, by actor type.
  game.settings.register(MODULE_ID, "sizes", {
    scope: "client",
    config: false,
    type: Object,
    default: {},
  });
  game.settings.register(MODULE_ID, "syncChat", {
    name: "PF2E_STYLED_SHEET.settings.syncChat.name",
    hint: "PF2E_STYLED_SHEET.settings.syncChat.hint",
    scope: "client",
    config: isChatActive(),
    type: Boolean,
    default: true,
    onChange: () => {
      refreshSheets();
      syncChat({ force: true });
    },
  });
  game.settings.register(MODULE_ID, "makeDefault", {
    name: "PF2E_STYLED_SHEET.settings.makeDefault.name",
    hint: "PF2E_STYLED_SHEET.settings.makeDefault.hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    requiresReload: true,
  });
  game.settings.register(MODULE_ID, "makeDefaultNPC", {
    name: "PF2E_STYLED_SHEET.settings.makeDefaultNPC.name",
    hint: "PF2E_STYLED_SHEET.settings.makeDefaultNPC.hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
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
  const { width, height } = openingSize("character");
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
    static get defaultOptions() {
      const options = super.defaultOptions;
      return foundry.utils.mergeObject(options, {
        classes: [...(options.classes ?? []), "pf2e-styled-sheet"],
        // The Character tab scrolls as one with the attributes panel above it, so
        // `.sheet-content` is its scroller. Listed here so an edit, which re-renders the
        // sheet, does not jump back to the top.
        scrollY: [...(options.scrollY ?? []), ".sheet-content"],
        ...openingGeometry(),
        resizable: true,
      });
    }

    /** Set once the opening geometry has been applied to the element. */
    #positioned = false;

    /**
     * Sizes and centres the window directly on the element, keeping `this.position` in
     * step so that dragging and resizing start from the right numbers.
     */
    #applyOpeningGeometry() {
      const el = this.element?.[0] ?? this.element;
      if (!(el instanceof HTMLElement)) return false;

      const geometry = openingGeometry();
      for (const [key, value] of Object.entries(geometry)) el.style[key] = `${value}px`;
      Object.assign(this.position, geometry);
      return true;
    }

    /**
     * Applied in a `finally` because an exception anywhere in the render chain skips
     * Foundry's own `setPosition`, leaving an unsized window in the corner of the screen:
     * a symptom that points nowhere near its cause. The error itself still propagates.
     * First render only; later ones must not move a window the user has placed.
     */
    async _render(force, options) {
      try {
        await super._render(force, options);
      } finally {
        if (!this.#positioned && this.#applyOpeningGeometry()) {
          this.#positioned = true;
          requestAnimationFrame(() => this.#applyOpeningGeometry());
        }
      }
    }

    activateListeners($html) {
      const html = $html?.[0] ?? $html;

      // The system's Character tab has its own portrait, hidden here. Foundry submits
      // every `[data-edit]` image, so left alone its stale path would compete with a
      // newly picked portrait.
      for (const img of html.querySelectorAll(".sheet-content img[data-edit]")) {
        img.removeAttribute("data-edit");
      }

      super.activateListeners($html);

      // Head the content column with the active tab's name, copied from the nav title the
      // system maintains. Attached after super, so it runs once that has been updated.
      const nav = html.querySelector("nav.sheet-navigation");
      const source = nav?.querySelector(":scope > .panel-title");
      const target = html.querySelector(".pss-content-title > span");
      if (source && target) {
        const mirror = () => {
          target.textContent = source.textContent;
        };
        mirror();
        nav.addEventListener("click", mirror);
      }

      activatePortrait(this, html);
      activateEffectChips(html);
      activateThemeMenu(this, html, (choice) => {
        if (choice.matches(".pss-theme-sync")) {
          game.settings.set(MODULE_ID, "syncChat", !getSetting("syncChat", true));
          return true;
        }
        game.settings.set(MODULE_ID, "theme", choice.dataset.pssTheme);
      });

      if (!this.isEditable) return;

      for (const button of html.querySelectorAll("[data-pss-step]")) {
        button.addEventListener("click", () => {
          const slug = button.closest("[data-pss-condition]")?.dataset.pssCondition;
          if (!slug) return;
          if (Number(button.dataset.pssStep) < 0) return this.actor.decreaseCondition(slug);
          const max = this.actor.system.attributes[slug]?.max;
          return this.actor.increaseCondition(slug, max ? { max } : {});
        });
      }

      // The name is a textarea only so that long names wrap; Enter commits it.
      html.querySelector("textarea.pss-name")?.addEventListener("keydown", (event) => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        event.currentTarget.blur();
      });
    }

    async close(options) {
      rememberSize(this);
      return super.close(options);
    }

    /** Players with limited permission keep the system's deliberately reduced sheet. */
    get template() {
      const template = super.template;
      if (template.endsWith("/limited.hbs")) return template;
      return `modules/${MODULE_ID}/templates/character-sheet.hbs`;
    }

    /**
     * Adds only what the system's context lacks, under `pss` so nothing can collide.
     */
    async getData(options) {
      const data = await super.getData(options);
      const actor = this.actor;
      const { attributes, abilities, details, build } = actor.system;
      const hp = attributes.hp;
      const hpRatio = hp.max ? hp.value / hp.max : 0;
      const land = data.speeds?.find((s) => s.slug === "land");
      const shield = attributes.shield;
      const shieldPct = (value) =>
        shield?.hp?.max ? Math.round(Math.min(Math.max(value / shield.hp.max, 0), 1) * 100) : 0;

      data.pss = {
        saveIcons: SAVE_ICONS,
        theme: sheetTheme(actor),
        own: ownTheme(this),
        smallPortrait: hasSmallPortrait(actor.type),
        effects: activeEffects(actor),
        player: playerColour(actor),
        chat: { active: isChatActive(), sync: getSetting("syncChat", true) },
        themeGroups: themeMenu(),
        hpPct: Math.round(Math.min(Math.max(hpRatio, 0), 1) * 100),
        hpLow: hp.max > 0 && hpRatio <= 0.25,
        speed: { value: land?.value ?? 0, breakdown: land?.breakdown ?? "" },
        moves: data.speeds?.filter((s) => s !== land && (s.value || s.action)) ?? [],
        shield: {
          pct: shieldPct(shield?.hp?.value ?? 0),
          thresholdPct: shieldPct(shield?.brokenThreshold ?? 0),
          carried: actor.itemTypes?.shield?.[0]?.name,
        },

        // PF2e stores only modifiers; the score shown above each is 10 + twice that.
        abilities: Object.entries(abilities).map(([slug, { mod, label, shortLabel }]) => ({
          slug,
          label,
          shortLabel,
          mod,
          score: 10 + mod * 2,
          key: details.keyability?.value === slug,
          apex: build?.attributes?.apex === slug,
          apexOption: data.apexAttributeOptions?.includes(slug) ?? false,
        })),

        // `max` is read from the actor because doomed lowers the maximum for dying.
        conditions: Object.entries(CONDITION_ICONS).map(([slug, icon]) => {
          const max = attributes[slug]?.max ?? (slug === "wounded" ? 3 : 4);
          const value = Math.min(attributes[slug]?.value ?? 0, max);
          return { slug, icon, max, value, pips: Array.from({ length: max }, (_, i) => i < value) };
        }),

        iwr: ["immunities", "weaknesses", "resistances"].map((slug) => ({
          slug,
          title: `PF2E.${slug.charAt(0).toUpperCase()}${slug.slice(1)}Label`,
          entries: data.data.attributes[slug] ?? [],
        })),

        effectCount:
          (actor.conditions?.active?.length ?? 0) + (actor.itemTypes?.effect?.length ?? 0),
      };
      return data;
    }
  }

  const Actors = foundry.documents?.collections?.Actors ?? globalThis.Actors;
  if (typeof Actors?.registerSheet !== "function") {
    console.error(`${MODULE_ID} | Actors.registerSheet is unavailable — not registering.`, Actors);
    return;
  }

  const makeDefault = getSetting("makeDefault", true);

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
  sheetPairs.character = { id: SHEET_ID, styled: StyledCharacterSheetPF2e, system: SystemSheet };
  applySheetChoice("character");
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

let npcSheetRegistered = false;

/**
 * Builds and registers the NPC sheet. The timing is as for the character sheet.
 *
 * It extends the system's NPC sheet and swaps the template, so rolls, elite and weak,
 * attacks generated from weapons, spells and inventory are all inherited.
 *
 * @param {"setup"|"ready"} phase
 */
function registerNPCSheet(phase) {
  if (npcSheetRegistered) return;
  // By its own id only: the system also registers a simple NPC sheet, with less to extend.
  const SystemSheet = CONFIG.Actor?.sheetClasses?.npc?.["pf2e.NPCSheetPF2e"]?.cls;
  const Actors = foundry.documents?.collections?.Actors ?? globalThis.Actors;
  if (!SystemSheet || typeof Actors?.registerSheet !== "function") {
    if (phase === "ready") console.error(`${MODULE_ID} | PF2e's NPC sheet was not found; the styled one is unavailable.`);
    return;
  }

  class StyledNPCSheetPF2e extends SystemSheet {
    /** Whether numbers are fields to edit, rather than things to roll. Kept while the window is open. */
    #editing = false;

    static get defaultOptions() {
      const options = super.defaultOptions;
      return foundry.utils.mergeObject(options, {
        classes: [...(options.classes ?? []), "pf2e-styled-sheet"],
        ...openingSize("npc"),
        resizable: true,
      });
    }

    async close(options) {
      rememberSize(this);
      return super.close(options);
    }

    /** Looting a dead NPC, and limited permission, keep the system's own reduced views. */
    get template() {
      const template = super.template;
      if (!template.endsWith("/npc/sheet.hbs")) return template;
      return `modules/${MODULE_ID}/templates/npc-sheet.hbs`;
    }

    async getData(options) {
      const data = await super.getData(options);
      const { actor } = this;
      const { attributes, traits } = actor.system;
      const { hp } = attributes;
      const ratio = hp.max ? Math.min(Math.max(hp.value / hp.max, 0), 1) : 0;

      data.pss = {
        saveIcons: SAVE_ICONS,
        theme: sheetTheme(actor),
        own: ownTheme(this),
        follows: !actorTheme(actor) && !currentNPCTheme(),
        smallPortrait: hasSmallPortrait(actor.type),
        effects: activeEffects(actor),
        player: playerColour(actor),
        themeGroups: themeMenu(),
        editing: this.isEditable && this.#editing,
        isGM: game.user.isGM,
        scale: !!game.modules.get(SCALE_MODULE_ID)?.active,
        hpPct: Math.round(ratio * 100),
        hpLow: hp.max > 0 && ratio <= 0.25,
        isDown: hp.max > 0 && hp.value <= 0,
        effectCount: (actor.conditions?.active?.length ?? 0) + (actor.itemTypes?.effect?.length ?? 0),
        hasSkills: Object.values(data.data.skills ?? {}).some((skill) => skill.visible),
        hasLanguages: !!(data.languages?.length || data.data.details.languages?.details),
        traits: (traits.value ?? [])
          .map((slug) => ({
            label: game.i18n.localize(CONFIG.PF2E.creatureTraits[slug] ?? slug),
            description: CONFIG.PF2E.traitsDescriptions[slug] ?? null,
          }))
          .sort((a, b) => a.label.localeCompare(b.label, game.i18n.lang)),
        iwr: ["immunities", "weaknesses", "resistances"].map((slug) => ({
          slug,
          title: `PF2E.${slug.charAt(0).toUpperCase()}${slug.slice(1)}Label`,
          entries: data.data.attributes[slug] ?? [],
        })),
      };
      return data;
    }

    activateListeners($html) {
      super.activateListeners($html);
      const html = $html?.[0] ?? $html;
      if (!html.classList.contains("pss-npc-sheet")) return;

      activatePortrait(this, html);
      activateEffectChips(html);
      mirrorScaleMarks(html);
      html.querySelector(".pss-share-art")?.addEventListener("click", () => shareArt(this.actor));
      activateThemeMenu(this, html, (choice) => {
        game.settings.set(MODULE_ID, "npcTheme", choice.dataset.pssChoice);
      });

      const toggle = html.querySelector(".pss-edit-toggle");
      toggle?.addEventListener("click", () => {
        this.#editing = !this.#editing;
        html.classList.toggle("is-editing", this.#editing);
        toggle.setAttribute("aria-pressed", String(this.#editing));
      });
    }
  }

  const makeDefault = getSetting("makeDefaultNPC", true);
  try {
    Actors.registerSheet(MODULE_ID, StyledNPCSheetPF2e, {
      types: ["npc"],
      makeDefault,
      label: game.i18n.localize("PF2E_STYLED_SHEET.npcSheetName"),
    });
  } catch (err) {
    console.error(`${MODULE_ID} | NPC sheet registration threw:`, err);
    return;
  }
  npcSheetRegistered = !!CONFIG.Actor.sheetClasses?.npc?.[NPC_SHEET_ID];
  sheetPairs.npc = { id: NPC_SHEET_ID, styled: StyledNPCSheetPF2e, system: SystemSheet };
  applySheetChoice("npc");
}

Hooks.on("updateUser", (_user, changes) => {
  if (!("color" in changes || "character" in changes)) return;
  refreshNPCSheets();
});

// Called for every subclass of ActorSheet, on each render.
Hooks.on("renderActorSheet", (app) => {
  if (app.actor?.type in USE_SETTINGS) shownActors.add(app.actor);
  applyNPCTheme(app);
});

Hooks.on("closeActorSheet", (app) => openMenus.delete(app));

/** Lists the themes under headings, which the setting's plain list of choices cannot express. */
function groupThemes(select) {
  if (!select || select.querySelector("optgroup")) return;
  const selected = select.value;
  const options = new Map([...select.options].map((option) => [option.value, option]));
  for (const [group, slugs] of Object.entries(THEME_GROUPS)) {
    const optgroup = document.createElement("optgroup");
    optgroup.label = game.i18n.localize(`PF2E_STYLED_SHEET.themeGroups.${group}`);
    optgroup.append(...slugs.map((slug) => options.get(slug)).filter(Boolean));
    select.append(optgroup);
  }
  select.value = selected;
}

Hooks.on("renderSettingsConfig", (_app, element) => {
  const root = element?.[0] ?? element;
  const select = root?.querySelector?.(`select[name="${MODULE_ID}.theme"]`);
  if (!select) return;
  groupThemes(select);
  groupThemes(root.querySelector(`select[name="${MODULE_ID}.npcTheme"]`));

  // Saving this window writes every setting in it, so a chat theme left showing its old
  // value would undo the sync. Moving it along also lets the user see it, and change it.
  const sync = root.querySelector(`[name="${MODULE_ID}.syncChat"]`);
  const chat = root.querySelector(`select[name="${CHAT_MODULE_ID}.theme"]`);
  if (!sync || !chat) return;
  const follow = (event) => {
    if (chat.value === NO_THEME && event.currentTarget !== sync) return;
    if (sync.checked && [...chat.options].some((option) => option.value === select.value)) chat.value = select.value;
  };
  select.addEventListener("change", follow);
  sync.addEventListener("change", follow);
});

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
  registerNPCSheet("setup");
});

Hooks.once("ready", () => {
  if (game.system.id === "pf2e") {
    registerSheet("ready");
    registerNPCSheet("ready");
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
