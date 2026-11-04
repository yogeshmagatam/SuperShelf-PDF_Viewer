# Clean Code Reference Guide

## 1. Professional Naming
- **Intention-Revealing**: Names must answer *why it exists*, *what it does*, and *how it is used*.
- **Avoid Disinformation**: Avoid ambiguous names like `data`, `info`, `item`, `processData`, or `temp`.
- **Searchable & Greppable**: Use distinct, full words instead of obscure single-character abbreviations.
- **Pronounceable**: If you cannot discuss the variable name aloud in conversation, rename it.

---

## 2. Functions & Methods
- **Small & Focused**: Do one thing, do it well, and do it only.
- **Single Level of Abstraction**: Statements in a function should all reside at the same conceptual altitude (e.g. don't mix high-level business workflow steps with raw socket byte operations).
- **Arguments Rule of Thumb**:
  - `0 arguments`: Ideal (niladic)
  - `1 argument`: Good (monadic)
  - `2 arguments`: Acceptable (dyadic)
  - `3+ arguments`: Extract into an options/parameter object.
- **No Side Effects**: A function named `checkPassword` must not also initialize a session or increment counters.

---

## 3. Object Calisthenics Rules (Jeff Bay)
1. **One level of indentation per method**: Extract loops and nested branches into helper methods.
2. **Don't use the `else` keyword**: Use guard clauses and early returns.
3. **Wrap all primitives & strings**: Create Value Objects (`Email`, `UserId`, `DocumentId`, `Money`).
4. **First-class collections**: Any class containing a collection should hold no other instance variables.
5. **One dot per line (Law of Demeter)**: Don't talk to strangers (`a.getB().getC().doSomething()`).
6. **Don't abbreviate**: Keep names clear and explicit.
7. **Keep entities small**: Keep classes small and cohesive.
8. **No classes with more than two instance variables**: Drive high cohesion through smaller, composed objects.
9. **No getters/setters**: Tell, don't ask. Expose behavior, not internal data representation.

---

## 4. Control Structures & Guard Clauses
```typescript
// BAD: Deeply nested pyramid of doom
function process(doc) {
  if (doc) {
    if (doc.isPublic) {
      if (!doc.isRevoked) {
        return render(doc);
      } else {
        throw new Error('Revoked');
      }
    }
  }
}

// GOOD: Guard clauses with early exits
function process(doc) {
  if (!doc) return null;
  if (!doc.isPublic) return null;
  if (doc.isRevoked) throw new Error('Revoked');

  return render(doc);
}
```

