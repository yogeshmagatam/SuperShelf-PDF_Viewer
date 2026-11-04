# Software Architecture & Decoupling Reference Guide

Good architecture allows major decisions (database engine, UI framework, web server, cloud provider) to be deferred, substituted, and tested with minimal friction.

---

## The Dependency Rule (Clean / Hexagonal Architecture)

```
        ┌──────────────────────────────────────────────┐
        │       Frameworks, Drivers & UI (Web)         │
        │   ┌──────────────────────────────────────┐   │
        │   │    Interface Adapters (Controllers)  │   │
        │   │   ┌──────────────────────────────┐   │   │
        │   │   │  Application Use Cases       │   │   │
        │   │   │   ┌──────────────────────┐   │   │   │
        │   │   │   │  Domain Entities     │   │   │   │
        │   │   │   │  & Business Rules    │   │   │   │
        │   │   │   └──────────────────────┘   │   │   │
        │   │   └──────────────────────────────┘   │   │
        │   └──────────────────────────────────────┘   │
        └──────────────────────────────────────────────┘
                     Dependencies Point INWARD ────►
```

- **Inward Direction**: Source code dependencies must only point inward toward high-level policies and domain rules.
- **Independence of the UI**: The core domain should not care whether the UI is a React app, a REST API, or a command-line script.
- **Independence of the Database**: Business rules are not bound to SQL, MongoDB, or in-memory JSON.
- **Independence of External Agencies**: Third-party APIs and libraries are isolated behind boundary interfaces.

---

## Vertical Slicing vs. Horizontal Layering

- **Horizontal Layering**: Slices code by technical concern (`controllers/`, `services/`, `models/`, `views/`). Adding one feature touches every layer.
- **Vertical Slicing**: Slices code by feature capability (`features/document-upload/`, `features/lead-capture/`, `features/drm-viewer/`). Each slice contains its own UI, business logic, and data access.
- **Recommendation**: Organize by feature (vertical slices) for fast comprehension, with strict internal dependency direction (clean architecture).

