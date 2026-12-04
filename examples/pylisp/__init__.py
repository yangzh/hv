"""Pure-Python LISP interpreter built on hyperdimensional computing.

Feature-identical to the Rust implementation in kongming.lisp.
Uses kongming.hv and kongming.memory for hypervector operations.
"""

from .env import LispEnv

__all__ = ["LispEnv"]
