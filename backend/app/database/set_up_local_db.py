"""
Local Database Setup Utility (Development Only)

This script creates the PostgreSQL user and database for local development.
It should be run ONCE before starting the application.

Prerequisites:
    - PostgreSQL running on your machine
    - Superuser credentials (default: postgres)

Usage:
    pipenv shell
    python -m app.database.set_up_local_db

Flow:
    1. Connects to PostgreSQL as superuser
    2. Creates splitnice user (if not exists)
    3. Creates splitnice_db database (if not exists)
    4. Grants permissions to splitnice user
    5. Then run: pipenv run server

The application will then:
    - Connect as splitnice user via db_config.py
    - Create tables via pre_start_setup.py
    - Create admin user
"""

import os
import sys
import psycopg2
from psycopg2 import sql
from dotenv import load_dotenv


load_dotenv()


class LocalDatabaseSetup:
    """Helper class to set up local PostgreSQL database for development."""

    def __init__(self):
        # Superuser credentials (connect to PostgreSQL as admin)
        self.superuser_name = os.getenv("POSTGRES_SUPERUSER_NAME", "postgres")
        self.superuser_password = os.getenv("POSTGRES_SUPERUSER_PASSWORD", "")
        self.superuser_host = os.getenv("POSTGRES_HOST", "localhost")
        self.superuser_port = os.getenv("POSTGRES_PORT", "5432")

        # Application credentials (what we want to create)
        self.app_user = os.getenv("POSTGRES_USER", "splitnice")
        self.app_password = os.getenv("POSTGRES_PASSWORD")
        self.app_db = os.getenv("POSTGRES_DB", "splitnice_db")

        # Validation
        if not self.app_password:
            raise ValueError("❌ POSTGRES_PASSWORD must be set in .env file")

        self.conn = None
        self.cur = None

    def connect_as_superuser(self) -> None:
        """Connect to PostgreSQL as superuser."""
        try:
            # Connect to default 'postgres' database to execute admin commands
            self.conn = psycopg2.connect(
                dbname="postgres",
                user=self.superuser_name,
                password=self.superuser_password,
                host=self.superuser_host,
                port=self.superuser_port,
            )
            # Autocommit mode for CREATE USER/DATABASE commands
            self.conn.set_isolation_level(0)
            self.cur = self.conn.cursor()
            print(f"✓ Connected to PostgreSQL as '{self.superuser_name}'")
        except psycopg2.Error as e:
            print(f"✗ Failed to connect as superuser: {e}")
            raise

    def user_exists(self) -> bool:
        """Check if application user already exists."""
        check_user_sql = sql.SQL("SELECT 1 FROM pg_roles WHERE rolname = %s")
        self.cur.execute(check_user_sql, (self.app_user,))
        return self.cur.fetchone() is not None

    def database_exists(self) -> bool:
        """Check if application database already exists."""
        check_db_sql = sql.SQL(
            "SELECT 1 FROM pg_catalog.pg_database WHERE datname = %s"
        )
        self.cur.execute(check_db_sql, (self.app_db,))
        return self.cur.fetchone() is not None

    def create_user(self) -> None:
        """Create application user if it doesn't exist."""
        if self.user_exists():
            print(f"✓ User '{self.app_user}' already exists")
            return

        try:
            # Use parameterized query to safely create user
            create_user_sql = sql.SQL(
                "CREATE USER {} WITH ENCRYPTED PASSWORD %s"
            ).format(sql.Identifier(self.app_user))
            self.cur.execute(create_user_sql, (self.app_password,))
            print(f"✓ Created user '{self.app_user}'")
        except psycopg2.Error as e:
            print(f"✗ Failed to create user: {e}")
            raise

    def create_database(self) -> None:
        """Create application database if it doesn't exist."""
        if self.database_exists():
            print(f"✓ Database '{self.app_db}' already exists")
            return

        try:
            # Use parameterized query to safely create database
            create_db_sql = sql.SQL(
                "CREATE DATABASE {} WITH OWNER {}"
            ).format(sql.Identifier(self.app_db), sql.Identifier(self.app_user))
            self.cur.execute(create_db_sql)
            print(f"✓ Created database '{self.app_db}'")
        except psycopg2.Error as e:
            print(f"✗ Failed to create database: {e}")
            raise

    def grant_permissions(self) -> None:
        """Grant necessary permissions to application user."""
        try:
            grant_sql = sql.SQL(
                "GRANT ALL PRIVILEGES ON DATABASE {} TO {}"
            ).format(sql.Identifier(self.app_db), sql.Identifier(self.app_user))
            self.cur.execute(grant_sql)
            print(f"✓ Granted permissions on '{self.app_db}' to '{self.app_user}'")
        except psycopg2.Error as e:
            print(f"✗ Failed to grant permissions: {e}")
            raise

    def close(self) -> None:
        """Close database connection."""
        if self.cur:
            self.cur.close()
        if self.conn:
            self.conn.close()

    def setup(self) -> None:
        """Run complete setup."""
        try:
            print("🚀 Starting local database setup...\n")
            self.connect_as_superuser()
            self.create_user()
            self.create_database()
            self.grant_permissions()
            print("\n✓ Local database setup completed successfully!")
            print(f"\nNext steps:")
            print(f"  1. Exit this script (Ctrl+C or let it finish)")
            print(f"  2. Run: pipenv run server")
            print(f"\nThe application will automatically:")
            print(f"  • Create all tables")
            print(f"  • Create default admin user (from .env: ADMIN_EMAIL)")
        except Exception as e:
            print(f"\n✗ Setup failed: {e}")
            sys.exit(1)
        finally:
            self.close()


if __name__ == "__main__":
    setup = LocalDatabaseSetup()
    setup.setup()
