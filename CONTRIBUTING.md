# Contributing

These rules are for people and agents changing tw-fade itself. They don't ship in the npm package. The build commands and source layout are in the [README](./README.md#contributing), and the demo's are in the [demo code map](./demo/README.md).

## Rules and what enforces them

`npm test` runs every check in this table, except where the last column says otherwise.

| Rule | Enforced by |
| --- | --- |
| Give `color-mix()` fixed percentages in demo CSS. Animate a blur to `blur(0)`, never to `none`. The blur crashes WebKit on Linux. An earlier check recorded the percentage as a WebKit crash. | `test/demo-css.test.mjs` for `demo/styles/`. It cannot follow a transition set through a variable. |
| In a browser check, wait for a state with `reachesState()` from `build/wait-for-state.mjs`. Don't add a fixed delay. | `test/browser-check-waits.test.mjs` |
| Name only files that are in the repo. When you delete or rename one, update everything that names it. | `test/code-hygiene.test.mjs` for paths with a folder in source, scripts, demo files and `.gitattributes`. `test/docs-contract.test.mjs` for links in the docs. |
| When you retire an option or class name, remove it from the current docs and add it to the forbidden list. | `test/docs-contract.test.mjs` catches names already on the list. Nothing checks that a new one was added. |
| Edit the sources, then rebuild. Never edit `dist/tw-fade.css` or a generated demo file by hand. | `test/plugin.test.mjs` and `test/demo-artifacts.test.mjs`. Nothing checks `demo/torph.js`, which is a vendored library. |
| Merge to `main` only after CI passes. | A GitHub ruleset on `main`. It refuses a merge or push until the `test` job has passed on that commit. |

## When you are corrected

1. Fix the mistake.
2. If the rule is not in the table, add it with what enforces it.
3. If the rule was already there and nothing enforces it, add the enforcement in the same change. Prefer a design that makes the mistake impossible, then a check whose error names what to use instead.
4. Before committing a new check, put a real past mistake back and confirm the check fails.
5. Delete a rule once its mistake can't happen.
