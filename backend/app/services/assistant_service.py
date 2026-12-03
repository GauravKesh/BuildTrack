import logging
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple
import httpx
from fastapi import HTTPException, status
from sqlalchemy import and_, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.db.models.alert import Alert, AlertStatus
from app.db.models.camera import Camera
from app.db.models.incident import Incident, IncidentStatus
from app.db.models.project import Site
from app.db.models.rule import Rule
from app.db.models.sensor import Sensor
from app.db.models.user import User, UserRole
from app.db.repositories.project_repo import ProjectRepository
from app.gateway.rbac import check_project_access, check_site_access
from app.processing.analytics import analytics_engine
from app.schemas.assistant import ChatHistoryItem

logger = logging.getLogger("assistant_service")

GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta/models"


class AssistantService:
    """Site-aware Gemini AI assistant service with RBAC-scoped live context."""

    async def build_site_context(
        self,
        session: AsyncSession,
        current_user: User,
        site_id: Optional[uuid.UUID] = None,
        project_id: Optional[uuid.UUID] = None,
    ) -> Tuple[str, Dict[str, Any]]:
        """
        Gathers a compact, permission-scoped snapshot of live site telemetry,
        active alerts, open incidents, active rules, and PPE compliance.
        """
        target_site_ids: List[uuid.UUID] = []
        site_label = "All accessible sites"

        if site_id:
            await check_site_access(site_id, current_user, session)
            site_obj = (
                await session.execute(
                    select(Site).where(and_(Site.id == site_id, Site.deleted_at.is_(None)))
                )
            ).scalar_one_or_none()
            if site_obj:
                target_site_ids = [site_obj.id]
                site_label = f"{site_obj.name} ({site_obj.code})"
        elif project_id:
            await check_project_access(project_id, current_user, session)
            sites = (
                await session.execute(
                    select(Site).where(
                        and_(Site.project_id == project_id, Site.deleted_at.is_(None))
                    )
                )
            ).scalars().all()
            target_site_ids = [s.id for s in sites]
            if len(sites) == 1:
                site_label = f"{sites[0].name} ({sites[0].code})"
        else:
            role_val = (
                current_user.role.value
                if hasattr(current_user.role, "value")
                else str(current_user.role)
            )
            site_query = select(Site).where(Site.deleted_at.is_(None))
            if role_val != UserRole.ADMIN.value:
                proj_repo = ProjectRepository(session)
                accessible_projs = await proj_repo.list_projects(
                    skip=0, limit=100, user_id=current_user.id
                )
                proj_ids = [p.id for p in accessible_projs]
                if not proj_ids:
                    return "No accessible sites assigned to user.", {"site_name": "None"}
                site_query = site_query.where(Site.project_id.in_(proj_ids))
            sites = (await session.execute(site_query.limit(25))).scalars().all()
            target_site_ids = [s.id for s in sites]

        if not target_site_ids:
            return "No active sites found.", {"site_name": site_label}

        now = datetime.now(timezone.utc)
        sensors = (
            await session.execute(
                select(Sensor).where(
                    and_(Sensor.site_id.in_(target_site_ids), Sensor.deleted_at.is_(None))
                )
            )
        ).scalars().all()
        online_sensors = [
            s
            for s in sensors
            if s.last_seen_at and (now - s.last_seen_at).total_seconds() < 300
        ]

        cameras = (
            await session.execute(
                select(Camera).where(
                    and_(Camera.site_id.in_(target_site_ids), Camera.deleted_at.is_(None))
                )
            )
        ).scalars().all()

        alert_filter = [
            Alert.status == AlertStatus.ACTIVE,
            Alert.site_id.in_(target_site_ids),
        ]
        active_alerts_count = (
            await session.execute(select(func.count(Alert.id)).where(and_(*alert_filter)))
        ).scalar() or 0
        recent_alerts = (
            await session.execute(
                select(Alert)
                .where(and_(*alert_filter))
                .order_by(Alert.created_at.desc())
                .limit(5)
            )
        ).scalars().all()

        inc_filter = [
            Incident.status.in_(
                [IncidentStatus.OPEN, IncidentStatus.ACKNOWLEDGED, IncidentStatus.INVESTIGATING]
            ),
            Incident.site_id.in_(target_site_ids),
        ]
        open_incidents_count = (
            await session.execute(select(func.count(Incident.id)).where(and_(*inc_filter)))
        ).scalar() or 0
        recent_incidents = (
            await session.execute(
                select(Incident)
                .where(and_(*inc_filter))
                .order_by(Incident.created_at.desc())
                .limit(5)
            )
        ).scalars().all()

        enabled_rules_count = (
            await session.execute(
                select(func.count(Rule.id)).where(
                    and_(
                        Rule.is_enabled.is_(True),
                        (Rule.site_id.in_(target_site_ids)) | (Rule.site_id.is_(None)),
                    )
                )
            )
        ).scalar() or 0

        ppe_rate: Optional[float] = None
        if len(target_site_ids) == 1:
            try:
                ppe_sum = await analytics_engine.cv_repo.get_ppe_summary(
                    site_id=str(target_site_ids[0])
                )
                ppe_rate = ppe_sum.get("compliance_rate")
            except Exception as exc:
                logger.debug(f"PPE summary unavailable for assistant context: {exc}")

        lines = [
            f"Site Scope: {site_label}",
            f"Sensors: {len(online_sensors)}/{len(sensors)} online (last 5m)",
            f"Cameras: {len(cameras)} registered",
            f"Active Alerts: {active_alerts_count}",
            f"Open Incidents: {open_incidents_count}",
            f"Active Telemetry Rules: {enabled_rules_count}",
            f"PPE Compliance Rate: {f'{ppe_rate:.1f}%' if ppe_rate is not None else 'N/A'}",
        ]

        if recent_alerts:
            lines.append("Recent Active Alerts:")
            for a in recent_alerts:
                sev = a.severity.value if hasattr(a.severity, "value") else str(a.severity)
                lines.append(f"- [{sev.upper()}] {a.message}")

        if recent_incidents:
            lines.append("Recent Open Incidents:")
            for inc in recent_incidents:
                sev = inc.severity.value if hasattr(inc.severity, "value") else str(inc.severity)
                st = inc.status.value if hasattr(inc.status, "value") else str(inc.status)
                lines.append(f"- [{sev.upper()} / {st}] #{inc.incident_number}: {inc.title}")

        summary = {
            "site_name": site_label,
            "online_sensors": len(online_sensors),
            "total_sensors": len(sensors),
            "cameras": len(cameras),
            "active_alerts": active_alerts_count,
            "open_incidents": open_incidents_count,
            "active_rules": enabled_rules_count,
            "ppe_compliance_pct": ppe_rate,
        }
        return "\n".join(lines), summary

    async def chat(
        self,
        *,
        message: str,
        history: List[ChatHistoryItem],
        session: AsyncSession,
        current_user: User,
        site_id: Optional[uuid.UUID] = None,
        project_id: Optional[uuid.UUID] = None,
        current_path: Optional[str] = None,
    ) -> Dict[str, Any]:
        api_key = (settings.GEMINI_API_KEY or "").strip()
        model_name = (settings.GEMINI_MODEL or "gemini-2.5-flash").strip()

        if not api_key:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Gemini AI assistant is not configured (GEMINI_API_KEY missing in backend environment).",
            )

        context_text, context_summary = await self.build_site_context(
            session=session,
            current_user=current_user,
            site_id=site_id,
            project_id=project_id,
        )

        role_val = (
            current_user.role.value
            if hasattr(current_user.role, "value")
            else str(current_user.role)
        )
        system_instruction = (
            "You are BuildTrack AI, an expert Construction Safety, IoT Telemetry, and Edge Computer Vision assistant "
            "embedded in the BuildTrack site monitoring platform.\n"
            "Guidelines:\n"
            "- Be concise, practical, and safety-focused (OSHA/site operations best practices).\n"
            "- Ground answers in the Live Site Context below whenever the user asks about current site status, alerts, sensors, cameras, or PPE.\n"
            "- Never invent sensor values, alert counts, or device statuses that are not in the Live Site Context.\n"
            "- Help users configure telemetry rules (gas ppm, temperature °C, vibration mm/s, noise dB), interpret PPE compliance & machinery proximity (<= 3.5m), and connect RTSP/MJPEG/MQTT/REST sources.\n"
            f"- Authenticated user role: {role_val}. Current UI route: {current_path or 'unknown'}.\n\n"
            f"=== LIVE SITE CONTEXT ===\n{context_text}"
        )

        contents: List[Dict[str, Any]] = []
        for item in history[-12:]:
            gemini_role = "model" if item.role == "assistant" else "user"
            contents.append({"role": gemini_role, "parts": [{"text": item.content}]})
        contents.append({"role": "user", "parts": [{"text": message}]})

        payload = {
            "systemInstruction": {"parts": [{"text": system_instruction}]},
            "contents": contents,
            "generationConfig": {
                "temperature": 0.4,
                "maxOutputTokens": 1024,
            },
        }

        url = f"{GEMINI_API_BASE}/{model_name}:generateContent"
        try:
            async with httpx.AsyncClient(timeout=25.0) as client:
                resp = await client.post(
                    url,
                    headers={
                        "x-goog-api-key": api_key,
                        "Content-Type": "application/json",
                    },
                    json=payload,
                )
        except httpx.TimeoutException:
            raise HTTPException(
                status_code=status.HTTP_504_GATEWAY_TIMEOUT,
                detail="Gemini AI service timed out. Please try again.",
            )
        except httpx.RequestError as exc:
            logger.warning(f"Gemini request failed: {type(exc).__name__}")
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Unable to reach Gemini AI service.",
            )

        if resp.status_code != 200:
            upstream_msg = "Gemini API request failed"
            try:
                err_data = resp.json().get("error", {})
                upstream_msg = err_data.get("message") or upstream_msg
            except Exception:
                pass
            logger.warning(f"Gemini API returned status={resp.status_code}: {upstream_msg}")
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"Gemini API error ({resp.status_code}): {upstream_msg}",
            )

        data = resp.json()
        candidates = data.get("candidates") or []
        parts = candidates[0].get("content", {}).get("parts", []) if candidates else []
        reply_text = "".join(p.get("text", "") for p in parts if isinstance(p, dict)).strip()

        if not reply_text:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Gemini returned an empty response.",
            )

        return {
            "reply": reply_text,
            "model": model_name,
            "site_context_used": True,
            "context_summary": context_summary,
        }


assistant_service = AssistantService()
