"""Authentication / authorisation dependencies.

`get_current_user` validates the Bearer token on every protected request.
Role guards narrow endpoints to ops staff; claim ownership checks keep
customers inside their own data (their policies' claims only).
"""

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.database import get_db
from app.security import decode_token
from constants.enums import UserRole
from models.claim import Claim
from models.user import User

_bearer = HTTPBearer(auto_error=False)


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer),
    db: Session = Depends(get_db),
) -> User:
    """Resolve the request's user from the Authorization: Bearer token."""
    if credentials is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated",
            headers={"WWW-Authenticate": "Bearer"},
        )
    payload = decode_token(credentials.credentials)
    if payload is None or payload.get("sub") is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token",
            headers={"WWW-Authenticate": "Bearer"},
        )
    user = db.get(User, int(payload["sub"]))
    if user is None or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Account not found or disabled",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return user


def require_ops(user: User = Depends(get_current_user)) -> User:
    """Guard for ops-only endpoints (status, notes, verification, requests)."""
    if user.role != UserRole.OPS:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Ops role required",
        )
    return user


def require_customer(user: User = Depends(get_current_user)) -> User:
    """Guard for customer-only endpoints (filing, uploads)."""
    if user.role != UserRole.CUSTOMER:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Customer role required",
        )
    return user


def authorize_claim_access(claim: Claim, user: User) -> None:
    """Customers may only touch claims on their own policies; ops sees all."""
    if user.role == UserRole.OPS:
        return
    if claim.policy is None or claim.policy.user_id != user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This claim belongs to another customer",
        )
