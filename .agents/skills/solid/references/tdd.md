# Test-Driven Development (TDD) Reference Guide

## The Red-Green-Refactor Cycle

Test-Driven Development is an iterative design methodology where automated tests drive the design, structure, and implementation of production code.

```
       ┌────────────────────────┐
       │         RED            │
       │ Write a failing test   │
       └───────────┬────────────┘
                   │
                   ▼
       ┌────────────────────────┐
       │        GREEN           │
       │ Make the test pass     │
       │ (simplest implementation)
       └───────────┬────────────┘
                   │
                   ▼
       ┌────────────────────────┐
       │       REFACTOR         │
       │ Eliminate duplication  │
       │ & improve design       │
       └───────────┬────────────┘
                   │
                   └───────► Repeat
```

---

## The Three Laws of TDD (Uncle Bob)

1. **First Law**: You may not write any production code until you have written a failing unit test.
2. **Second Law**: You may not write more of a unit test than is sufficient to fail; and not compiling or throwing an unhandled exception is failing.
3. **Third Law**: You may not write more production code than is sufficient to pass the currently failing test.

---

## Two Schools of TDD

### 1. Detroit / Classicist / Inside-Out (State-Based)
- Starts with core domain algorithms and entities.
- Focuses on verifying state changes and outputs (`expect(actual).toEqual(expected)`).
- Minimizes test doubles (mocks/stubs); uses real objects wherever feasible.
- Best for algorithmic logic, pure calculations, and domain entities.

### 2. London / Mockist / Outside-In (Interaction-Based)
- Starts from user entry points (API endpoints, CLI commands, UI handlers).
- Discovers collaborating objects and roles by mocking dependencies.
- Focuses on verifying message protocols and behavioral contracts.
- Best for web workflows, distributed architectures, and orchestration layers.

---

## Test Doubles Taxonomy (Gerard Meszaros)

| Double Type | Purpose | Behavior |
|-------------|---------|----------|
| **Dummy** | Passed around to satisfy parameter signatures | Never actually used or called |
| **Fake** | Working implementation with shortcuts | In-memory database, fake file system |
| **Stub** | Provides canned answers to calls made during test | Returns predetermined responses |
| **Spy** | Stub that also records invocation telemetry | Remembers arguments, count, order |
| **Mock** | Pre-programmed with expectations | Asserts that specific calls occurred |

---

## TDD Best Practices

- **One assertion concept per test**: Verify one behavior or state transition per test method.
- **Fast feedback**: Unit test suites must run in seconds, never minutes.
- **Triangulation**: When uncertain about generic abstractions, write 2 or 3 distinct test cases with specific inputs before generalizing production code.
- **Rule of Three**: Do not extract shared helpers or abstractions until you see identical duplication three times.

