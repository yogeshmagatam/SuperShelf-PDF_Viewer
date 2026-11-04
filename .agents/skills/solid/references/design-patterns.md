# Modern Software Design Patterns Reference Guide

Patterns are proven templates for solving recurring design problems within a given context.

---

## 1. Creational Patterns
- **Factory Method**: Defines an interface for creating an object, but allows subclasses or specialized functions to determine which class to instantiate.
- **Builder**: Separates the construction of a complex object from its representation, allowing step-by-step assembly (`QueryBuilder`, `TokenBuilder`).
- **Singleton**: Restricts a class to a single instance and provides global access. *(Note: Often an anti-pattern if overused; prefer dependency injection of a single shared instance).*

---

## 2. Structural Patterns
- **Adapter**: Converts the interface of a class into another interface clients expect (e.g., adapting Google OAuth response into an internal `UserSession`).
- **Decorator**: Dynamically attaches additional responsibilities and behavior to an object without modifying original code (e.g., logging wrappers, retry policies, cache decorators).
- **Composite**: Composes objects into tree structures to represent part-whole hierarchies, treating individual objects and compositions uniformly.
- **Proxy**: Provides a surrogate or placeholder for another object to control access, perform lazy loading, or cache results.

---

## 3. Behavioral Patterns
- **Strategy**: Defines a family of algorithms, encapsulates each one, and makes them interchangeable at runtime (e.g., `HmacSigningStrategy`, `RsaSigningStrategy`).
- **Observer / Pub-Sub**: Defines a one-to-many dependency so that when one object changes state, all its dependents are notified automatically (e.g., event buses, reactive stores).
- **Command**: Encapsulates a request as an object, thereby parameterizing clients with different requests, queuing operations, and supporting undo/redo.
- **Template Method**: Defines the skeleton of an algorithm in an operation, deferring some steps to subclasses or callbacks.

---

## Pattern Etiquette: Don't Force Patterns
- Let patterns emerge naturally during the **Refactor** phase of TDD.
- Never write design patterns into an initial draft before tests pass.
- A pattern introduced prematurely is usually accidental complexity.

