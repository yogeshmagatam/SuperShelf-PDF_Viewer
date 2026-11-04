# Code Smells & Refactoring Recipes Reference Guide

Code smells are surface indications that usually correspond to deeper architectural or design problems.

---

## Catalog of Common Code Smells (Martin Fowler)

### 1. Bloaters
- **Long Method (> 15 lines)**: Extract Method, Replace Temp with Query, Decompose Conditional.
- **Large Class / God Object**: Extract Class, Extract Subclass, Extract Interface.
- **Long Parameter List (> 3 params)**: Introduce Parameter Object, Preserve Whole Object.
- **Data Clumps**: Fields that always appear together (e.g. `street`, `city`, `zip`) should be extracted into a unified Value Object (`Address`).
- **Primitive Obsession**: Using raw strings and ints for domain identifiers, emails, currencies. Solution: Replace Data Value with Object.

### 2. Object-Orientation Abusers
- **Switch Statements / Cascading Ifs**: Replace Conditional with Polymorphism (Strategy or State Pattern).
- **Refused Bequest**: Subclass uses only a fraction of parent methods. Solution: Replace Inheritance with Delegation.
- **Alternative Classes with Different Interfaces**: Unify interfaces via Adapter Pattern.

### 3. Change Preventers
- **Divergent Change**: One class is commonly modified in different ways for different reasons. Solution: Split according to SRP.
- **Shotgun Surgery**: Making a single change requires small edits across many different classes. Solution: Move Method/Field to consolidate related responsibilities into one place.

### 4. Dispensables
- **Comments as Deodorant**: Comments explaining *what* obtuse code does. Solution: Rename variables and extract helper methods with intention-revealing names. Use comments only for *why* (business intent, constraints).
- **Dead Code**: Unused functions, unreachable branches. Solution: Delete immediately; git history preserves past code.
- **Speculative Generality**: Hooks and abstractions added "just in case". Solution: Collapse Hierarchy, Inline Class/Method (YAGNI).

### 5. Couplers
- **Feature Envy**: A method in class A calls 5 methods in class B to compute a result. Solution: Move the method to class B.
- **Inappropriate Intimacy**: Classes know too much about each other's private data and inner details. Solution: Hide Delegate or Move Method.
- **Middle Man**: A class delegates every request to another object without adding value. Solution: Remove Middle Man.

