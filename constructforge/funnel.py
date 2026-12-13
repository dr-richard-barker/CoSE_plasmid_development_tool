"""Screening-funnel computation over a sourced protocol.

The funnel answers one planning question: to recover N usable events, how much
material must go in and how many lines must be screened? Every multiplicative
stage comes from `stages.py`, so the answer carries its citations with it.

A protocol with gaps yields a `Refusal`, not a number. The caller is expected to
render the refusal; it is a result, not an error condition.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Optional

from . import stages as _stages


@dataclass(frozen=True)
class Refusal:
    """Returned instead of a funnel when the protocol is not fully sourced."""
    protocol_id: str
    gaps: list
    note: str

    def render(self) -> str:
        lines = [
            f"REFUSED: {self.protocol_id} is not fully sourced.",
            "",
            "Missing stages:",
        ]
        for g in self.gaps:
            lines.append(f"  - {g.key} ({g.label})")
            lines.append(f"      {g.why}")
        lines += [
            "",
            "No funnel is produced. A partial funnel would understate how many",
            "events are needed by exactly the factor nobody can quantify, and a",
            "number with a caveat survives being copied into a budget; a refusal",
            "does not.",
        ]
        if self.note:
            lines += ["", f"Protocol note: {self.note}"]
        return "\n".join(lines)


@dataclass(frozen=True)
class Scenario:
    name: str
    per_input: float
    inputs_required: int
    dishes: Optional[int] = None


@dataclass(frozen=True)
class Funnel:
    protocol_id: str
    target_events: int
    stages: list
    scenarios: list
    lines_to_screen: int
    invariant_note: str
    constants: dict = field(default_factory=dict)
    protocol_note: str = ""

    def sources(self) -> list:
        seen, out = set(), []
        for s in self.stages:
            if s.source.label() not in seen:
                seen.add(s.source.label())
                out.append(s.source)
        return out


def compute(chassis: str, method: str, target_events: int = 15):
    """Return a Funnel, or a Refusal if any stage is unsourced."""
    protocol = _stages.get(chassis, method)
    if target_events <= 0:
        raise ValueError("target_events must be positive")
    if not protocol.complete:
        return Refusal(protocol.id, list(protocol.gaps), protocol.note)

    def product(pick) -> float:
        p = 1.0
        for s in protocol.stages:
            p *= pick(s)
        return p

    central = product(lambda s: s.value)
    low = product(lambda s: s.lo if s.lo is not None else s.value)
    high = product(lambda s: s.hi if s.hi is not None else s.value)

    per_dish = protocol.constants.get("embryos_per_dish")
    def scenario(name, v):
        n = math.ceil(target_events / v)
        return Scenario(name, v, n,
                        math.ceil(n / per_dish) if per_dish else None)

    # The first stage is the one efficiency cancels out of: downstream stages
    # alone fix how many recovered lines must be screened.
    downstream = 1.0
    for s in protocol.stages[1:]:
        downstream *= s.value
    lines = math.ceil(target_events / downstream) if downstream else 0

    return Funnel(
        protocol_id=protocol.id,
        target_events=target_events,
        stages=list(protocol.stages),
        scenarios=[scenario("low", low), scenario("central", central),
                   scenario("high", high)],
        lines_to_screen=lines,
        constants=dict(protocol.constants),
        protocol_note=protocol.note,
        invariant_note=(
            f"{lines} recovered lines must be screened whatever the "
            f"{protocol.stages[0].key} efficiency turns out to be: it sets how "
            f"much input material is needed to reach those lines, not how many "
            f"lines there are. Screening throughput, not efficiency, is the "
            f"quantity to design the bench workflow around."
        ),
    )
