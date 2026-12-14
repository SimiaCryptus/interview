# Cognotik Interview — File & Serialization Format Specification

## 1. Format Identity

- **Questionnaire JSON**: Extension `.interview.json`, MIME `application/vnd.cognotik.interview+json` (or `application/json`), UTF-8, `schemaVersion: "1.0"`.
- **Questionnaire Markdown**: Extension `.interview.md`, MIME `text/markdown`, UTF-8.
- **Response JSON**: Extension `.response.json`, MIME `application/json`, UTF-8, `schemaVersion: "1.0"`.
- **URL Hash Transport**: `#q=<base64url(deflate-raw(json))>` for questionnaires; `#r=<base64url(deflate-raw(json))>` for responses.

## 2. Canonical Questionnaire Schema (`v1.0`)

Required top-level fields: `title` (non-empty string), `questions` (non-empty array).  
Optional top-level fields: `schemaVersion` (`"1.0"`), `id`, `subtitle`, `description`, `mode` (`"intake" | "prep" | "quiz" | "poll" | "decision"`, default `"intake"`), `author`, `locale` (`"en-US"`), `estimatedMinutes`, `tags[]`, `settings`, `sections[]`, `outcomes[]`.

### Question Object

| Field                               | Type                                                        | Default      | Description                                                                              |
| :---------------------------------- | :---------------------------------------------------------- | :----------- | :--------------------------------------------------------------------------------------- |
| `id`                                | `string`                                                    | `q<N>`       | Unique question identifier                                                               |
| `type`                              | `'single' \| 'multi' \| 'freeform' \| 'guided' \| 'rating'` | `'single'`   | Input control type (`guided` = freeform with expected requirements, no multiple choices) |
| `prompt`                            | `string`                                                    | required     | Primary question text                                                                    |
| `context`                           | `string`                                                    | —            | Optional safe Markdown context                                                           |
| `speechPrompt`                      | `string`                                                    | `prompt`     | Optional TTS-optimized phrasing                                                          |
| `required`                          | `boolean`                                                   | `false`      | Must be answered before completion                                                       |
| `allowOther`                        | `boolean`                                                   | `false`      | Adds free-form "Other" choice on MCQs                                                    |
| `allowComment`                      | `boolean`                                                   | `true`       | Enables question-level comment drawer                                                    |
| `allowOptionComments`               | `boolean`                                                   | `true`       | Enables per-option comment button                                                        |
| `minSelect` / `maxSelect`           | `number`                                                    | `0` / `null` | Selection bounds for `multi`                                                             |
| `suggestedTimeSec` / `timeLimitSec` | `number \| null`                                            | `null`       | Advisory or hard per-question timer                                                      |
| `showIf`                            | `Predicate \| null`                                         | `null`       | Conditional visibility AST                                                               |
| `options`                           | `Option[]`                                                  | `[]`         | Choices for `single`/`multi`                                                             |
| `requirements`                      | `(string \| Requirement)[]`                                 | `[]`         | Expected requirement bullets for `guided` (required) or `freeform` (optional)            |
| `requireAllChecks`                  | `boolean`                                                   | `false`      | Require user to self-check all required bullets before completion                        |
| `tips`                              | `string[]`                                                  | `[]`         | Question-level tips shown in the collapsible coaching panel                              |
| `strategies`                        | `string[]`                                                  | `[]`         | Recommended answer strategies or frameworks                                              |
| `answerKey`                         | `AnswerKey \| null`                                         | `null`       | Correct options, points, explanation, or rubric                                          |

### Requirement Object (`guided` / `freeform`)

Each entry in `requirements[]` may be a plain string or an object:

| Field         | Type      | Default   | Description                                           |
| :------------ | :-------- | :-------- | :---------------------------------------------------- |
| `id`          | `string`  | `req_<N>` | Unique requirement identifier within the question     |
| `label`       | `string`  | required  | Specific point the freeform answer must satisfy       |
| `description` | `string`  | —         | Optional elaboration on what satisfies this point     |
| `required`    | `boolean` | `true`    | Set `false` for optional / bonus points               |
| `tip`         | `string`  | —         | Specific coaching tip for satisfying this requirement |
| `strategy`    | `string`  | —         | Recommended strategy or framework for this point      |

### Markdown Shorthand for `guided` Questions (`.interview.md`)

```markdown
## q1: Design a globally distributed rate limiter [guided, required, time:120]

> Strategy: Structure in 4 passes: Scope → Algorithm → State → Failures.
> Tip: Quantify assumptions early (latency budget, burst tolerance).

- [!] Clarify hard vs. soft limits [id:scope] -- Define dimensions and accuracy.
  - Tip: Ask whether brief regional drift is acceptable.
- [!] Compare at least two algorithms [id:algo]
  - Strategy: Contrast fixed-window boundary bursts vs. token bucket.
- [?] Mention observability headers [id:obs]
```

## 3. Security & Limits

- Max questions: `500`
- Max options per question: `50`
- Max requirements per question: `30`
- Max `showIf` nesting depth: `8`
- Max decompressed URL payload: `2 MB` (recommended URL length ≤ `8,000` characters)
- Zero `eval`, zero `new Function`, and raw HTML is escaped during Markdown rendering.

## 4. Minimal Valid Example

```json
{
  "schemaVersion": "1.0",
  "title": "Quick Deployment Check",
  "mode": "decision",
  "questions": [
    {
      "id": "q1",
      "type": "single",
      "prompt": "Roll out to canary first?",
      "required": true,
      "options": [
        { "id": "yes", "label": "Yes — 5% canary for 1 hour", "recommended": true },
        { "id": "no", "label": "No — direct 100% rollout" }
      ]
    }
  ]
}
```
