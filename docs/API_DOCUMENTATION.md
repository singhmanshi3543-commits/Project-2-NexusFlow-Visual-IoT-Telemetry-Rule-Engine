# NexusFlow – REST & Real-Time API Reference

**Base URL**: `http://127.0.0.1:8000/api`  
**WebSocket URL**: `ws://127.0.0.1:8000/ws`  

---

## 1. Telemetry Ingestion APIs

### `POST /api/telemetry/ingest`
Ingests a single sensor reading and passes it into active RxJS pipelines.
```json
// Request Body
{
  "deviceId": "TURBINE-001",
  "deviceType": "industrial",
  "temperature": 78.4,
  "humidity": 44.2,
  "energy": 91.0,
  "aqi": 30.5
}
// Response (201 Created)
{
  "success": true,
  "message": "Telemetry reading accepted and dispatched to active pipelines",
  "reading": { ... }
}
```

### `POST /api/telemetry/batch`
High-speed bulk ingestion supporting unordered batch writes (**19,000+ writes/s**).
```json
// Request Body
[
  { "deviceId": "TURBINE-001", "temperature": 82.1, "humidity": 45.0, "energy": 90.0, "aqi": 31.0 },
  { "deviceId": "TEMP-001", "temperature": 45.3, "humidity": 28.0, "energy": 22.0, "aqi": 18.0 }
]
// Response (201 Created)
{
  "success": true,
  "insertedCount": 2,
  "message": "Successfully ingested batch of 2 readings"
}
```

### `GET /api/telemetry/latest`
Returns the most recent reading per device or for a query parameter `?deviceId=TURBINE-001`.

### `GET /api/telemetry/history`
Query parameters: `deviceId`, `limit` (default: 100), `startTime`, `endTime`.

### `GET /api/telemetry/stats`
Returns aggregated min, max, and arithmetic averages across all telemetry readings.

---

## 2. Visual Graph & Reactive Pipeline APIs

### `GET /api/graphs/nodes/schema`
Returns the catalog of 16+ registered visual node definitions with their configuration schemas.

### `GET /api/graphs`
Lists all persisted visual graphs.

### `POST /api/graphs`
Saves and optionally compiles a visual graph definition.
```json
{
  "id": "graph-turbine-safety",
  "name": "Turbine Overheat Protection",
  "nodes": [ ... ],
  "edges": [ ... ],
  "isActive": true
}
```

### `POST /api/graphs/:id/compile`
Validates graph DAG connectivity, detects cycles, and performs a dry-run compile.
```json
// Response
{
  "success": true,
  "message": "Graph compiled and validated successfully with no errors",
  "validation": { "isValid": true, "errors": [], "warnings": [] }
}
```

### `POST /api/graphs/:id/activate`
Compiles and activates the live RxJS pipeline, routing incoming sensor data through it.

### `POST /api/graphs/:id/pause`
Temporarily halts packet processing in the pipeline without tearing down state.

### `POST /api/graphs/:id/resume`
Resumes packet processing.

### `POST /api/graphs/:id/stop`
Stops and unregisters the pipeline subscription.

### `GET /api/graphs/pipelines/active`
Returns live execution statistics (processed count, matches, errors, last execution timestamp) for all running pipelines.

---

## 3. Alerts & Incident Management APIs

- `GET /api/alerts`: List alerts with query parameters `status`, `severity`, `deviceId`, `limit`.
- `GET /api/alerts/stats`: Returns `{ active_total, critical, warning, info }`.
- `POST /api/alerts/:id/acknowledge`: Sets status to `acknowledged`.
- `POST /api/alerts/:id/resolve`: Sets status to `resolved`.
- `POST /api/alerts/acknowledge-all`: Batch acknowledges all active incidents.
- `POST /api/alerts/resolve-all`: Batch resolves all active incidents.

---

## 4. Webhook & Mock SMS APIs

- `GET /api/webhooks/history`: Dispatched webhook delivery audit trail.
- `POST /api/webhooks/test`: Triggers a test webhook dispatch with SSRF checks.
- `POST /api/mock-webhook-receiver`: Local safe receiver endpoint for mock webhook testing.
- `GET /api/sms/history`: Mock SMS dispatch logs.
- `POST /api/sms/test`: Dispatches a simulated SMS notification.

---

## 5. IoT Simulator APIs

- `GET /api/simulator/status`: Returns `{ is_running, interval_seconds, generated_count, active_device_ids }`.
- `POST /api/simulator/start`: Starts automatic generation.
- `POST /api/simulator/stop`: Stops simulation.
- `POST /api/simulator/pause` & `POST /api/simulator/resume`.
- `POST /api/simulator/config`: Adjust generation frequency and active devices.
- `POST /api/simulator/inject`: Injects out-of-spec anomaly (`heat_spike`, `humidity_drop`, `energy_surge`, `toxic_aqi`).
- `POST /api/simulator/batch`: Generates synthetic telemetry batches on demand.

---

## 6. Real-Time WebSocket Event Taxonomy

Clients connect to `ws://127.0.0.1:8000/ws`.

| Event Name | Direction | Payload Description |
| :--- | :--- | :--- |
| `telemetry:update` | Server → Client | Normalized live sensor reading |
| `node:execution` | Server → Client | Node evaluation status (`active`, `success`, `filtered`, `alert`, `error`), input value, output value, latency |
| `rule:matched` | Server → Client | Rule condition match event (graphId, nodeId, value, threshold) |
| `alert:created` | Server → Client | New incident notification toast & record |
| `alert:updated` | Server → Client | Alert state change (acknowledged, resolved) |
| `graph:activated` | Server → Client | Pipeline activation confirmation |
