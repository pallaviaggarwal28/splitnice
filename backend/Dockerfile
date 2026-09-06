FROM python:3.14.2
# RUN mkdir backend
WORKDIR /backend
RUN adduser \
    --disabled-password \
    --gecos "" \
    --uid "5678" \
    appuser && \
    chown -R appuser:appuser /backend

COPY Pipfile Pipfile.lock /backend/
RUN pip install pipenv

# Use pip cache
ENV PIP_CACHE_DIR=/var/cache/pip

# --system: Installs packages to the system Python instead of creating a virtual environment
# --deploy: Ensures the Pipfile.lock is up-to-date and fails if it isn’t
RUN pipenv install --deploy --system

USER appuser
COPY app /backend/app
COPY main.py /backend/   

# CMD ["pipenv", "run", "server"] -> This creates a new virtual environment
CMD ["python", "main.py"]
