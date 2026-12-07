# Reviewing a change to Maya

For whoever reviews a change here: the Autoreviewer, Devin Review, a CI reviewer, the IDE's
review agent, a person. Read the change (its diff against its base, the tests it adds or should
have, what it touches, and the ticket when there is one), then answer these five questions, in
this order, with `file:line` references. Review the code, not the ticket's wording.

1. **Hard rules.** The ones in `AGENTS.md`. A violation is critical even when CI is green.
2. **Intent.** Question the initial intent. Does the change do what the ticket asked, no more and
   no less? Given what the code shows, was the ticket the right ask? Name what goes beyond it or
   falls short of it.
3. **Duplication.** Did the author implement what the codebase, or `../songbird` (reuse is through `@shared/…`), already had? Search the code
   before you claim one, and name the existing one: a copy of shared code, a new mechanism beside
   an existing one, two routes to the same state.
4. **Architecture.** Were the patterns the code follows broken? The layering, the protocol boundary (every command and event is declared in Rust and reaches TypeScript through the generated `defs.ts`, never a hand-typed wire shape or a side channel), how state flows (Rust owns it), where logic lives (Rust; TypeScript renders and forwards), and songbird's architecture at the twin path (`lit_ui/`, `rust/crates/<category>/`, `utils/`).
5. **Performance.** Were performance challenges created? Hot paths made slower, work on every
   render or frame, unbounded growth, blocking where it hurts, a probe or poll that runs when
   nothing listens.

Then weigh the **untested risk**: how much could be wrong that the tests and CI would not catch,
given the change's size, what it touches (a core path, persistence, the protocol, shared code
other work builds on) and how it was tested. A change other work builds on is a trunk: rank it
first and call for a human; a leaf gets a lighter pass.

Report a risk (very-high, high, medium-high, medium, medium-low, low), one or two sentences of
why a reader scans in a table, a short paragraph per question (or "None found"), and a
recommendation (merge, needs-changes, needs-human). Only findings you are sure of: a false
positive costs more than a miss. Do not flag style, formatting, import order or unchanged code.
