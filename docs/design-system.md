# The design system

How sitesquatch.dev looks, and how to add to it without asking anybody. The values are in
`site/src/styles/site.scss`, the colors' reasons are in [palette.md](palette.md), and this page has
the rules. The dev server's own pages (`packages/ssqch/src/serve/overlay.css` and `not-found.html`)
follow them too, with their own small stylesheets, because they appear on other people's sites.

## On one page

- **Answer first, then smile.** A label, a button, or an error says exactly what it does. The joke
  goes in the sample data, a kicker, or a caption.
- **Quiet page, loud sign.** Most of a screen is `--background` and `--chrome`. The strong color
  goes to the one thing to do next.
- **Never color alone.** Added, removed, wrong, and selected each have a word, an icon, or a shape
  as well.
- **Use the scales.** Gaps are `--space-1` to `--space-16`, corners are `--radius-sm`, `-md`, and
  `-lg`, and nothing is smaller than 13px.
- **Big enough to press.** Buttons, fields, and menu links are at least `--control` (44px) high.
- **Both modes, and a phone.** Every screen works in light, in dark, and at 375px.

## Choosing a value

Pick a gap by how closely two things belong together.

| Between | Step |
| --- | --- |
| Parts of one thing, such as an icon and its word | `--space-1`, `--space-2` |
| Neighbors, such as two buttons | `--space-3` |
| Cards in a grid | `--space-4` |
| A card's edge and what's in it | `--space-5` |
| Separate ideas, such as two fields in a form | `--space-6` |
| Columns | `--space-8` |
| Sections | `--space-12`, `--space-16` |

Corners: `--radius-sm` for code and tags, `--radius-md` for controls, `--radius-lg` for cards and
terminals. Signs, callouts, and photographs are square, because cut wood and paper are.

Type: `--display` (Caprasimo) is for headlines and measurements, and it's never bold. `--label`
(National Park) is for what you press, and for kickers. `--body` is for reading, and `--mono` is for
code and commands. Capitals are for kickers and callout titles.

## Names

- A token is named for its job (`--marker`, `--selected`), not its color. The few named for a color
  (`--pine`, `--orange`, `--gold`, `--avocado`) are the palette itself.
- A class is named for the object (`.permit`, `.sign`), and a variation is a second word
  (`.button.quiet`). State comes from the element (`:checked`, `[aria-current]`, `[hidden]`), so
  what's on the screen and what a screen reader says can't disagree.
- An icon's class is its file's name: `.icon-copy` is `site/src/assets/icons/copy.svg`.

## The parts

| Part | Use it for | Right | Wrong |
| --- | --- | --- | --- |
| `.button` | The thing to do next. One to a section. | Build your first site | Two filled buttons side by side |
| `.button.quiet` | The reasonable alternative | Read the docs | The only button in a section |
| `.button.compact` | Beside a command | Copy | A page's main action |
| `.sign` | Going to another page | From Hugo | Submitting a form |
| `.choice` | Picking one of a few, with its input inside | A row you can press anywhere | A bare radio button beside its text |
| `.permit` | One command to copy | `npm install --save-dev ssqch` | A paragraph |
| `.terminal` | What ssqch really printed | A real run, with `...` for cut lines | Output you made up |
| `.highlights` | Short answers below the headline, each with a link to the details | A build time linked to its benchmark | A second row of buttons |
| Cards (`.pack`, `.sites`, `.campsites`) | Things of one kind, side by side | Three examples | A box around a single paragraph |
| `.tag` | What happened to a page | An icon and "Removed" | A red dot |
| Callouts (`> [!NOTE]`) | What a reader would regret missing | "Everything in the output folder is replaced." | A second introduction |

`.choice` and `.tag` are in `field-report.scss`, which only that page loads (`stylesheet:` in its
front matter). Move one to `site.scss` when a second page needs it.

**Buttons** sink 2px while they're pressed. A label starts with a verb, in sentence case. When a
press has a result, the button says so ("Copied"). A button with only an icon has an `aria-label`,
and one that switches something updates the label with the icon.

**Tables** are plain Markdown tables. Put the name in the first column, as code when it's something
you type. On a phone, up to three columns stack: the name, then the rest of its row. The build
labels the middle cell with its column's heading (`site/lib/tables.ts`). Four columns or more scroll
sideways, with a shadow at the edge. The mistake to avoid is a fourth column holding a sentence.

**Dialogs** are for search and the phone's menu, which are needed from every page. Use a real
`<dialog>` with `showModal()`, so Escape closes it and focus goes back where it was. Give it an
`aria-label` and a visible Close button, and let a press on the backdrop close it. Anything that
fits on the page goes on the page.

**Empty and failed states** say what happened, then what to do. `No pages match “bigfoots”. Try a
shorter word.` "Nothing here" leaves the reader stuck. When something can't load, link to another
way to the same answer, as the search does with the reference.

**Focus** is a 3px ring in `--marker`, 2px outside the control, the same everywhere. Never remove
it. A sign's cut corners would clip the ring, so a sign gets an underline too.

## A checklist for a new screen

- [ ] The heading says what the screen is. The joke, if there is one, comes second.
- [ ] One filled button in each section.
- [ ] Every size is a token or one of the type sizes (`site/tests/scale.test.ts`).
- [ ] Every new pair of text and background is in `site/tests/contrast.test.ts`.
- [ ] You can press everything at 375px, and nothing makes the page scroll sideways.
- [ ] Tab reaches everything, in order, and you can see where you are.
- [ ] It has been looked at in light and dark, with its empty and failed states.
- [ ] It reads with JavaScript off.

## Changing the system

1. Try what's here first. A part that's nearly right is usually right.
2. If a value is missing, add the token to `:root` in `site.scss` with the job it does, and to the
   list in `site/tests/scale.test.ts`. A color is a `light-dark()` pair, and its pairs go in
   `site/tests/contrast.test.ts`.
3. If a part is missing, add its row above, with a right and a wrong use.
4. Build the site before and after and run `ssqch diff` on the two. Only the pages you meant to
   change should be listed.
5. Say in the pull request what the old way couldn't do. A new token that one page uses is a sign to
   look again.
