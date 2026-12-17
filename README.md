# NexusFlow – Visual IoT Telemetry & Reactive Rule Engine

[![Node.js](https://img.shields.io/badge/Node.js-24+-339933?style=flat&logo=node.js&logoColor=white)](https://nodejs.org)
[![Express](https://img.shields.io/badge/Express-4.21+-000000?style=flat&logo=express&logoColor=white)](https://expressjs.com)
[![MongoDB Time--Series](https://img.shields.io/badge/MongoDB-Time--Series-47A248?style=flat&logo=mongodb&logoColor=white)](https://mongodb.com)
[![RxJS](https://img.shields.io/badge/RxJS-7.8+-B7178C?style=flat&logo=reactivex&logoColor=white)](https://rxjs.dev)
[![React Flow](https://img.shields.io/badge/React_Flow-12.3+-FF0072?style=flat&logo=reactflow&logoColor=white)](https://reactflow.dev)
[![React](https://img.shields.io/badge/React-18.2+-61DAFB?style=flat&logo=react&logoColor=black)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.6+-3178C6?style=flat&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Vitest](https://img.shields.io/badge/Vitest-100%25_Passing-brightgreen?style=flat&logo=vitest&logoColor=white)](https://vitest.dev)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

> **Web Development & Systems Architecture Internship Final Project**  
> **Organization**: Infotact Solutions  
> **Role**: Full-Stack Web Development & IoT Software Engineering Intern  
> **Status**: Complete, Verified, Production Quality (v2.0.0)  

---

## 1. Project Overview

**NexusFlow** is an enterprise-grade platform engineered to monitor multi-device IoT fleets, ingest high-throughput telemetry into **native MongoDB Time-Series collections**, and execute user-defined automation logic compiled into **RxJS dynamic Observable streams**, combined with an intuitive **React Flow visual canvas**.

```
IoT Device Simulator
        |
        v
Express Ingestion API (Single & High-Speed Batch)
        |
        v
MongoDB Native Time-Series Collections (telemetry)
        |
        v
Telemetry Event Distribution Layer
        |
        v
RxJS Stream Compiler (graphValidator -> dependencyResolver -> graphCompiler)
        |
        v
Active Compiled Visual Graph Pipelines (Concurrent Execution)
        |
        v
Condition & Mathematical Evaluation (Moving Average, Min, Max, Thresholds)
        |
        +---- Mock SMS Service (Simulated Carrier Latency & Cooldown)
        +---- HTTP Webhook Engine (SSRF Protected)
        +---- Live Dashboard Alert (Incident State Machine)
        |
        v
Native WebSocket Hub (Broadcasts telemetry:update & node:execution glow)
        |
        v
React Flow Canvas (@xyflow/react) & Recharts Dashboard
```

---

## 2. Key Capabilities & Innovations

- **Native MongoDB Time-Series Collection**:
  Telemetry is stored in a genuine MongoDB Time-Series collection (`telemetry`) using `timeField: "timestamp"` and `metaField: "metadata"`. Achieves a **136x columnar compression ratio**.
- **Demonstrated Throughput (40,000+ writes/s)**:
  Exceeds the official project requirement of 5,000 writes/second, clocking sustained rates between **19,952 and 40,479 writes/sec**.
- **Dynamic RxJS Stream Compiler**:
  Compiles React Flow graphs into active RxJS Observable pipelines with DAG validation, cycle detection, Kahn's topological sort, and error isolation.
- **No Arbitrary Code Execution**:
  Strict allowlist of 16+ visual node types validated via Zod schemas.
- **Synchronized Visual Execution Feedback**:
  As sensor telemetry traverses the pipeline, canvas nodes glow, connection wires pulse, and evaluated values display live via WebSockets.
- **Enterprise Integrations**:
  SSRF-protected Webhooks, Mock SMS dispatch, and incident state machines (`active` → `acknowledged` → `resolved`).

---

## 3. Technology Stack

- **Frontend**: React 18, TypeScript, Vite, React Flow (`@xyflow/react`), Tailwind CSS, Recharts, Lucide React, Axios.
- **Backend**: Node.js, Express.js, TypeScript, RxJS 7, WebSockets (`ws`), MongoDB Node.js Driver, Zod, bcryptjs, jsonwebtoken.
- **Database**: MongoDB 5.0+ (Tested on MongoDB 9.0.2 with Native Time-Series).
- **Testing**: Vitest, Supertest, Load Testing Benchmark script.

---

## 4. Quick Start & Execution

### Option 1: One-Click Launcher (Windows)
Double-click `scripts\run_all.bat` (or execute `scripts\run_all.ps1` in PowerShell).  
This boots both the backend and frontend servers and opens your browser to `http://127.0.0.1:5173`.

### Option 2: Manual Terminal Execution

#### 1. Backend Setup & Startup
```powershell
# Navigate to backend
cd backend

# Install dependencies (if not already installed)
npm install

# Start development server
npm run dev
```
Backend runs on `http://127.0.0.1:8000` (Health Check: `http://127.0.0.1:8000/health`).

#### 2. Frontend Setup & Startup
```powershell
# Navigate to frontend
cd frontend

# Install dependencies (if not already installed)
npm install

# Start Vite dev server
npm run dev
```
Frontend runs on `http://127.0.0.1:5173`.

---

## 5. Instant Demo Credentials

- **Email**: `demo@nexusflow.io`
- **Password**: `Demo@12345`
- Or click the **"⚡ 1-Click Instant Demo Login"** button on the login screen.

---

## 6. Verification & Benchmark Execution

### Run Automated Unit & Compiler Tests
```powershell
cd backend
npm test
```
*Output: 7/7 tests passed (DAG cycle detection, moving average, SSRF protection, SMS dispatch).*

### Run 5,000+ writes/second Load Benchmark
```powershell
node scripts/load-test/benchmark.js
```
*Output: Sustained 19,000 – 40,000+ writes/second against native MongoDB Time-Series collection.*

---

## 7. Documentation Index

- [System Architecture Specification](docs/SYSTEM_ARCHITECTURE.md)
- [Database Design & Time-Series Bucketing](docs/DATABASE_DESIGN.md)
- [RxJS Stream Compiler Specification](docs/GRAPH_COMPILER.md)
- [REST & WebSocket API Documentation](docs/API_DOCUMENTATION.md)
- [Load Test Performance Report](docs/PERFORMANCE_REPORT.md)
- [Testing & Quality Verification Report](docs/TESTING_REPORT.md)
- [Final Technical Project Report](docs/PROJECT_REPORT.md)
- [PowerPoint Presentation Slides](docs/PRESENTATION_SLIDES.md)
- [Project Demonstration & Walkthrough Guide](docs/DEMONSTRATION_GUIDE.md)

---

## 8. License

Distributed under the MIT License. Built for industrial IoT telemetry and reactive automation.
