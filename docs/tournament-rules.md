# Tournament rules

- The tournament is single elimination with a new randomized pair draw at each round. Completed round records are retained.
- A draw uses `crypto.getRandomValues()` and unbiased rejection sampling inside Fisher–Yates. The wheel is only a visual reveal; the selected ID is committed before animation.
- For an odd active count, exactly one team receives an Erőnyerő (BYE). Teams with fewer previous BYEs have priority; ties are randomized. A BYE increments the history counter but is not an ordinary win or played match.
- A completed round with an odd number of winners greater than one opens one Szerencsés vesztes draw if an eligible current-round loser exists. A team selected once is never eligible again in that tournament. The selected team joins the next round. With no eligible loser, the next draw handles an odd count through a BYE.
- A final is the round with two teams. Its winner is champion; no Lucky Loser draw follows a final.
- **Csak győztes** records a winner and leaves both scores null. **Pontszámos** requires two distinct nonnegative integer scores; the higher score wins.
- Completed rounds are locked. This version provides no user-facing rollback workflow.
- Each tournament stores `maxTeamSize`, the maximum number of named player entries allowed on a team. New tournaments default to two; legacy records missing the field are read with the same effective two-player limit. Teams may have zero members or any smaller roster, and blank member inputs are discarded. Reducing the limit below an existing roster is rejected without changing that roster.
- Team member names are stored in the existing `teams[].players` array. The bracket continues to use team names only; names remain available in the team directory and editor.
- `rankingMode` defaults to `top1` for legacy data. `top3` is eligible only with at least three entrants; tournament start is blocked below that threshold. A bronze match is stored separately from elimination rounds and is generated only when the final is fed by two completed, non-BYE semifinal matches. It does not advance teams in the championship bracket. If no such semifinal pair exists, the app marks third place as undetermined.
- A TOP 3 tournament finishes only after its bronze match is decided when one was generated. Correcting a semifinal discards the dependent final and bronze result; correcting the final recomputes first and second place while keeping a valid bronze result. Changing to TOP 1 retains the bronze record as history.
