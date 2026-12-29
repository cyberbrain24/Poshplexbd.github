"""
Centralized deletion & audit logging utilities for Poshplex.

Captures deletions triggered by authenticated admin/staff/superuser accounts:
1. Persists structured records in the existing ``apps.core.models.AuditLog`` table
   (primary source of truth — survives Docker container rebuilds).
2. Writes newline-delimited JSON entries to a rotating log file
   (``logs/deletions.log``) for ops/file-based inspection when writable.

Zero schema migrations are required because request context and record labels
are stored inside the existing ``AuditLog.old_values`` JSONField under ``_meta``.
"""

import json
import logging
import os
from datetime import datetime, timezone
from logging.handlers import RotatingFileHandler
from typing import Any, Dict, Optional

from django.conf import settings as django_settings
from django.core.serializers.json import DjangoJSONEncoder
from django.db.models.fields.files import FieldFile
from django.db.models.signals import pre_delete

from apps.core.middleware import get_current_request, get_current_user

logger = logging.getLogger(__name__)
_file_logger: Optional[logging.Logger] = None
_signals_registered = False

# Models that must never be logged to avoid recursion or noisy system churn
IGNORED_MODEL_LABELS = {
    "core.AuditLog",
    "sessions.Session",
    "contenttypes.ContentType",
    "admin.LogEntry",
    "auth.Permission",
    "migrations.Migration",
    # Bulk clears record a single summary entry via log_manual_deletion()
    "marketing.AgentActionLog",
}

# Field name substrings whose values must always be redacted from audit snapshots
SENSITIVE_FIELD_SUBSTRINGS = (
    "password",
    "secret",
    "token",
    "api_key",
    "private_key",
    "access_key",
    "credential",
    "otp",
    "hash",
    "salt",
)


def _get_deletion_file_logger() -> Optional[logging.Logger]:
    """Lazily initialize a rotating file logger at <BASE_DIR>/logs/deletions.log."""
    global _file_logger
    if _file_logger is not None:
        return _file_logger

    try:
        log_dir = os.path.join(str(django_settings.BASE_DIR), "logs")
        os.makedirs(log_dir, exist_ok=True)
        log_path = os.path.join(log_dir, "deletions.log")

        fl = logging.getLogger("poshplex.deletions")
        fl.setLevel(logging.INFO)
        fl.propagate = False
        if not fl.handlers:
            handler = RotatingFileHandler(
                log_path,
                maxBytes=5 * 1024 * 1024,  # 5 MB per file
                backupCount=5,
                encoding="utf-8",
            )
            handler.setFormatter(logging.Formatter("%(message)s"))
            fl.addHandler(handler)
        _file_logger = fl
        return fl
    except Exception:
        # Never block a deletion if the filesystem is read-only
        return None


def _is_sensitive_field(field_name: str) -> bool:
    name_lower = (field_name or "").lower()
    return any(sub in name_lower for sub in SENSITIVE_FIELD_SUBSTRINGS)


def _redact_dict(data: Any) -> Any:
    """Recursively redact sensitive keys inside nested dictionaries/lists."""
    if isinstance(data, dict):
        cleaned = {}
        for k, v in data.items():
            if _is_sensitive_field(str(k)):
                cleaned[k] = "[REDACTED]"
            else:
                cleaned[k] = _redact_dict(v)
        return cleaned
    if isinstance(data, list):
        return [_redact_dict(item) for item in data]
    return data


def _extract_client_ip(request) -> str:
    """Extract client IP honoring Cloudflare / Nginx forwarding headers."""
    if request is None:
        return ""
    for header in ("HTTP_CF_CONNECTING_IP", "HTTP_TRUE_CLIENT_IP", "HTTP_X_FORWARDED_FOR", "REMOTE_ADDR"):
        val = request.META.get(header)
        if val:
            return val.split(",")[0].strip()
    return ""


def _build_request_meta(user=None, request=None, extra_meta: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    """Capture actor & HTTP context metadata to attach under ``old_values._meta``."""
    meta: Dict[str, Any] = {}
    if user is not None:
        meta["deleted_by_username"] = getattr(user, "username", "")
        meta["deleted_by_role"] = getattr(user, "role", "")
        meta["deleted_by_superuser"] = bool(getattr(user, "is_superuser", False))
    if request is not None:
        meta["request_method"] = getattr(request, "method", "")
        meta["request_path"] = getattr(request, "path", "")
        meta["ip_address"] = _extract_client_ip(request)
        ua = request.META.get("HTTP_USER_AGENT", "")
        if ua:
            meta["user_agent"] = ua[:250]
    if extra_meta:
        meta.update(extra_meta)
    return meta


def serialize_instance(instance) -> Dict[str, Any]:
    """Safely serialize a Django model instance to JSON-compatible primitives with redaction."""
    data: Dict[str, Any] = {}
    for field in instance._meta.fields:
        if _is_sensitive_field(field.name):
            data[field.name] = "[REDACTED]"
            continue
        try:
            raw_val = field.value_from_object(instance)
            if isinstance(raw_val, FieldFile):
                data[field.name] = raw_val.name or ""
            else:
                serialized = json.loads(json.dumps(raw_val, cls=DjangoJSONEncoder))
                data[field.name] = _redact_dict(serialized)
        except Exception:
            try:
                data[field.name] = str(getattr(instance, field.attname, ""))
            except Exception:
                data[field.name] = "<unserializable>"
    return data


def _is_admin_actor(user) -> bool:
    """Return True if the user is an authenticated admin/staff/superuser account."""
    if user is None or not getattr(user, "is_authenticated", False):
        return False
    if getattr(user, "is_superuser", False) or getattr(user, "is_staff", False):
        return True
    role = getattr(user, "role", "customer")
    if role and role != "customer":
        return True
    # Also handle custom roles linked via StaffProfile
    try:
        return hasattr(user, "staff_profile") and user.staff_profile is not None
    except Exception:
        return False


def _write_log_file_entry(payload: Dict[str, Any]) -> None:
    """Append a structured JSON line to the rotating deletion log file."""
    fl = _get_deletion_file_logger()
    if fl is None:
        return
    try:
        fl.info(json.dumps(payload, cls=DjangoJSONEncoder, ensure_ascii=False))
    except Exception:
        pass


def log_manual_deletion(
    *,
    model_name: str,
    model_id: Any,
    old_values: Optional[Dict[str, Any]] = None,
    label: str = "",
    user=None,
    request=None,
    extra_meta: Optional[Dict[str, Any]] = None,
) -> None:
    """
    Explicitly record a deletion that does not go through a single-instance
    ORM ``.delete()`` signal (e.g., bulk QuerySet clears, Redis log flushes,
    JSON setting asset removals, or clearing shipment fields).
    """
    from apps.core.models import AuditLog

    actor = user if user is not None else get_current_user()
    req = request if request is not None else get_current_request()

    snapshot = _redact_dict(dict(old_values or {}))
    meta = _build_request_meta(user=actor, request=req, extra_meta=extra_meta)
    if label:
        meta["label"] = str(label)[:200]
    if meta:
        snapshot["_meta"] = meta

    actor_id = getattr(actor, "id", None) if getattr(actor, "is_authenticated", False) else None
    safe_user = actor if actor_id is not None else None

    try:
        entry = AuditLog.objects.create(
            user=safe_user,
            action="DELETE",
            model_name=str(model_name)[:100],
            model_id=str(model_id)[:100],
            old_values=snapshot,
            new_values={},
        )
        _write_log_file_entry({
            "id": entry.id,
            "timestamp": entry.timestamp.isoformat() if entry.timestamp else datetime.now(timezone.utc).isoformat(),
            "action": "DELETE",
            "model_name": entry.model_name,
            "model_id": entry.model_id,
            "deleted_by": meta.get("deleted_by_username", "System"),
            "ip_address": meta.get("ip_address", ""),
            "request_path": meta.get("request_path", ""),
            "label": meta.get("label", ""),
            "old_values": snapshot,
        })
    except Exception:
        logger.exception("Failed to write manual deletion AuditLog for %s (%s)", model_name, model_id)


def _handle_pre_delete(sender, instance, **kwargs):
    """Global pre_delete signal receiver that logs admin-initiated deletions."""
    try:
        model_label = sender._meta.label
        if model_label in IGNORED_MODEL_LABELS:
            return

        actor = get_current_user()
        if not _is_admin_actor(actor):
            return

        req = get_current_request()
        model_id = str(instance.pk) if instance.pk is not None else ""
        try:
            obj_label = str(instance)[:200]
        except Exception:
            obj_label = f"{sender.__name__} #{model_id}"

        snapshot = serialize_instance(instance)
        meta = _build_request_meta(
            user=actor,
            request=req,
            extra_meta={
                "app_label": sender._meta.app_label,
                "model_label": model_label,
                "label": obj_label,
            },
        )
        snapshot["_meta"] = meta

        from apps.core.models import AuditLog

        entry = AuditLog.objects.create(
            user=actor,
            action="DELETE",
            model_name=sender.__name__[:100],
            model_id=model_id[:100],
            old_values=snapshot,
            new_values={},
        )
        _write_log_file_entry({
            "id": entry.id,
            "timestamp": entry.timestamp.isoformat() if entry.timestamp else datetime.now(timezone.utc).isoformat(),
            "action": "DELETE",
            "model_name": entry.model_name,
            "model_id": entry.model_id,
            "deleted_by": meta.get("deleted_by_username", "System"),
            "ip_address": meta.get("ip_address", ""),
            "request_path": meta.get("request_path", ""),
            "label": obj_label,
            "old_values": snapshot,
        })
    except Exception:
        # Never break legitimate deletion flows if audit logging hits an edge case
        logger.exception("Failed to log pre_delete for %s", getattr(sender, "__name__", sender))


def register_audit_signals() -> None:
    """Connect the global pre_delete audit signal exactly once."""
    global _signals_registered
    if _signals_registered:
        return
    pre_delete.connect(
        _handle_pre_delete,
        dispatch_uid="poshplex_global_pre_delete_audit",
        weak=False,
    )
    _signals_registered = True
