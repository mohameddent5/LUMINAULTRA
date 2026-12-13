# agent_work

Everything built outside the repo during the first twelve days, so it stops living
in chat attachments. This is a dump, organised, not a curated module.

- `python/` (95) the DSD algorithm work: contour tracing, gum line, crown outlines,
  incisal clip checks, the segmentation trainer, scoring harnesses, probes.
- `typescript/` (53) working copies of TS modules, tests and probes. Several of
  these are revisions of files that already exist in client/src/lib under a
  different name, so treat duplicates as history, not as new code.
- `prototypes/` (17) the standalone HTML pages: smile_ai, smile_lab, the gum-line
  picker, the plate and arch viewers.
- `js/` (10) small runners and supervisors.
- `*.patch` the numbered patches from the panel work, kept so the sequence is
  visible.
- `arch_measure/` is separate, one level up: that is the only part of this that is
  a finished, tested component. Read its NOTES.md.

None of this is wired into the app. Nothing here is imported by client or server.
It is here so it can be read, mined and deleted rather than lost.

Where the real problems are, in order: mouth localisation on photos where
mediapipe finds no face; the crown-height failures on photos where the lip covers
the cervical third; and the fact that the measurement method scores 12 of 20 on the
frames it was developed against and about 5 of 10 held out.
