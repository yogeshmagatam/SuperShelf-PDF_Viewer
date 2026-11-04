# Automated Testing Strategy Reference Guide

## 1. The Testing Pyramid

```
                / \
               /   \
              / E2E \       <-- Fewest, slowest, highest integration fidelity
             /───────\
            /  Integ  \     <-- Service boundaries, DB queries, API contracts
           /───────────\
          /    Unit     \   <-- Most numerous, fastest (milliseconds), isolated
         /───────────────\
```

- **Unit Tests**: Test a single unit of behavior in strict isolation. Millisecond execution, zero network/disk I/O.
- **Integration Tests**: Test interactions between subsystems (e.g. Express router talking to lowdb / SQLite storage).
- **End-to-End (E2E) Tests**: Test complete user journeys through the browser or public API.

---

## 2. Arrange-Act-Assert (AAA) Pattern
Structure each test with distinct, clearly delineated visual blocks:

```javascript
test('should generate verifiable HMAC viewing token for public document', () => {
  // 1. Arrange: setup inputs, fixtures, and collaborators
  const document = { id: 'doc_123', isPublic: true };
  const user = { email: 'reader@example.com' };

  // 2. Act: invoke the specific behavior under test
  const token = createViewingToken(document, user);

  // 3. Assert: verify expected state changes and return values
  expect(token).toBeDefined();
  expect(verifyViewingToken(token, 'doc_123').isValid).toBe(true);
});
```

---

## 3. Test Naming Guidelines
- **Avoid Vague Names**: `test('works')`, `test('test user')`, `test('login fail')`.
- **Use Behavior-Driven Names**:
  - `when [context], then [expected behavior]`
  - `should [expected result] when [given conditions]`
  - Example: `should reject token when HMAC signature has been tampered with`
  - Example: `should apply 60px blur to document canvas when PrintScreen keyup is detected`

---

## 4. Good Test Hygiene
- **Deterministic**: Tests must never be flaky. No race conditions, no unmocked clocks, no random port collisions.
- **Self-Cleaning**: Tests must leave the filesystem, database, and mock states clean after running (`afterEach` / `finally`).
- **Tests as Living Documentation**: A developer unfamiliar with the codebase should be able to read the test descriptions and fully understand the system's business requirements.

