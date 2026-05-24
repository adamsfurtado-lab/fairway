# Fairway — Feedback & Iteration Strategy

## How to give me feedback efficiently

The faster you can tell me *what* broke and *where*, the faster I can fix it. This doc gives you a consistent format so nothing gets lost.

---

## Types of feedback

### Bug reports
Something doesn't work as described. Use this format:

```
BUG: [screen/feature name]
Steps: 1. Do this. 2. See that.
Expected: what should happen
Actual: what actually happened
Device/browser: (iPhone Safari, Chrome desktop, etc.)
```

Example:
```
BUG: Announcements — captain team scope
Steps: 1. Log in as Blue captain. 2. Compose announcement. 3. Select "My Team". 4. Post.
Expected: announcement shows "→ BLUE only" badge
Actual: announcement posts to everyone with no team badge
Device: Chrome desktop
```

### Design / UX feedback
Something works but looks wrong or feels off.

```
UX: [screen/component]
Issue: describe the problem in one sentence
Suggestion: (optional) what you'd prefer
```

### Missing feature / spec clarification
Something that should exist but doesn't, or where the spec was underspecified.

```
MISSING: [feature name]
Context: why this matters
Spec reference: SCREENS.md §X or PRD.md §Y (if applicable)
```

### "Works for me, but..."
Conditional issues — works in one context but not another.

```
CONDITIONAL: [feature name]
Works when: describe scenario A
Breaks when: describe scenario B
```

---

## How I'll handle it

| Feedback type | Response |
|--------------|----------|
| Critical bug (scoring, auth, data loss) | Fix immediately in current session |
| High bug (feature broken for a role) | Fix in next session before any new work |
| UX / design | Queue for next session, batch with similar items |
| Missing feature in spec | Check against SCREENS.md/PRD.md; implement if v1 scope; otherwise SPEC_QUESTIONS.md |
| New feature request (v2) | Log in PRD.md under v2 backlog |

---

## Iteration rhythm (recommended)

### Before the trip (setup phase)
1. Adam runs through `TEST_PLAN.md` sections 1–3 and 10 on a real device
2. Files bugs in the format above
3. I fix all bugs in one session
4. Repeat until TEST_PLAN passes cleanly

### Draft Night dry run (1–2 weeks before)
1. Gather your actual commissioner + one other person
2. Run through `TEST_PLAN.md` sections 9 (Draft Night TV) end to end
3. File any issues found
4. Focus: hype video upload, coin flip → reveal → matchup reveal full flow

### Week-before freeze
1. Run full TEST_PLAN.md on a real device
2. Only accept bug fixes — no new features
3. Deploy to Vercel from `main` branch

### During the trip
- I'm available for hotfixes
- For urgent issues: file a bug with CRITICAL prefix and ping me
- For scoring questions: check `RULES.md` first — if something seems wrong with stroke allocation, that's the ground truth

### After the trip
- File a debrief in `FEEDBACK.md` or a separate `DEBRIEF_2026.md`
- Capture: what worked, what didn't, what to improve for next year
- This feeds the v2 backlog in PRD.md

---

## Priority stack ranking (to break ties)

When multiple bugs are open and I need to prioritize:

1. **Auth is broken** — nobody can log in → everything else stops
2. **Scoring is wrong** — match results incorrect, cup score wrong
3. **Draft Night TV crashes** — event can't run
4. **Notifications not sending** — players miss picks
5. **Balance/payments wrong** — financial data at risk
6. **Everything else** — UX, copy, cosmetic

---

## Things that are NOT bugs

- The app requires adding to home screen on iOS for push notifications — this is a browser limitation, not a bug
- SMS OTP takes up to 60 seconds on Twilio trial — upgrade to paid if this matters
- Hype videos must be uploaded before Draft Night — no last-minute uploads during the event
- Realtime updates require a stable connection — expected behavior on spotty wifi

---

## SPEC_QUESTIONS.md and SPEC_ISSUES.md

If you find something that's ambiguous in the spec or that the spec gets wrong:
- I'll write to `SPEC_QUESTIONS.md` with the question and my best guess
- You answer and I implement
- Confirmed divergences go in `SPEC_ISSUES.md` with a note of what we did instead

These files accumulate the institutional knowledge that makes next year's build faster.
