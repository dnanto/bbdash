# Goal strength cleanup, December 18, 2026

What was changed in the data when the strength check, the CHECK constraints and the triggers were added. CHANGES.md
(in `docs/`) describes every change; these files list them row by row.

- `goal_flag_changes.csv`: the 75 goals whose EV/PP/SH flags were changed.
- `shifted_penalties.csv`: the 9 penalties moved so that their goal falls in the middle of them.
- `added_penalties.csv`: the 10 estimated penalties (ids 828 to 837).
- `penalty_scored_changes.csv`: the 6 penalties whose `scored` value was corrected.
- `strength-fix-plan.csv`: the plan that was reviewed before the changes, goal by goal.
- `apply_all.py`: the script that made the strength changes. It was run once and is kept as a record; it expects the
  strength SQL of that day and should not be run again.

Later the same day, from the league's schedules and corrected goal sheets: match dates (Winter 2024 playoffs, Spring
2023, Autumn 2022, Summer 2024), assists in matches 300, 383, 430, 472 and 473 and goals 1619 and 2268, goalies on
goals 1672, 1751, 2601, 2715 and 2716 and penalty 607, shots 1017 and 1117, and goal 2053 changed to PP. See CHANGES.md.
