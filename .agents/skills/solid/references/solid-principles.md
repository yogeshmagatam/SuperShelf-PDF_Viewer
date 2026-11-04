# SOLID Principles Reference Guide

SOLID represents five design principles for writing understandable, flexible, and maintainable software.

---

## 1. Single Responsibility Principle (SRP)
> *"A module should be responsible to one, and only one, actor." — Robert C. Martin*

- **The Smell**: A class or module changes for multiple different stakeholders (e.g. accounting, database administrators, and UI designers).
- **The Question**: "Does this unit have only one reason to change?"
- **Guideline**: Split persistence, business computation, and presentation logic into distinct classes or modules.

---

## 2. Open/Closed Principle (OCP)
> *"Software entities should be open for extension, but closed for modification." — Bertrand Meyer*

- **The Smell**: Adding a new feature requires modifying existing switch statements or cascading `if/else` checks.
- **The Question**: "Can I introduce a new variation without altering existing, tested code?"
- **Guideline**: Use polymorphism, strategy patterns, plugins, and interfaces. New requirements should be met by adding new code, not rewriting old code.

---

## 3. Liskov Substitution Principle (LSP)
> *"Subtypes must be substitutable for their base types without altering correctness." — Barbara Liskov*

- **The Smell**: A subclass throws `UnsupportedOperationException`, requires special `instanceof` checks, or violates base class invariants.
- **The Question**: "Can any client code using the base abstraction interact with this subclass without knowing it is a subclass?"
- **Guideline**: Avoid forced inheritance hierarchies (e.g. `Square extends Rectangle`). Prefer composition over inheritance.

---

## 4. Interface Segregation Principle (ISP)
> *"Clients should not be forced to depend on methods they do not use."*

- **The Smell**: "Fat" interfaces with 15+ methods where callers only care about 1 or 2 methods.
- **The Question**: "Are consumers of this abstraction burdened with unused methods or unintended coupling?"
- **Guideline**: Break large interfaces into small, cohesive, role-based contracts (`Readable`, `Writable`, `Closable`).

---

## 5. Dependency Inversion Principle (DIP)
> *"High-level modules should not depend on low-level modules. Both should depend on abstractions. Abstractions should not depend on details; details should depend on abstractions."*

- **The Smell**: Business rules directly instantiate specific SQL clients, external APIs, or filesystem handles (`new PostgresClient()`).
- **The Question**: "Does core domain logic know about infrastructure details?"
- **Guideline**: Declare domain interfaces (e.g., `DocumentRepository`), pass dependencies via constructor injection, and implement infrastructure adapters at the boundary.

