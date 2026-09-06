"""
Database migration utilities using Alembic.

Handles running database migrations programmatically during app startup.
"""

from alembic import command
from alembic.config import Config
from pathlib import Path

# Path to alembic.ini (stored as module constant to avoid repeated path resolution)
ALEMBIC_INI_PATH = Path(__file__).parent.parent.parent/"alembic.ini"


def get_alembic_config() -> Config:
    """
    Create and return Alembic configuration object.
    
    Returns:
        Config: Alembic configuration with database URL from environment
    """
    return Config(str(ALEMBIC_INI_PATH))


def run_migrations_to_head() -> None:
    """
    Run all pending migrations up to the latest version.
    
    Raises:
        Exception: If migration fails
    """
    config = get_alembic_config()
    try:
        command.upgrade(config, "head")
    except Exception as e:
        raise Exception(f"Database migration failed: {str(e)}")


def downgrade_all() -> None:
    """
    Downgrade all migrations (WARNING: destructive).
    
    Raises:
        Exception: If downgrade fails
    """
    config = get_alembic_config()
    try:
        command.downgrade(config, "base")
    except Exception as e:
        raise Exception(f"Database downgrade failed: {str(e)}")
