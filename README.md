# poker-timer
A simple poker timer.

Counts down each level and raises the blinds when time runs out, for fast home games.

## Settings

| Setting | Default |
| --- | --- |
| Starting small blind | 10 (big blind is always double) |
| Multiply blinds by | 2 |
| Minutes per level | 5 |

Players can change these under **Settings**, and the browser remembers them. To change the defaults, edit `DEFAULTS` at the top of `app.js`.

## Keyboard

Space starts and pauses, the left and right arrows change level, and F toggles full screen.

## Publishing on GitHub Pages

Push to GitHub, then open **Settings > Pages**, choose **Deploy from a branch**, and pick your main branch and the `/ (root)` folder. There is no build step.

The Archivo font is included under the SIL Open Font License (`fonts/OFL.txt`).
