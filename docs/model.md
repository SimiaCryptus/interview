# Cognotik Interview — Domain Model & Semantics

This document specifies the implementation-independent domain model, state transitions, timing guarantees, and scoring semantics of **Cognotik Interview**.

## 1. Core Entities

- **Questionnaire**: Immutable, versioned (`schemaVersion: "1.0"`) specification identified by `id` and its canonical SHA-256 `questionnaireHash`. Contains `mode`, `settings`, `sections[]`, `questions[]`, and `outcomes[]`.
- **Question**: Atomic prompt of type `single | multi | freeform | guided | rating`, with optional `options[]` (for `single`/`multi`), expected `requirements[]` plus `tips[]` and `strategies[]` (for `guided`/`freeform`), `showIf` visibility predicate, timing constraints (`suggestedTimeSec`, `timeLimitSec`), and mode-specific `answerKey`.
- **Session**: Mutable human response record keyed by `sessionId` and bound to `questionnaireHash`. Stores per-question answers, per-question & per-option comments, input modality tracking, and monotonic timing telemetry.

## 2. Session State Machine

```mermaid
stateDiagram-v2
    [*] --> InProgress: createSession / resumeDraft
    InProgress --> InProgress: answer / comment / navigate / pause
    InProgress --> Completed: validateRequired == ok
    Completed --> InProgress: editResponses
    Completed --> [*]: export (JSON / MD / ADR)
```

## 3. Visibility & Branching (`showIf`)

- Predicates form a bounded pure AST (max depth 8) over `all`, `any`, `not`, and leaf comparisons (`equals`, `notEquals`, `includes`, `excludes`, `isEmpty`, `notEmpty`, `matchesRegex`).
- Hidden questions are excluded from required validation, progress calculation, and scoring, while preserving any previously entered draft values if visibility toggles back.

## 4. Option Selection Invariants

- **`single`**: At most one option OR `otherSelected` may be active.
- **`multi`**: Selecting an `exclusive: true` option (e.g., _"None of the above"_) clears all non-exclusive selections and `otherSelected`. Selecting any non-exclusive option clears all `exclusive` options. `maxSelect` caps total active selections.

## 5. Monotonic Timing Model

- Active time is accumulated strictly from monotonic clock deltas (`performance.now()`), never wall-clock differences, preventing negative or inflated durations across system clock jumps.
- When `pauseOnBlur` is enabled, tab hide / window blur flushes elapsed active time and suspends accumulation until focus returns.
- `timeToFirstInputMs` captures active latency from first view to first substantive interaction.
- `answerChangeCount` counts selection revisions as a hesitation signal for quizzes and decisions.

## 6. Deterministic Scoring Semantics

- **Quiz**: Exact set equality between `selectedOptionIds` and `answerKey.correctOptionIds` earns `answerKey.points`.
- **Poll**: Sums `option.weights[outcomeId]` across visible answered questions. Ties break deterministically by: (1) total score descending, (2) highest single-question contribution descending, (3) declaration order in `outcomes[]`.
- **Decision**: Compares user selections against options marked `recommended: true`, partitioning decisions into `acceptedRecommendations` and `deviations` (attaching user comments as rationale).
- **Prep / Guided Freeform**: Tracks self-checked `addressedRequirementIds` against expected `requirements[]`, reporting overall and per-question coverage percentages plus `missingRequirementIds`.
