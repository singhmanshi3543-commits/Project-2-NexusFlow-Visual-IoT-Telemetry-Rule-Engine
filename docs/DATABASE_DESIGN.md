# NexusFlow – Database Architecture & Time-Series Design

## 1. Database Overview

NexusFlow utilizes **MongoDB 9.0+** featuring **Native Time-Series Collections**. Telemetry is not stored in an ordinary collection pretending to be time-series, but in a dedicated time-series engine leveraging columnar storage and optimized chunk bucketing.

   mermaid
erDiagram
    TELEMETRY {
        date timestamp PK "timeField"
        object metadata "metaField: deviceId, deviceType, location"
        object measurements "temperature, humidity, energy, aqi"
    }

    DEVICES {
        string deviceId PK
        string name
        string type
        string location
        string status
        date lastSeen
        date createdAt
    }

    GRAPH_DEFINITIONS {
        string id PK
        string name
        string description
        int version
        array nodes
        array edges
        bool isActive
        date createdAt
        date updatedAt
    }

    ALERTS {
        objectId _id PK
        string graphId
        string nodeId
        string deviceId
        string parameter
        double observedValue
        double thresholdValue
        string severity
        string status
        string message
        date acknowledgedAt
        date resolvedAt
        date createdAt
    }

    EXECUTION_LOGS {
        objectId _id PK
        string graphId
        string nodeId
        string deviceId
        string status
        any observedValue
        int latencyMs
        date timestamp
    }

    USERS {
        objectId _id PK
        string email UK
        string passwordHash
        string fullName
        string role
        date createdAt
    }

    DEVICES ||--o{ TELEMETRY : "generates"
    GRAPH_DEFINITIONS ||--o{ ALERTS : "triggers"
    DEVICES ||--o{ ALERTS : "experiences"
    GRAPH_DEFINITIONS ||--o{ EXECUTION_LOGS : "logs"

## 2. Native Time-Series Collection Specification

### 2.1 Collection Initialization
   javascript
db.createCollection("telemetry", {
  timeseries: {
    timeField: "timestamp",
    metaField: "metadata",
    granularity: "seconds"
  }
});


### 2.2 Telemetry Document Structure
  json
{
  "timestamp": ISODate("2026-11-11T12:00:00.000Z"),
  "metadata": {
    "deviceId": "TURBINE-001",
    "deviceType": "industrial",
    "location": "Sector 4 Bay A"
  },
  "measurements": {
    "temperature": 74.25,
    "humidity": 45.10,
    "energy": 89.40,
    "aqi": 32.00
  }
}

### 2.3 Indexing Strategy
- Compound Index on Metadata & Timestamp:
  `db.telemetry.createIndex({ "metadata.deviceId": 1, "timestamp": -1 });`
- Secondary Index on Device Status:
  `db.devices.createIndex({ "deviceId": 1 }, { unique: true });`
- Alerts Indexing:
  `db.alerts.createIndex({ "status": 1, "createdAt": -1 });`
  `db.alerts.createIndex({ "deviceId": 1 });`


## 3. High-Performance Aggregation Pipelines

### 3.1 Latest Telemetry Reading per Device
   javascript
db.telemetry.aggregate([
  { $sort: { timestamp: -1 } },
  {
    $group: {
      _id: "$metadata.deviceId",
      latestDoc: { $first: "$$ROOT" }
    }
  },
  { $replaceRoot: { newRoot: "$latestDoc" } }
]);

### 3.2 Fleet-Wide Statistical Summaries
  javascript
db.telemetry.aggregate([
  {
    $group: {
      _id: null,
      avgTemp: { $avg: "$measurements.temperature" },
      minTemp: { $min: "$measurements.temperature" },
      maxTemp: { $max: "$measurements.temperature" },
      avgHum: { $avg: "$measurements.humidity" },
      avgEnergy: { $avg: "$measurements.energy" },
      avgAqi: { $avg: "$measurements.aqi" }
    }
  }
]);