from abc import ABC, abstractmethod
from typing import List
import hashlib
import structlog

log = structlog.get_logger()


class EmbeddingsProvider(ABC):
    """Abstract interface for embedding providers."""

    @abstractmethod
    def embed(self, texts: List[str]) -> List[List[float]]:
        """Generate embeddings for a list of texts."""
        pass

    @abstractmethod
    def embed_query(self, text: str) -> List[float]:
        """Generate embedding for a single query."""
        pass


class MockEmbeddings(EmbeddingsProvider):
    """Deterministic mock embeddings for testing and offline development."""

    def __init__(self, dimension: int = 384):
        self.dimension = dimension

    def _text_to_vector(self, text: str) -> List[float]:
        # Deterministic hash-based embedding
        hash_bytes = hashlib.sha256(text.encode()).digest()
        # Expand to desired dimension
        vec = []
        for i in range(self.dimension):
            byte_idx = i % len(hash_bytes)
            vec.append((hash_bytes[byte_idx] / 255.0) * 2 - 1)
        return vec

    def embed(self, texts: List[str]) -> List[List[float]]:
        return [self._text_to_vector(t) for t in texts]

    def embed_query(self, text: str) -> List[float]:
        return self._text_to_vector(text)


class OpenAIEmbeddingsProvider(EmbeddingsProvider):
    """OpenAI-compatible embeddings provider."""

    def __init__(
        self,
        api_key: str,
        model: str = "text-embedding-3-small",
        base_url: str = "https://api.openai.com/v1",
        dimension: int = 1536,
    ):
        self.api_key = api_key
        self.model = model
        self.base_url = base_url.rstrip("/")
        self.dimension = dimension
        self._client = None

    def _get_client(self):
        if self._client is None:
            import httpx
            self._client = httpx.AsyncClient(
                base_url=self.base_url,
                headers={"Authorization": f"Bearer {self.api_key}"},
                timeout=60.0,
            )
        return self._client

    async def embed(self, texts: List[str]) -> List[List[float]]:
        client = self._get_client()
        response = await client.post(
            "/embeddings",
            json={"model": self.model, "input": texts},
        )
        response.raise_for_status()
        data = response.json()
        return [item["embedding"] for item in data["data"]]

    async def embed_query(self, text: str) -> List[float]:
        result = await self.embed([text])
        return result[0]

    # Sync wrappers for compatibility
    def embed(self, texts: List[str]) -> List[List[float]]:  # type: ignore
        import asyncio
        return asyncio.run(self._embed_async(texts))

    async def _embed_async(self, texts: List[str]) -> List[List[float]]:
        client = self._get_client()
        response = await client.post(
            "/embeddings",
            json={"model": self.model, "input": texts},
        )
        response.raise_for_status()
        data = response.json()
        return [item["embedding"] for item in data["data"]]

    def embed_query(self, text: str) -> List[float]:  # type: ignore
        import asyncio
        return asyncio.run(self._embed_query_async(text))

    async def _embed_query_async(self, text: str) -> List[float]:
        result = await self._embed_async([text])
        return result[0]
