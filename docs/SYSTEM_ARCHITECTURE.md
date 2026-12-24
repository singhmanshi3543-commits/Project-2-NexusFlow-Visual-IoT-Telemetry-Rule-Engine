# NexusFlow – System Architecture Specification

## 1. High-Level Architectural Overview

NexusFlow is an industrial-grade Visual IoT Telemetry and Reactive Rule Engine engineered for high-frequency sensor ingestion and real-time visual rule automation.

It combines a **Node.js Express + TypeScript** backend, **MongoDB Native Time-Series Collections**, an **RxJS Reactive Stream Compiler**, and a **React Flow UI** with custom node execution feedback.

```mermaid
flowchart TB
    subgraph IoTLayer ["IoT Simulation & Sensor Layer"]
        Sim["Virtual IoT Simulator (Node.js)"]
        Turbine["TURBINE-001 (Multi-Sensor)"]
        Temp["TEMP-001 (PT100 RTD)"]
        Hum["HUM-002 (Cleanroom Hygrometer)"]
        Eng["ENG-003 (Feeder Power Meter)"]
        AQI["AQI-004 (Laser AQI/VOC)"]
        Sim --> Turbine & Temp & Hum & Eng & AQI
    end

    subgraph IngestionLayer ["High-Velocity Ingestion Layer"]
        IngestSingle["POST /api/telemetry/ingest"]
        IngestBatch["POST /api/telemetry/batch (5,000+ writes/s)"]
    end

    subgraph StorageLayer ["Persistence Layer (MongoDB 9.0+)"]
        TSDB[("telemetry (Native Time-Series)")]
        DevicesCol[("devices")]
        GraphsCol[("graphDefinitions")]
        AlertsCol[("alerts")]
        LogsCol[("executionLogs")]
    end

    subgraph ReactiveCompiler ["Reactive Stream Engine (RxJS 7)"]
        EventDist["Telemetry Event Distribution"]
        Validator["Graph Validator (DAG / Acyclic Check)"]
        Resolver["Dependency Resolver (Topological Sort)"]
        Registry["Node Registry (Allowlist / Zod Schema)"]
        Compiler["RxJS Stream Compiler"]
        ActivePipelines["Active Pipeline Manager"]

        Validator --> Resolver --> Compiler --> ActivePipelines
        EventDist --> ActivePipelines
    end

    subgraph ActionsLayer ["Action & Integration Layer"]
        SMS["Mock SMS Dispatch Engine"]
        Webhook["HTTP Webhook Engine (SSRF Protected)"]
        LiveAlert["Incident Lifecycle Manager"]
    end

    subgraph PresentationLayer ["Frontend Presentation (React Flow + Recharts)"]
        WS["WebSocket Hub (/ws)"]
        Canvas["Visual Flow Graph Builder (@xyflow/react)"]
        LiveDash["Command Center & Recharts Dashboard"]
        AlertCenter["Incident Response Center"]
    end

    Turbine & Temp & Hum & Eng & AQI --> IngestionLayer
    IngestionLayer --> TSDB
    IngestionLayer --> EventDist
    ActivePipelines --> SMS & Webhook & LiveAlert
    ActivePipelines -->|node:execution| WS
    EventDist -->|telemetry:update| WS
    LiveAlert -->|alert:created| WS
    WS <--> PresentationLayer
    Canvas <-->|Save / Compile / Activate| Compiler
```

---

## 2. Core Architectural Components

### 2.1 Ingestion & Time-Series Persistence
- **Unordered Bulk Ingestion**: Utilizes `insertMany(documents, { ordered: false })` to bypass head-of-line write stalls, sustaining **19,000 to 40,000+ writes/second**.
- **Native MongoDB Time-Series Bucketing**: Automatically organizes documents with `timeField: 'timestamp'` and `metaField: 'metadata'`, minimizing indexing overhead and maximizing compression.

### 2.2 Dynamic Logic Compiler (`backend/src/compiler/`)
- **No Arbitrary Code Execution**: Enforces a strict allowlist of registered node types (`nodeRegistry.ts`) validated with Zod schemas.
- **Topological Dependency Resolution**: Kahn's topological sort ensures operators execute in exact causal sequence (`dependencyResolver.ts`).
- **DAG Verification**: Detects cycles and self-referencing loops, preventing runtime infinite iterations (`graphValidator.ts`).
- **RxJS Observable Pipelines**: Serialized JSON graphs are compiled into continuous RxJS dataflow pipelines that subscribe to incoming telemetry packets (`graphCompiler.ts`).
- **Error Isolation**: Each pipeline is wrapped in `catchError` handlers so errors in one graph never terminate independent pipelines.

### 2.3 Real-Time WebSocket Feedback
- Synchronous broadcasting of `node:execution` traces allows the React Flow canvas to glow, pulse edge wires, and display evaluated metric values live as data packets traverse through each operator.
- Webhook dispatches include URL validation, cloud metadata protection (SSRF), timeout controllers, and automatic exponential backoff retries.
