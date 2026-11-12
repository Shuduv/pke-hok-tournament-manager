# Tournament rules

- The tournament is single elimination with a new randomized pair draw at each round. Completed round records are retained.
- A draw uses `crypto.getRandomValues()` and unbiased rejection sampling inside Fisher–Yates. The wheel is only a visual reveal; the selected ID is committed before animation.
- For an odd active count, exactly one team receives an Erőnyerő (BYE). Teams with fewer previous BYEs have priority; ties are randomized. A BYE increments the history counter but is not an ordinary win or played match.
- A completed round with an odd number of winners greater than one opens one Szerencsés vesztes draw if an eligible current-round loser exists. A team selected once is never eligible again in that tournament. The selected team joins the next round. With no eligible loser, the next draw handles an odd count through a BYE.
- A final is the round with two teams. Its winner is champion; no Lucky Loser draw follows a final.
- **Csak győztes** records a winner and leaves both scores null. **Pontszámos** requires two distinct nonnegative integer scores; the higher score wins.
- Completed rounds are locked. This version provides no user-facing rollback workflow.
