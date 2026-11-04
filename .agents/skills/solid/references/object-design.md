# Responsibility-Driven Object Design

Responsibility-Driven Design (RDD) focuses on thinking of objects in terms of their roles, responsibilities, and collaborations rather than raw data structures.

---

## The 6 Object Stereotypes (Rebecca Wirfs-Brock)

| Stereotype | Role & Description | Typical Examples |
|------------|---------------------|------------------|
| **Information Holder** | Knows information and provides it to other objects; minimal business computation. | `UserProfile`, `DocumentMetadata`, `AuditRecord` |
| **Structurer** | Maintains relationships between objects and organizes collections. | `DocumentIndex`, `PageHierarchy`, `GraphNode` |
| **Service Provider** | Performs specific calculations or work on demand; stateless. | `TokenSigningService`, `EncryptionEngine`, `PdfParser` |
| **Coordinator** | Orchestrates activities, synchronizes tasks, and passes messages between objects. | `AuthFlowCoordinator`, `IngestionPipeline`, `ViewerController` |
| **Controller** | Makes decisions, evaluates conditions, and directs workflow transitions. | `AccessPolicyController`, `PermissionEvaluator` |
| **Interfacer** | Transforms data, formats, or events across module or system boundaries. | `LeadMagnetApiAdapter`, `GoogleOAuthClient`, `StorageGateway` |

---

## "Tell, Don't Ask" Principle
Avoid querying an object for its internal state, making decisions on its behalf, and then writing data back:

```typescript
// BAD: Asking for data and deciding outside the object
if (account.getBalance() >= order.getTotal()) {
  account.setBalance(account.getBalance() - order.getTotal());
}

// GOOD: Telling the object what business action to execute
account.debit(order.getTotal());
```

---

## Law of Demeter (Principle of Least Knowledge)
A method `m` of object `A` should only invoke methods of:
1. `A` itself
2. Objects passed as parameters to `m`
3. Any object instantiated within `m`
4. Direct instance variables of `A`
5. Global variables accessible to `A`

*Never traverse through collaborator chains to talk to distant strangers (`user.getProfile().getAddress().getCity()`).*

