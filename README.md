# PF2e Styled Character Sheet

Alternate Pathfinder 2e sheets for characters and NPCs, with headings in the player's colour, the
navigation down the side, and 22 themes.

**Rolls, strikes, spells, feats and inventory are the system's own.** This is a reskin
of the frame, not a reimplementation.

![The Character tab in Player Colours, the default theme](screenshots/character.png)

| Actions, in Crimson | Spellcasting, in Arcane | Inventory, in Parchment |
|---|---|---|
| [![Actions tab](screenshots/actions.png)](screenshots/actions.png) | [![Spellcasting tab](screenshots/spellcasting.png)](screenshots/spellcasting.png) | [![Inventory tab](screenshots/inventory.png)](screenshots/inventory.png) |

There are [22 themes](#themes), and a matching [NPC sheet](#npc-sheets).

<sub>Screenshots are of a made-up character in a preview page outside Foundry, so small details may
differ in your world. The character art and icons in them come from the PF2e system and belong to their
owners; they are not part of this module.</sub>

## Install

Foundry → *Add-on Modules* → *Install Module* → **Manifest URL**:

```
https://raw.githubusercontent.com/xKillerbees/pf2e-styled-character-sheet/refs/heads/main/module.json
```

Characters and NPCs then use the styled sheets, except those that already have a sheet chosen.

- **One actor:** open the sheet → the ⚙ *Sheet* button in the window header → *PF2e Styled
  Character Sheet*, *PF2e Styled NPC Sheet*, or PF2e's own.
- **Only you:** if you don't like the styled sheets, choose *Go back to PF2e's standard sheet* at the
  bottom of the palette menu, or untick *Styled character sheets* or *Styled NPC sheets* in this
  module's settings. That applies to every character or NPC, at once, and changes nothing for anyone
  else. Tick them to come back.
- **Everyone:** to keep PF2e's sheets as the default, untick *Use as default character sheet* or
  *Use as default NPC sheet* in this module's settings, and reload.

Sheets open at the size you last left one at.

It registers alongside the system sheet rather than replacing it, so you can switch
back per-actor at any time.

## How it works

The design decision that makes this maintainable: it **subclasses the system's own
`CharacterSheetPF2e`** and swaps the template. The replacement re-includes PF2e's own
tab partials verbatim:

```hbs
{{> (resolvePath "templates/actors/character/tabs/inventory.hbs")}}
```

So the inventory tab *is* PF2e's inventory tab. When the system adds a feature or
fixes a bug in a tab, this sheet gets it for free.

This is possible because PF2e 8.x still builds on ApplicationV1 —
`ActorSheetPF2e extends fav1.sheets.ActorSheet` — where the template is a single
overridable getter. A from-scratch sheet would mean reimplementing thousands of lines
of strike, spellcasting and crafting logic, and silently losing a feature every time
one was missed.

### Contracts that must not be broken

If you edit `templates/character-sheet.hbs`, these are load-bearing:

| | why |
|---|---|
| `crb-style` on the `<form>` | the system's partials are styled through it |
| `nav.sheet-navigation` + `.sheet-content` | the tab controller is configured with exactly those selectors |
| `.panel-title` and `a[data-action=manage-tabs]` as direct children of the nav | the system looks them up while rendering, and throws without the title |
| `data-tab` values | must match the tab partials' own names |
| `sidebar` on `.pss-attributes` | the system finds the initiative link through `.sidebar`, to disable it outside an encounter |
| one field per `name` | Foundry submits duplicates as an array |

`limited`-permission actors deliberately fall through to the system's own limited
sheet. That view is intentionally reduced, and reimplementing it risks showing data
the sheet shouldn't.

### Styling

`styles/sheet.css` is scoped entirely under `.pf2e-styled-sheet`, the class added in
`defaultOptions`. Selecting the system sheet on another actor leaves it untouched;
nothing here is global.

It's injected as an unlayered `<link>` from `scripts/module.js` rather than declared
in `module.json`. Foundry v13+ puts manifest-declared styles in a CSS cascade layer,
and unlayered rules beat layered ones *ahead of specificity* — this has to override
the system's own sheet CSS, which applies throughout because the template reuses
PF2e's partials.

Inside the tab partials, only **variable overrides** are used wherever the system
exposes one. Prefer adding a variable override over writing a rule against PF2e's
internal markup — the latter is what makes custom sheets rot across releases.

The corner brackets (`.pss-bracketed`) are eight background gradients rather than
pseudo-elements: `::before`/`::after` only give two corners, the panels need four, and
both pseudos stay free for content. `--arm` sets their length.

The sheet adapts to its window through a container query. Below 940px the portrait
moves under the navigation; below 660px it is hidden and the navigation becomes icons.

## Themes

![All 22 themes](screenshots/themes.png)

- **Player colours:** Player Colours (the default) and Player Colours, Night, with headings in the colour of the character's player
- **Dark:** Gilded, Crimson, Arcane, Verdant, Frost, Obsidian
- **Light:** Parchment, Rulebook, Marble
- **More:** Stained Glass, Wax Seal, Field Journal, High Contrast
- **Inspired by [PF2e Dorako UI](https://github.com/Dorako/pf2e-dorako-ui):** Baldur's Gate (Brown and Blue), Foundry Dusk, Discord (Dark and Light), Crusade, Exile

These are the themes of [PF2e Styled Chat](https://github.com/xKillerbees/pf2e-styled-chat), under the same names.
If that module is active, picking a sheet theme sets the chat theme too. To choose them
separately, untick *Use the same theme for chat* in the palette menu or the settings. Chat set to
*None* stays that way.

Pick one from the palette button at the foot of the sheet's navigation, or in *Game Settings → Configure
Settings → PF2e Styled Character Sheet → Sheet theme*. They are the same setting, kept
per browser, so each player chooses their own.

### A theme for one character or NPC

Tick *Own theme for this character* (or *this NPC*) at the top of the palette menu, then pick.
The theme is saved on the actor, so its styled sheet opens that way for everyone, whatever they
use elsewhere. It needs permission to edit the actor, and it never changes the chat theme.
Untick it to go back.

To see your own themes throughout, untick *Show themes set on single actors* in the settings.
If you can't edit the actor, that choice is in its palette menu too.

## Large or small portrait

![The character sheet with a large portrait, in Gilded](screenshots/large-portrait.png)

Right-click the portrait, or use the button with four arrows, to switch. On a character, a small
portrait sits under the navigation, and a large one has a column of its own; small is the default.
On an NPC, large is the default, and small shrinks the left column to icons. Each is remembered
separately, in your browser. Narrow windows are always laid out the small way, so widen the
window first if there is no button.

## NPC sheets

There are two ways to restyle NPCs. Both use the *NPC sheet theme* setting, which is per
browser, separate from the character sheet's theme, and does not affect chat.

### The styled NPC sheet

![The styled NPC sheet in Player Colours](screenshots/npc-sheet.png)

A new layout, for running a creature in play.

- AC, saves, Perception, initiative and hit points stay in view on every tab.
- Click a number to roll it. The pencil button turns the numbers into fields and brings out the
  edit, add and delete controls; while it is off, empty sections are hidden.
- Conditions and effects are listed under the hit points on every tab. Click one to open the
  Effects tab. The character sheet lists them on its Character tab.
- *Show art to players*, the eye button under the tabs, opens the portrait on everyone's screen. Players
  see the name with it only if they have permission to. GM only.
- At 0 hit points the bar is hatched and the portrait goes grey.
- Hit points accept `-12` or `+5` as well as a new total.
- Attacks and actions have the wide column, with defences, skills and senses beside them.
- With [PF2e See Simple Scale Statistics](https://foundryvtt.com/packages/pf2e-see-simple-scale-statistics)
  active, its *Mark stats* toggle is at the right of the traits, and its colours, borders, tooltips and
  warnings work as on PF2e's sheet. As there, it leaves elite and weak creatures unmarked.

Attacks, actions, spells, inventory, effects and notes are PF2e's own partials, and every roll
goes through the system. Players looting a dead NPC, or with limited permission, still get PF2e's
reduced views. Without an NPC theme it uses the character sheet's.

### PF2e's own NPC sheets, recoloured

![PF2e's NPC sheet in Crimson, Rulebook and Frost](screenshots/npc.png)

An NPC theme also colours PF2e's NPC sheets, including the simple sheet, the reduced one that
players see, and the loot view of a dead NPC. Only colours and fonts change, not the layout. The
setting starts at *None*, which leaves those sheets exactly as PF2e made them.

The module adds a class and a theme attribute when one is rendered (`applyNPCTheme` in
`scripts/module.js`), and section 10 of `styles/sheet.css` does the rest.

## Adding a theme

A theme is a block of `--pss-*` variables under `[data-pss-theme="…"]` in
`styles/sheet.css`. To add one, copy a block, add its slug to `THEME_GROUPS` in
`scripts/module.js`, and name it under `themes` in `lang/en.json`. A light theme also
goes in the selector of the block shared by the light themes. Keep slugs the same as in
PF2e Styled Chat, since that is how the two are matched.

HP, conditions, proficiency ranks and item rarities keep their hues in every theme,
because there the colour is the information; the light themes use darker shades. Cinzel and
Cinzel Decorative are bundled in `fonts/`, under the SIL Open Font License. The palettes
listed as inspired by PF2e Dorako UI come from it, copyright (c) 2022 Dorako, MIT licensed;
its art is not included. Baldur's Gate, Discord, Foundry and the other names belong to
their owners, who have nothing to do with this module.

`hotReload` is declared for `.css` and `.hbs`, so edits apply without restarting
Foundry.

## Editing notes

1. **Registration is a hook race.** PF2e calls `registerSheets()` from inside its own
   `Hooks.once("setup")`, and Foundry evaluates module scripts *before* the system's —
   so a module's `setup` listener fires first and finds the registry empty.
   Registration is attempted at `setup` and retried at `ready`.
2. **The sheet label must be localised at registration.** Foundry does not localise
   that field, so passing an i18n key puts the literal key in the sheet picker.
3. **`crb-style` is also a layout**, not just partial styling. It assigns the system's
   named grid areas to elements such as `aside`, so the frame resets `grid-area`.

### The Character tab

The panel above PF2e's own Character tab is this module's markup. It replaces the
system's sidebar, so everything in that sidebar has to be offered here: defenses,
hit points, stamina and resolve, conditions, saves, class DCs, immunities, weaknesses
and resistances, and special resources. Perception, senses and the initiative statistic
sit under the portrait, on every tab.

Its parts sit side by side and wrap when they run out of room, so a wide window shows more
rather than wider gaps. The lists of attacks, actions, feats and effects become two columns.

Speeds and languages are at the foot of the navigation. The system's own sections for
them are hidden, and the one for languages returns below 940px, where the navigation has
no room. Speeds other than land, with the rolls to climb and swim, are also in the
Speed tile at the top of the Character tab.

The shield in hand is under the hit points. PF2e decides when it is broken from its hit points.

Controls carry the system's own hooks, such as `data-action="roll-check"` with a
`data-statistic`, so the inherited handlers run them. **If you add one, copy its hook
from the system's `sidebar.hbs`**: without the right `data-action` it renders fine and
does nothing when clicked.

The exception is the − and + on dying, wounded and doomed, handled in `module.js`. The
system's `adjust-condition-value` only increases on a left click, and treats anything
other than dying as wounded.

## Layout

```
pf2e-styled-character-sheet/
├── module.json
├── scripts/module.js                 sheet subclass, registration, style injection
├── templates/character-sheet.hbs     the frame; content is PF2e's own partials
├── templates/npc-sheet.hbs           the NPC frame, vitals and Main tab
├── styles/sheet.css                  dark gilded treatment, scoped to the sheet
├── fonts/                            Cinzel and Cinzel Decorative, with their licences
├── screenshots/                      for this page only, not in the release
└── lang/en.json
```

MIT; the fonts are under the SIL Open Font License. No system code or assets are redistributed in the module; PF2e's partials are referenced at
runtime, not copied.
