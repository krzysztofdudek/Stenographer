# Working on Stenographer

Before you write code for a feature or a change, open the skill drawing-board. Say so in every order that hands such work on. Design: `docs/design.md`. Architecture: `docs/architecture.md`. Law: `.lawcheck/`, checked by [Lawcheck](https://github.com/krzysztofdudek/Lawcheck); the skills are [DrawingBoard](https://github.com/krzysztofdudek/DrawingBoard) and [ProvingGround](https://github.com/krzysztofdudek/ProvingGround). Whoever writes code does not touch the law, new types included.

Before you speed up, mend, move or take away a test, or touch the simulator in `sim/`, open the skill proving-ground. Say so in every order that hands such work on.

Nobody plants faults or mistakes on purpose here, not in the code, the tests or the design, also where a skill asks for them. Everything else in the skills holds.

No test, contract, demo or agent opens a window, shows a notification or takes the focus on a computer somebody works on. The made-up app starts hidden there. What needs a visible window is collected and tried once, at a time that person agreed to.
