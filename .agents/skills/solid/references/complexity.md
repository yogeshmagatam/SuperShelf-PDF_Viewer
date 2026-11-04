# Managing Software Complexity Reference Guide

Complexity is the single greatest impediment to software maintainability and velocity.

---

## 1. Essential vs. Accidental Complexity (Brooks)

- **Essential Complexity**: Inherent to the business domain itself (e.g., computing progressive tax brackets, rendering PDF cryptographic streams). It cannot be removed without simplifying business requirements.
- **Accidental Complexity**: Created by our choice of architecture, tools, over-engineering, or lack of discipline (e.g., 8-layer indirection, custom state machines where a boolean suffices).

---

## 2. The Core Guiding Axioms

### YAGNI (You Aren't Gonna Need It)
- Do not add functionality or speculative abstractions until current requirements demonstrably require them.
- Avoid designing for "future flexibility" that has not been requested; the future almost never arrives in the shape you anticipated.

### KISS (Keep It Simple, Stupid)
- The simplest solution that completely satisfies current tests and constraints is always the superior solution.
- Prefer explicit code over clever metaprogramming or obscure runtime magic.

### DRY (Don't Repeat Yourself) & The Rule of Three
- Duplicate logic creates maintenance hazards when requirements evolve.
- **However**: Duplication is far cheaper than the wrong abstraction.
- **Rule of Three**: Allow code to be duplicated once or twice. When the exact same pattern appears a third time, extract the underlying abstraction.

---

## 3. Detecting Harmful Complexity
1. **Change Amplification**: Modifying one logical requirement requires edits across dozens of decoupled files.
2. **Cognitive Load**: A developer must hold 15 disparate concepts in memory simultaneously to trace a single function call.
3. **Unknown Unknowns**: It is not obvious from reading a function what side effects will occur or which other modules are impacted.

