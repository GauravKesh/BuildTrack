import uuid
from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field


class ChatHistoryItem(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(..., min_length=1, max_length=4000)


class AssistantChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=4000)
    history: List[ChatHistoryItem] = Field(default_factory=list, max_length=20)
    site_id: Optional[uuid.UUID] = None
    project_id: Optional[uuid.UUID] = None
    current_path: Optional[str] = Field(default=None, max_length=256)


class AssistantChatResponse(BaseModel):
    reply: str
    model: str
    site_context_used: bool = False
    context_summary: Dict[str, Any] = Field(default_factory=dict)


class AssistantStatusResponse(BaseModel):
    configured: bool
    model: str
