"""Named Spanish error copy shared by the chat service.

What is left of an earlier multi-agent design. Nothing here imports a model.
"""

from .error_copy import compose_error_response, supported_classes

__all__ = [
    "compose_error_response",
    "supported_classes",
]
