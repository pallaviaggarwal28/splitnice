# Splitnice - Expense Sharing Application

**Backend:** Python FastAPI | **Frontend:** Next.js | **Database:** PostgreSQL

---

## Quick Start (Local Development)

### Prerequisites
- PostgreSQL (on macOS: `brew install postgresql`)
- Python 3.14+
- Node.js / pnpm

### Backend Setup (First Time)

1. **Start PostgreSQL:**
   ```bash
   brew services start postgresql
   ```

2. **Setup Backend Environment:**
   ```bash
   cd backend
   cp .env.example .env
   ```

3. **Configure `.env` file** (fill these in):
   ```bash
   POSTGRES_HOST=localhost
   POSTGRES_USER=splitnice
   POSTGRES_PASSWORD=YourSecurePassword123
   POSTGRES_DB=splitnice_db
   POSTGRES_PORT=5432
   
   JWT_ACCESS_SECRET_KEY=$(openssl rand -hex 32)
   ADMIN_USERNAME=Admin
   ADMIN_EMAIL=admin@splitnice.com
   ADMIN_PASSWORD=AdminPassword123
   
   # Optional: For local DB setup script
   POSTGRES_SUPERUSER_NAME=postgres
   POSTGRES_SUPERUSER_PASSWORD=postgres_password
   ```

4. **Create Database & User & Run Migrations:**
   ```bash
   pipenv install
   pipenv shell
   python -m app.database.set_up_local_db
   ```
   
   **Alternative:** Connect manually as postgres superuser and run:
   ```sql
   CREATE USER splitnice WITH ENCRYPTED PASSWORD 'YourSecurePassword123';
   CREATE DATABASE splitnice_db WITH OWNER splitnice;
   GRANT ALL PRIVILEGES ON DATABASE splitnice_db TO splitnice;
   ```
   
   Migrations are managed via **Alembic** and run automatically on server startup.

5. **Start Backend Server:**
   ```bash
   pipenv run server
   ```
   
   ✓ Server starts at: http://localhost:8000/docs (Swagger UI)
   ✓ Migrations run automatically during startup

### Frontend Setup

1. **Setup Frontend:**
   ```bash
   cd frontend
   cp .env.example .env.local
   ```

2. **Configure `.env.local`:**
   ```bash
   BACKEND_API_BASE_URL=http://localhost:8000
   ```

3. **Start Frontend:**
   ```bash
   pnpm install
   pnpm run dev
   ```
   
   ✓ Frontend runs at: http://localhost:3000

---

## Database Management

### Migrations

Splitnice uses **Alembic** for database schema versioning. Migrations run automatically on server startup.

**After making changes to models in `app/database/db_config.py`:**

```bash
cd backend
pipenv shell
alembic revision --autogenerate -m "Description of change"
```

Then either:
- **Restart the server:** `pipenv run server` (migrations run automatically)
- **Or apply manually:** `alembic upgrade head`

### View Database Structure
```bash
psql -U splitnice -d splitnice_db -h localhost

# Useful psql commands:
\dt                    # List all tables
SELECT * FROM users;   # Query users
SELECT * FROM expenses; # Query expenses
\q                     # Quit
```

### Reset Database (Development Only)

```bash
cd backend
pipenv shell

# Downgrade all migrations
alembic downgrade base

# Or manually drop and recreate
psql -U postgres
DROP DATABASE splitnice_db;
DROP USER splitnice;
\q

# Then run setup again
python -m app.database.set_up_local_db
```

---

## Project Structure

### Database Entities
- **User** - Id, Name, Email, Password, is_superuser, created_date, updated_date
- **Expense** - Id, Description, Amount, Paid By, Strategy, Amount per Participant, created_by, updated_by, created_date, updated_date
- **BalanceSheet** - User Balance per Participant, created_by, updated_by, created_date, updated_date

### Directories
- `backend/` - FastAPI application
  - `app/api.py` - Main API routes
  - `app/database/` - Database config and queries
  - `app/model/` - Pydantic models
  - `app/service/` - Business logic
- `frontend/` - Next.js application
  - `app/` - Routes and pages
  - `app/ui/` - UI components
  - `app/lib/` - Utilities and API calls
- `k8s/` - Kubernetes deployment configs (still in progress, documentation coming soon)

---

## API Documentation

Once backend is running, visit:
- **Swagger UI:** http://localhost:8000/docs

---

## Environment Files Reference

**Backend (.env):**
- `POSTGRES_*` - Database connection
- `JWT_ACCESS_SECRET_KEY` - JWT signing key (generate: `openssl rand -hex 32`)
- `ADMIN_*` - Default admin user created on startup
- `POSTGRES_SUPERUSER_*` - For local database setup script

**Frontend (.env.local):**
- `BACKEND_API_BASE_URL` - Backend API endpoint (e.g., `http://localhost:8000`)

---

## License

MIT
