# Churnaut website

Static site. No build step and no dependencies: open `index.html`, or upload the folder to any static host.

| File | What it does |
|---|---|
| `index.html` | All copy and structure. Reads top to bottom with scripts off. |
| `css/site.css` | Layout, type, the soft DOM buttons, and the still version used when WebGL is missing. |
| `js/light.js` | The one lamp. Slabs and buttons all read their light from here. |
| `js/gel.js` | The material's physics: a damped spring membrane, on the CPU so real text can ride on it. |
| `js/optics.js` | Shaders. `OPAL` is the material. |
| `js/surface.js` | Turns DOM elements into relief (`data-raise`, `data-well`, `data-ink`, `data-join`, `data-lit`). |
| `js/mark.js` | Grows each visitor's mark from their name. Also draws the logo. |
| `js/main.js` | The form, the six channels, buttons, email links. |
| `lab/index.html` | Material prototype with all three art directions. Not linked from the site; leave it out when you deploy. |

Add `?nogl` to the address to see the version without WebGL.

## The three directions

1. **Opaline (built).** Cast jade opal. Cool light scatters off the skin, warm light passes through where it is thin. Pressing it makes it thinner, so a dent fills with lamp light.
2. **Nubuck.** Brushed suede that keeps the track of every stroke. Lovely grain, but it swallows light, so a press barely reads.
3. **Blind emboss.** Thick cotton paper under a raking lamp. Precise, but grey on grey, and too close to neumorphism.

Opaline won because it is the only one where the deformation makes the light, which is the product idea: the change of shape is the message.

## Check before launch

- `https://cdn.churnaut.com/c.js` and `data-site` in the setup snippet are placeholders.
- `og:image` needs an absolute URL once the domain is live.
- Fonts load from Google's servers. Self-hosting them is one file and two lines in `css/site.css`.
- These lines were inferred, not supplied: the definition of a "resolve", visitors without a link seeing the normal site, and what a Scout AI summary contains.
