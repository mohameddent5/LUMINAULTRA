# Subject grouping for the dev / locked split (Nov 30, version 3) - UNVERIFIED

Decided by the build agent by looking at the photos side by side (Mohamed delegated this; he does not need to confirm). It is a visual judgment, NOT identity data. Wrong groupings are possible; the safe direction was chosen: when two photos plausibly share a subject, both go to dev.

Groups (photo ids as in the private split file):
- Same subject, both in dev: image-9287a1df + image-7c8be190 (same braces patient; the two unlabeled braces photos 7fc01d61 / b98f174d are the same patient and stay excluded until labeled).
- Same subject, same split: ex3 and ex9 (same photo file, dev); ex20 to ex25 (one woman, same chair and jewelry, all locked).
- Moved: image-3ec67f9a locked -> dev. It matches ex8 (blue-gloved lip retraction, same decayed upper central pair). Locked 13 -> 12, dev 19 -> 20. The locked set was never scored or tuned on, so the move leaks nothing.
- Checked and kept apart: aa3fa16b vs ex12 and ex2/ex10 (different beard and dentition), f287be54 and 5ac0b880 vs ex11/ex15/ex17 (different arches), ex16, ex26, ex27 (distinct).
- Rule going forward: any new photo whose subject is the same as a dev photo goes to dev; locked stays subject-disjoint from dev. Split file is versioned with a changelog, never silently edited.
- Limitation: single annotator, subject grouping unverified by the subjects themselves.

## Quarantine (version 3, after review)
Visual comparison can keep obvious duplicates together but cannot prove two crops are different people. The split is therefore labeled UNVERIFIED. Uncertain photos are quarantined out of the locked set (not scored, not tuned on): ex16, image-aa3fa16b, image-f287be54, image-5ac0b880 (intraoral close-ups or beard-and-mouth crops that cannot be told apart from dev photos by eye). Locked is now 8 face portraits (ex20 to ex27), distinct from the dev faces by eye only. Dev 20, locked 8, quarantine 4. Any claim from the locked set carries the word "unverified subject split".
