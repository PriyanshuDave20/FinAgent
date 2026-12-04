from pydantic_settings import BaseSettings, SettingsConfigDict
from pathlib import Path


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # App
    app_name: str = "FinOps Reconciliation Agent"
    debug: bool = False
    data_dir: Path = Path("./data")

    # LLM
    llm_provider: str = "mock"
    llm_model: str = "gpt-4o-mini"
    llm_api_key: str = ""
    llm_base_url: str = ""

    # Embeddings
    embedding_provider: str = "mock"
    embedding_model: str = "text-embedding-3-small"
    embedding_api_key: str = ""
    embedding_base_url: str = ""

    # Vector Store
    vector_store: str = "in-memory"
    chroma_path: str = "./data/chroma"

    # Memory
    memory_backend: str = "local"

    # Integrations
    slack_webhook_url: str = ""
    jira_base_url: str = ""
    jira_api_token: str = ""
    jira_project: str = ""

    # Bank APIs
    plaid_client_id: str = ""
    plaid_secret: str = ""
    plaid_env: str = "sandbox"

    # Reconciliation
    min_match_confidence: float = 0.85
    max_revision_loops: int = 3


settings = Settings()
