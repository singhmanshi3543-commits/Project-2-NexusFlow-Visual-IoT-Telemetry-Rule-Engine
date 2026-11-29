from fastapi import APIRouter
from app.api.v1 import auth, devices, telemetry, rules, alerts, analytics, simulator

api_router = APIRouter()

api_router.include_router(auth.router)
api_router.include_router(devices.router)
api_router.include_router(telemetry.router)
api_router.include_router(rules.router)
api_router.include_router(alerts.router)
api_router.include_router(analytics.router)
api_router.include_router(simulator.router)
