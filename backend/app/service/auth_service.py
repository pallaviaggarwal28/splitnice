from fastapi import APIRouter, Depends, HTTPException, status
from app.model.user import RegisterUserRequest, Token, UserDetails, SetNewPasswordRequest, ProfileStatus, ResetPasswordRequest
from app.model.audit import AuditAction
from app.database.user_queries import create_user, get_user_by_email, get_user_by_email_including_inactive, update_user_password, update_password_and_reactivate, get_user_profile_status, reset_user_password
from app.database.audit_queries import log_user_action
from app.service.auth import create_access_token, credentials_exception
from fastapi.security.oauth2 import OAuth2PasswordRequestForm
from app.deps import SessionDep
from app.util.password_util import verify_password, hash_password

router = APIRouter()

@router.post("/signup", response_model=UserDetails)
async def sign_up(register_user_request: RegisterUserRequest, db: SessionDep):
    user_create_response = await create_user(register_user_request, db)
    # Log signup action
    await log_user_action(db, user_create_response.id, AuditAction.SIGNUP)
    return user_create_response

@router.post("/token")
async def login_for_access_token(db: SessionDep, user_credentials: OAuth2PasswordRequestForm = Depends()):
    user = await authenticate_user(user_credentials.username, user_credentials.password, db)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect username or password"
        )
    access_token = await create_access_token(user.email)
    # Log login action
    await log_user_action(db, user.id, AuditAction.LOGIN)
    return Token(access_token=access_token)

@router.post("/forgot-password")
async def forgot_password(request: SetNewPasswordRequest, db: SessionDep):
    """Set new password for active users (forgot password flow)."""
    user = await reactivate_profile_or_forgot_password(
        email=request.email,
        new_password=request.new_password,
        db=db,
        is_recover=False
    )
    # Log forgot password action
    await log_user_action(db, user.id, AuditAction.FORGOT_PASSWORD)
    return {"message": "Password updated successfully"}

@router.post("/reactivate-profile")
async def reactivate_profile(request: SetNewPasswordRequest, db: SessionDep):
    """Reactivate user profile by setting new password and updating DB flags."""
    user = await reactivate_profile_or_forgot_password(
        email=request.email,
        new_password=request.new_password,
        db=db,
        is_recover=True
    )
    # Log reactivate profile action
    await log_user_action(db, user.id, AuditAction.REACTIVATE_PROFILE)
    return {"message": "Profile reactivated successfully. You can now login with your new password."}

@router.post("/reset-password")
async def reset_password(request: ResetPasswordRequest, db: SessionDep):
    """Reset password for active users. Requires old password verification."""
    try:
        # Fetch user from DB
        user = await get_user_by_email(request.email, db)
        
        # Verify old password matches
        verify_password(user.password, request.old_password)
        
        # Hash new password and update
        hashed_new_password = hash_password(request.new_password)
        await reset_user_password(request.email, hashed_new_password, db)
        
        # Log password reset action
        await log_user_action(db, user.id, AuditAction.PASSWORD_RESET)
        
        return {"message": "Password reset successfully. Please login with your new password."}
    
    except HTTPException:
        # If user not found or password verification fails, raise it as is
        raise
    except Exception as e:
        print(f"Exception in reset password: {e}")
        raise credentials_exception


async def reactivate_profile_or_forgot_password(email: str, new_password: str, db: SessionDep, is_recover: bool):
    """
    Common helper for both forgot-password and reactivate-profile flows.
    - is_recover=False: Update password for active users (forgot password)
    - is_recover=True: Update password and reactivate deactivated user

    Returns the updated user so callers can attribute the audit entry by id.
    """
    hashed_password = hash_password(new_password)
    
    if is_recover:
        return await update_password_and_reactivate(email, hashed_password, db)
    else:
        return await update_user_password(email, hashed_password, db)

async def authenticate_user(username: str, password: str, db: SessionDep):
    try:
        # Get user including inactive/deactivated users. An unknown email must look
        # exactly like a wrong password, so the 404 is collapsed into 401 here.
        try:
            user = await get_user_by_email_including_inactive(user_email=username, db=db)
        except HTTPException as e:
            if e.status_code == 404:
                raise credentials_exception
            raise

        # Verify the password *before* disclosing anything about the account's state.
        # Reporting "deactivated, 12 days remaining" to an unauthenticated caller would
        # let anyone probe which email addresses have accounts, so the deactivated and
        # expired branches below are only reachable once the password is known to be correct.
        verify_password(user.password, password)

        profile_status, days_remaining = get_user_profile_status(user)

        if profile_status == ProfileStatus.DEACTIVATED_RECOVERABLE:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Account is deactivated. You can recover your profile within {days_remaining} {'day' if days_remaining == 1 else 'days'}."
            )
        elif profile_status == ProfileStatus.DEACTIVATED_EXPIRED:
            raise HTTPException(
                status_code=status.HTTP_410_GONE,
                detail="Account has been permanently deleted."
            )

        return user
    except HTTPException:
        raise
    except Exception as e:
        print(f"Exception in verify password {e}")
        raise credentials_exception