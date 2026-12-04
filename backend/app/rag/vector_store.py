from abc import ABC, abstractmethod
from typing import List, Dict, Any, Optional
from dataclasses import dataclass, field
import numpy as np
import structlog

log = structlog.get_logger()


@dataclass
class VectorDocument:
    id: str
    content: str
    metadata: Dict[str, Any] = field(default_factory=dict)
    embedding: Optional[List[float]] = None


class VectorStore(ABC):
    """Abstract interface for vector stores."""

    @abstractmethod
    def add(self, documents: List[VectorDocument]) -> None:
        pass

    @abstractmethod
    def search(
        self, query_embedding: List[float], k: int = 5, filter: Optional[Dict] = None
    ) -> List[VectorDocument]:
        pass

    @abstractmethod
    def get(self, doc_id: str) -> Optional[VectorDocument]:
        pass

    @abstractmethod
    def delete(self, doc_id: str) -> bool:
        pass

    @abstractmethod
    def clear(self) -> None:
        pass


class InMemoryVectorStore(VectorStore):
    """Simple in-memory vector store with cosine similarity search."""

    def __init__(self):
        self._documents: Dict[str, VectorDocument] = {}

    def add(self, documents: List[VectorDocument]) -> None:
        for doc in documents:
            self._documents[doc.id] = doc
        log.debug("vectors_added", count=len(documents))

    def search(
        self, query_embedding: List[float], k: int = 5, filter: Optional[Dict] = None
    ) -> List[VectorDocument]:
        if not self._documents:
            return []

        query_vec = np.array(query_embedding, dtype=np.float32)
        query_norm = np.linalg.norm(query_vec)
        if query_norm == 0:
            return []

        results = []
        for doc in self._documents.values():
            if filter:
                match = all(doc.metadata.get(key) == val for key, val in filter.items())
                if not match:
                    continue

            if doc.embedding is None:
                continue

            doc_vec = np.array(doc.embedding, dtype=np.float32)
            doc_norm = np.linalg.norm(doc_vec)
            if doc_norm == 0:
                continue

            similarity = np.dot(query_vec, doc_vec) / (query_norm * doc_norm)
            results.append((similarity, doc))

        results.sort(key=lambda x: x[0], reverse=True)
        return [doc for _, doc in results[:k]]

    def get(self, doc_id: str) -> Optional[VectorDocument]:
        return self._documents.get(doc_id)

    def delete(self, doc_id: str) -> bool:
        if doc_id in self._documents:
            del self._documents[doc_id]
            return True
        return False

    def clear(self) -> None:
        self._documents.clear()
        log.debug("vector_store_cleared")
