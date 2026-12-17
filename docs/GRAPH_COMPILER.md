# NexusFlow – RxJS Dynamic Logic & Stream Compiler Specification

## 1. Compiler Architectural Pipeline

NexusFlow converts user-defined React Flow visual graphs into executable **RxJS Observable pipelines**. This replaces traditional, rigid SQL/polling-based rule engines with sub-millisecond reactive stream evaluation.

```mermaid
flowchart TD
    VisualGraph["Visual Graph Definition (JSON from React Flow)"]
    Validator["1. Graph Validator\n(Cycle Detection & Node Allowlist)"]
    Resolver["2. Dependency Resolver\n(Kahn's Topological Sort)"]
    Registry["3. Node Registry\n(Zod Schema & Config Resolution)"]
    StreamCompiler["4. RxJS Stream Compiler\n(Maps Nodes to Operators)"]
    PipelineManager["5. Active Pipeline Manager\n(Subject / Subscription Registry)"]
    TelemetryIngest["Incoming Telemetry Stream"]
    LiveExecution["Live RxJS Pipeline Execution\n(Continuous Stream Processing)"]
    Actions["Actions (Mock SMS / Webhook / Alert)"]
    WSGlow["WebSocket Live Node Glow (node:execution)"]

    VisualGraph --> Validator
    Validator -->|Valid DAG| Resolver
    Resolver --> Registry
    Registry --> StreamCompiler
    StreamCompiler --> PipelineManager
    TelemetryIngest --> PipelineManager
    PipelineManager --> LiveExecution
    LiveExecution --> Actions
    LiveExecution --> WSGlow
```

---

## 2. Compiler Modules Breakdown

| Module | Location | Primary Responsibility |
| :--- | :--- | :--- |
| `graphValidator.ts` | `backend/src/compiler/` | Validates nodes, checks schema, ensures at least one Data Source exists, and detects cycles via depth-first traversal. |
| `dependencyResolver.ts` | `backend/src/compiler/` | Computes topological execution order using Kahn's algorithm so operators execute after their upstream dependencies. |
| `nodeRegistry.ts` | `backend/src/compiler/` | Strict catalog of 16+ allowlisted node types, schemas, and default configurations. |
| `graphCompiler.ts` | `backend/src/compiler/` | Assembles RxJS operators (`map`, `filter`, `tap`, `catchError`) on an input `Subject<PipelinePacket>`. |
| `executionContext.ts` | `backend/src/compiler/` | Maintains sliding packet windows (for rolling averages, min, max), cooldown deduplication, and emits `node:execution`. |
| `pipelineManager.ts` | `backend/src/compiler/` | Registry managing lifecycle (compile, activate, pause, resume, stop) and distributes incoming telemetry packets. |

---

## 3. Allowlisted Node Types

### Data Source Nodes
- `dataSource`: Generic IoT sensor stream with device and metric selection.
- `turbineSensor`: Turbine mechanical & electrical multi-sensor.
- `temperatureSensor`: PT100 RTD thermocouple probe (°C).
- `humiditySensor`: Cleanroom capacitive hygrometer (%).
- `energySensor`: 3-Phase active power analyzer (kWh).
- `airQualitySensor`: Optical particulate & VOC laser sensor (AQI).

### Math & Operational Nodes
- `addition`, `subtraction`, `multiplication`, `division`: Linear scalar arithmetic.
- `movingAverage`: Sliding window arithmetic mean (`windowSize` from 2 to 50 packets).
- `minimum`: Sliding window rolling minimum.
- `maximum`: Sliding window rolling maximum.
- `thresholdComparison`: Conditional evaluation (`>`, `<`, `>=`, `<=`, `==`, `!=`). Filters packets that do not meet criteria.

### Action Trigger Nodes
- `smsAlert`: Dispatches simulated SMS notifications with cooldown rate-limiting.
- `webhook`: Dispatches signed JSON POST payloads with SSRF security and retry policies.
- `dashboardAlert`: Creates real-time incident records and pushes alert banners.
- `logEvent`: Persists compliance evaluation records into `executionLogs`.

---

## 4. Security & Safety: No Arbitrary Code Execution

To prevent Remote Code Execution (RCE) vulnerabilities:
1. No user-supplied JavaScript is ever evaluated via `eval()`, `new Function()`, or dynamic scripting.
2. Only nodes present in `nodeRegistry.ts` are allowed. Unknown types fail validation immediately.
3. Node configuration payloads are validated at compilation time against Zod schemas.
4. Outbound webhooks are validated to prevent Server-Side Request Forgery (SSRF).
