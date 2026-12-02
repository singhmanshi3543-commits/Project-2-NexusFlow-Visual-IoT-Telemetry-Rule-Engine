import logging
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.core.config import settings
from app.api.api_router import api_router
from app.api.v1.websockets import router as websocket_router
from app.database.init_db import init_db
from app.simulator.device_simulator import simulator

# Configure structured logging
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("nexusflow")

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup: Initialize Database & start IoT Simulator
    logger.info("Initializing NexusFlow Database schema and initial seeds...")
    init_db()
    logger.info("Database initialized successfully.")

    if settings.SIMULATOR_AUTO_START:
        logger.info("Starting background IoT device simulator...")
        simulator.start()

    yield

    # Shutdown: Stop simulator
    logger.info("Stopping IoT device simulator...")
    simulator.stop()
    logger.info("NexusFlow shutdown complete.")

app = FastAPI(
    title=settings.PROJECT_NAME,
    version=settings.VERSION,
    description="Centralized Web Platform for Visual IoT Telemetry Monitoring and Rule Automation",
    lifespan=lifespan,
    docs_url="/docs",
    redoc_url="/redoc"
)

# Configure Cross-Origin Resource Sharing (CORS)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Mount REST API router under /api
app.include_router(api_router, prefix=settings.API_V1_STR)

# Mount WebSocket routers
app.include_router(websocket_router)

@app.get("/", tags=["System"])
def root():
    return {
        "system": "NexusFlow IoT Telemetry & Rule Engine",
        "version": settings.VERSION,
        "status": "operational",
        "docs": "/docs",
        "api_v1": settings.API_V1_STR
    }

@app.get("/health", tags=["System"])
def health_check():
    return {
        "status": "healthy",
        "simulator_running": simulator.is_running
    }

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
