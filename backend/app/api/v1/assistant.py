from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.dependencies import get_db
from app.db.models.user import User
from app.gateway.auth import get_current_user
from app.schemas.assistant import (
    AssistantChatRequest,
    AssistantChatResponse,
    AssistantStatusResponse,
)
from app.services.assistant_service import assistant_service

router = APIRouter(prefix="", tags=["AI Assistant"])


@router.get("/assistant/status", response_model=AssistantStatusResponse)
async def get_assistant_status(
    current_user: User = Depends(get_current_user),
):
    return AssistantStatusResponse(
        configured=bool((settings.GEMINI_API_KEY or "").strip()),
        model=settings.GEMINI_MODEL,
    )


@router.post("/assistant/chat", response_model=AssistantChatResponse)
async def chat_with_assistant(
    req: AssistantChatRequest,
    current_user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
):
    result = await assistant_service.chat(
        message=req.message,
        history=req.history,
        session=session,
        current_user=current_user,
        site_id=req.site_id,
        project_id=req.project_id,
        current_path=req.current_path,
    )
    return AssistantChatResponse(**result)
