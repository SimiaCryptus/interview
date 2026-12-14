/**
 * Five curated built-in sample questionnaires—one for each use case in idea.md:
 * 1. decision — Technical Decision Making (Database Architecture ADR)
 * 2. quiz     — Knowledge Testing & Rehearsal (Web Performance Timed Quiz)
 * 3. prep     — Interview Preparation (System Design Mock Interview)
 * 4. poll     — Entertainment Poll ("What Type of Flower Are You?")
 * 5. intake   — Information Gathering (Feature Discovery Intake)
 */

export const SAMPLE_DECISION = {
  schemaVersion: '1.0',
  id: 'decision-datastore-adr',
  title: 'Primary Datastore Architecture Decision',
  subtitle: 'Technical Decision Matrix & ADR',
  description:
    'Evaluate consistency, operational capabilities, and migration constraints to produce an ADR-ready decision bundle for your engineering agent.',
  mode: 'decision',
  author: 'Architecture Agent',
  estimatedMinutes: 4,
  tags: ['architecture', 'database', 'adr'],
  settings: {
    navigation: 'step',
    allowModeSwitch: true,
    showRecommendations: true,
    allowBlindMode: true,
    timing: { enabled: true, showTimer: true, pauseOnBlur: true },
  },
  questions: [
    {
      id: 'q1',
      type: 'single',
      prompt: 'Which consistency model is required for order & ledger writes?',
      context:
        'Peak flash-sale load is **~15,000 writes/sec** across two regions. Consider inventory oversell risk vs. cross-region tail latency.',
      required: true,
      allowOther: true,
      otherPlaceholder: 'Describe a hybrid consistency strategy...',
      suggestedTimeSec: 45,
      options: [
        {
          id: 'strong',
          label: 'Strong ACID (Serializable / Snapshot)',
          description: 'Zero overselling; slightly higher cross-region write latency.',
          recommended: true,
          recommendedReason:
            'Eliminates inventory race conditions without bespoke saga compensation logic.',
          pros: ['Simple billing & audit trail', 'Zero double-spend'],
          cons: ['40–80ms cross-region RTT'],
        },
        {
          id: 'eventual',
          label: 'Eventual Consistency + Idempotent Sagas',
          description: 'Maximum local write availability; requires async reconciliation.',
          pros: ['Sub-10ms local writes', 'Survives regional partitions'],
          cons: ['Complex compensation workflows', 'Eventual audit lag'],
        },
        {
          id: 'regional',
          label: 'Regional Strong Consistency (Pinned Tenants)',
          description: 'ACID within a tenant home region; async replication for analytics.',
          pros: ['Low latency + ACID per tenant'],
          cons: ['Cross-region tenant migration overhead'],
        },
      ],
    },
    {
      id: 'q2',
      type: 'multi',
      prompt: 'Which operational capabilities must be supported out of the box?',
      context:
        'Select all required capabilities. Add per-option notes if a capability is nice-to-have.',
      required: true,
      minSelect: 1,
      allowOther: true,
      suggestedTimeSec: 40,
      options: [
        {
          id: 'pitr',
          label: 'Point-in-time recovery (PITR)',
          recommended: true,
          recommendedReason: 'Required for SOC2 incident recovery SLAs.',
        },
        {
          id: 'cdc',
          label: 'Change Data Capture (CDC) stream',
          description: 'Feeds search index and analytics warehouse.',
        },
        {
          id: 'vector',
          label: 'Native vector similarity search',
          description: 'For semantic product search without a separate vector DB.',
        },
        {
          id: 'none',
          label: 'None of the above — keep minimal core SQL only',
          exclusive: true,
        },
      ],
    },
    {
      id: 'q3',
      type: 'freeform',
      prompt: 'Are there team skills, compliance, or cloud vendor constraints we should record?',
      placeholder:
        'e.g., Team has 5 years of Postgres RDS experience; EU data residency required...',
      required: false,
      suggestedTimeSec: 60,
    },
  ],
};

export const SAMPLE_QUIZ = {
  schemaVersion: '1.0',
  id: 'quiz-web-fundamentals',
  title: 'Web Platform & Browser Internals Quiz',
  subtitle: 'Timed Knowledge Rehearsal',
  description:
    'Test your knowledge of browser rendering, storage, and performance with per-question timing and explanations.',
  mode: 'quiz',
  author: 'Study Coach Agent',
  estimatedMinutes: 3,
  tags: ['quiz', 'web', 'performance'],
  settings: {
    navigation: 'step',
    allowModeSwitch: false,
    timing: { enabled: true, showTimer: true, pauseOnBlur: true },
    scoring: { showImmediateFeedback: true, showResultsOnComplete: true },
  },
  questions: [
    {
      id: 'q1',
      type: 'single',
      prompt:
        'Which CSS property change can be animated on the compositor thread without triggering layout or paint?',
      required: true,
      timeLimitSec: 30,
      options: [
        { id: 'width', label: 'width and height' },
        { id: 'transform', label: 'transform and opacity' },
        { id: 'margin', label: 'margin-left and top' },
        { id: 'border', label: 'border-width' },
      ],
      answerKey: {
        correctOptionIds: ['transform'],
        points: 10,
        explanation:
          '`transform` and `opacity` are handled directly by the GPU compositor, avoiding expensive main-thread layout and paint passes.',
      },
    },
    {
      id: 'q2',
      type: 'multi',
      prompt: 'Which two statements are true about URL fragments (`#hash`) in browser navigation?',
      required: true,
      minSelect: 1,
      maxSelect: 2,
      timeLimitSec: 45,
      options: [
        { id: 'client-only', label: 'The fragment is never sent to the HTTP server in requests' },
        { id: 'reload', label: 'Changing location.hash always triggers a full page reload' },
        { id: 'payload', label: 'Fragments can carry compressed client-side state safely offline' },
        { id: 'cookies', label: 'Fragments are automatically copied into SameSite cookies' },
      ],
      answerKey: {
        correctOptionIds: ['client-only', 'payload'],
        points: 15,
        explanation:
          'Browsers strip `#fragment` before making HTTP requests, keeping hash-encoded payloads private to the client and usable offline.',
      },
    },
    {
      id: 'q3',
      type: 'single',
      prompt: 'Why should interactive quiz timers use `performance.now()` instead of `Date.now()`?',
      required: true,
      timeLimitSec: 30,
      options: [
        {
          id: 'monotonic',
          label: 'It is monotonic and unaffected by NTP/system clock adjustments',
        },
        { id: 'timezone', label: 'It automatically converts to the user local timezone' },
        { id: 'smaller', label: 'It returns seconds instead of milliseconds' },
      ],
      answerKey: {
        correctOptionIds: ['monotonic'],
        points: 10,
        explanation:
          '`performance.now()` is a high-resolution monotonic clock that never jumps backwards when the OS syncs wall-clock time.',
      },
    },
  ],
};

export const SAMPLE_PREP = {
  schemaVersion: '1.0',
  id: 'prep-system-design',
  title: 'Staff Engineer System Design Rehearsal',
  subtitle: 'Voice & Text Mock Interview',
  description:
    'Practice structured spoken or written answers under realistic timing, review self-check rubrics, and export your full transcript for agent critique.',
  mode: 'prep',
  author: 'Interview Coach Agent',
  estimatedMinutes: 6,
  tags: ['interview-prep', 'speech', 'system-design'],
  settings: {
    navigation: 'step',
    timing: { enabled: true, showTimer: true, pauseOnBlur: true },
    speech: { autoRead: false, readOptions: true, voiceCommands: true },
  },
  questions: [
    {
      id: 'q1',
      type: 'guided',
      prompt:
        'Design a globally distributed rate limiter for an API gateway handling 1M requests/sec. Walk through your requirements and key trade-offs.',
      context:
        'Rehearse out loud using **Speak** or draft a structured written response. Aim for a 2-minute walkthrough covering every expected requirement below.',
      required: true,
      suggestedTimeSec: 120,
      placeholder:
        'Clarify scope, choose algorithm (token bucket / sliding window), explain consistency vs. latency, and address failure modes...',
      strategies: [
        'Structure your answer in 4 crisp passes: Scope & Constraints → Algorithm Choice → Distributed State & Sync → Failure Modes.',
        'Lead with a 20-second executive summary before drilling into Redis Lua scripts or regional replication.',
      ],
      tips: [
        'Quantify assumptions early (e.g., p99 latency budget < 5ms, acceptable over-limit drift under 2%).',
        'Explicitly state what you are NOT building (e.g., DDoS L3/L4 mitigation) to show senior scoping judgment.',
      ],
      requirements: [
        {
          id: 'scope',
          label: 'Clarify hard vs. soft limits and per-tenant vs. global quotas',
          description:
            'Define the rate-limit dimensions (API key, IP, route) and accuracy expectations.',
          required: true,
          tip: 'Ask whether slight burst overruns during regional sync are acceptable for standard tiers.',
        },
        {
          id: 'algorithm',
          label: 'Compare at least two rate-limiting algorithms and justify your pick',
          description:
            'Contrast token bucket, leaky bucket, fixed window, and sliding window counters.',
          required: true,
          strategy:
            'Call out the fixed-window boundary burst problem before recommending token bucket or sliding window log/counter.',
        },
        {
          id: 'distributed-state',
          label: 'Address race conditions and cross-region synchronization latency',
          description:
            'Explain atomic updates (e.g., Redis Lua / INCR+EXPIRE) and local vs. central state.',
          required: true,
          tip: 'Mention batching/asynchronous gossip or local edge token leases to avoid cross-region RTT on every request.',
        },
        {
          id: 'failure-mode',
          label: 'Define fail-open vs. fail-closed behavior during state-store outages',
          required: true,
          strategy:
            'Differentiate auth/billing endpoints (fail-closed) from general read APIs (fail-open with local in-memory caps).',
        },
        {
          id: 'observability',
          label: 'Include response headers and observability signals',
          description:
            'e.g., HTTP 429, Retry-After, X-RateLimit-Remaining, and noisy-neighbor alerting.',
          required: false,
        },
      ],
      answerKey: {
        rubric: [
          'Clarified hard vs. soft limits and per-tenant vs. global quotas',
          'Compared token bucket, leaky bucket, and sliding window counters',
          'Addressed race conditions (Redis Lua / atomic increment) and regional sync lag',
          'Discussed fail-open vs. fail-closed behavior under datastore outage',
        ],
      },
    },
    {
      id: 'q2',
      type: 'single',
      prompt:
        'If the central rate-limit state store becomes unreachable for 30 seconds, which default posture do you defend?',
      required: true,
      suggestedTimeSec: 45,
      options: [
        {
          id: 'fail-open',
          label: 'Fail-open with local in-memory fallback limits',
          description:
            'Preserves customer availability while capping worst-case burst per edge node.',
        },
        {
          id: 'fail-closed',
          label: 'Fail-closed (reject all traffic with HTTP 503)',
          description: 'Strictly protects downstream services at the cost of total outage.',
        },
      ],
      answerKey: {
        rubric: [
          'Distinguished security-critical endpoints (auth/payments) from general APIs',
          'Explained local edge-node fallback quotas to bound blast radius',
        ],
      },
    },
    {
      id: 'q3',
      type: 'rating',
      prompt:
        'How confident did you feel articulating the distributed state synchronization trade-offs?',
      required: true,
      min: 1,
      max: 5,
      minLabel: 'Need review',
      maxLabel: 'Interview ready',
    },
  ],
};

export const SAMPLE_POLL = {
  schemaVersion: '1.0',
  id: 'poll-what-flower',
  title: 'What Type of Flower Are You?',
  subtitle: 'Botanical Personality Poll',
  description:
    'Answer four quick questions to discover your botanical archetype and trait breakdown.',
  mode: 'poll',
  author: 'Cognotik Fun Agent',
  estimatedMinutes: 2,
  tags: ['poll', 'entertainment', 'personality'],
  settings: {
    navigation: 'step',
    timing: { enabled: true, showTimer: false, pauseOnBlur: true },
  },
  outcomes: [
    {
      id: 'sunflower',
      title: 'Radiant Sunflower',
      subtitle: 'Optimistic · Energetic · Magnetic',
      badge: '🌻',
      traits: ['Warmth', 'Momentum', 'Clarity'],
      description:
        'You naturally orient toward bright ideas and bring steady, unmistakable energy to any room or project.',
    },
    {
      id: 'orchid',
      title: 'Midnight Orchid',
      subtitle: 'Precision · Depth · Elegance',
      badge: '🪻',
      traits: ['Craft', 'Patience', 'Originality'],
      description:
        'You thrive in thoughtful environments, noticing subtle patterns others miss and crafting refined solutions.',
    },
    {
      id: 'lavender',
      title: 'Wild Lavender',
      subtitle: 'Calm · Grounded · Resilient',
      badge: '🌿',
      traits: ['Balance', 'Reliability', 'Empathy'],
      description:
        'You bring calm focus under pressure, helping teams stay centered and turning chaos into clear rhythm.',
    },
    {
      id: 'cactus',
      title: 'Desert Bloom',
      subtitle: 'Independent · Resourceful · Bold',
      badge: '🌵',
      traits: ['Grit', 'Autonomy', 'Surprise'],
      description:
        'You flourish where others stall, conserving energy until the exact moment to ship something unforgettable.',
    },
  ],
  questions: [
    {
      id: 'q1',
      type: 'single',
      prompt: 'Your ideal Saturday morning starts with:',
      required: true,
      options: [
        {
          id: 'market',
          label: 'A sunny farmers market and spontaneous coffee with friends',
          weights: { sunflower: 3, lavender: 1 },
        },
        {
          id: 'studio',
          label: 'Deep focus on a creative side-project with lo-fi music',
          weights: { orchid: 3, cactus: 1 },
        },
        {
          id: 'walk',
          label: 'A quiet trail walk before the neighborhood wakes up',
          weights: { lavender: 3, orchid: 1 },
        },
        {
          id: 'trail',
          label: 'A solo road trip somewhere off the map',
          weights: { cactus: 3, sunflower: 1 },
        },
      ],
    },
    {
      id: 'q2',
      type: 'single',
      prompt: 'When a group project hits a sudden snag, you instinctively:',
      required: true,
      options: [
        {
          id: 'rally',
          label: 'Rally everyone around a whiteboard and build momentum',
          weights: { sunflower: 3, lavender: 1 },
        },
        {
          id: 'rootcause',
          label: 'Trace the exact root cause quietly until it clicks',
          weights: { orchid: 3, cactus: 1 },
        },
        {
          id: 'stabilize',
          label: 'Calm the room, triage priorities, and cut scope cleanly',
          weights: { lavender: 3, sunflower: 1 },
        },
        {
          id: 'workaround',
          label: 'Build a scrappy working prototype in an hour',
          weights: { cactus: 3, orchid: 1 },
        },
      ],
    },
    {
      id: 'q3',
      type: 'single',
      prompt: 'Pick a workspace aesthetic:',
      required: true,
      options: [
        {
          id: 'windows',
          label: 'Floor-to-ceiling windows, warm wood, plants everywhere',
          weights: { sunflower: 3, lavender: 1 },
        },
        {
          id: 'minimal',
          label: 'Dark minimalist desk, crisp typography, zero clutter',
          weights: { orchid: 3, cactus: 1 },
        },
        {
          id: 'cozy',
          label: 'Soft lamps, tea kettle nearby, handwritten notebooks',
          weights: { lavender: 3, orchid: 1 },
        },
        {
          id: 'anywhere',
          label: 'A sturdy laptop in a backpack — anywhere works',
          weights: { cactus: 3, sunflower: 1 },
        },
      ],
    },
    {
      id: 'q4',
      type: 'multi',
      prompt: 'Which two words feel most like you right now?',
      required: true,
      minSelect: 1,
      maxSelect: 2,
      options: [
        { id: 'bold', label: 'Bold & Curious', weights: { sunflower: 2, cactus: 2 } },
        { id: 'meticulous', label: 'Meticulous & Reflective', weights: { orchid: 3 } },
        { id: 'steady', label: 'Steady & Kind', weights: { lavender: 3 } },
        { id: 'unstoppable', label: 'Resourceful & Unflappable', weights: { cactus: 3 } },
      ],
    },
  ],
};

export const SAMPLE_INTAKE = {
  schemaVersion: '1.0',
  id: 'intake-feature-spec',
  title: 'New Feature Discovery Intake',
  subtitle: 'Agent Requirements Gathering',
  description:
    'Quickly capture scope, target users, and edge cases so your coding agent can draft an accurate specification on the first pass.',
  mode: 'intake',
  author: 'Product Spec Agent',
  estimatedMinutes: 3,
  tags: ['intake', 'requirements', 'planning'],
  settings: {
    navigation: 'step',
    allowModeSwitch: true,
    timing: { enabled: true, showTimer: true, pauseOnBlur: true },
  },
  questions: [
    {
      id: 'q1',
      type: 'single',
      prompt: 'Who is the primary audience for this feature?',
      required: true,
      allowOther: true,
      options: [
        { id: 'end-users', label: 'End users in the web/mobile app', recommended: true },
        { id: 'developers', label: 'Developers via CLI / SDK / API' },
        { id: 'internal', label: 'Internal operations / admin team' },
      ],
    },
    {
      id: 'q2',
      type: 'multi',
      prompt: 'Which platforms must work at launch?',
      required: true,
      minSelect: 1,
      options: [
        { id: 'desktop-web', label: 'Desktop Web', recommended: true },
        { id: 'mobile-web', label: 'Mobile Web / PWA', recommended: true },
        { id: 'offline', label: 'Offline / Airplane mode' },
        { id: 'embed', label: 'Embedded iframe / Web Component' },
      ],
    },
    {
      id: 'q3',
      type: 'single',
      prompt: 'Does this feature require persisting sensitive or regulated data?',
      required: true,
      options: [
        { id: 'no', label: 'No — local-only or public data' },
        { id: 'yes', label: 'Yes — PII, credentials, or regulated records' },
      ],
    },
    {
      id: 'q4',
      type: 'freeform',
      prompt: 'Describe the compliance, encryption, or retention rules for that sensitive data:',
      required: true,
      showIf: { questionId: 'q3', operator: 'equals', value: 'yes' },
      placeholder: 'e.g., Must stay client-side only, 30-day retention, GDPR delete...',
    },
    {
      id: 'q5',
      type: 'freeform',
      prompt: 'What does "done" look like? List 1–3 concrete acceptance criteria:',
      required: false,
      placeholder: '1. User can...\n2. Works offline...\n3. Exports clean Markdown...',
    },
  ],
};

export const BUILTIN_SAMPLES = [
  SAMPLE_DECISION,
  SAMPLE_QUIZ,
  SAMPLE_PREP,
  SAMPLE_POLL,
  SAMPLE_INTAKE,
];
