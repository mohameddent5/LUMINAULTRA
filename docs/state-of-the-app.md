# Where the app stands

Written for the clinician, in plain words. No internal numbering, no scores to decode. If a line here flatters the app,
it is wrong.

## What it does now

You give it a photograph of a smile. It reads the picture on the device, in the browser tab. Nothing is uploaded and
nothing is stored: close the tab and the photograph is gone.

From that photograph it does two separate jobs, and they are worth keeping apart.

**It measures.** On a frame where the six upper front teeth are all visible with both canines inside the picture, it
places the seven contact lines itself, with no strokes from you, and prints a width in millimetres for each of the six.
On the best frame we have - a published clinical photograph at full resolution - it printed canine 7.86, lateral 7.13,
central 9.07, central 9.07, lateral 6.64, canine 8.18 mm, every one inside the published ranges, with the two centrals
equal and the two sides symmetric. That is the app working as intended.

**It draws a design.** This is the part with the tooth-reading engine, and it is the part that is not ready. On the
same frame the design step declined: "shape tools are off, not enough clear, separate teeth in this photo". The engine
that finds individual teeth was trained on drawings and synthetic pictures, and when we scored it on twenty real
clinical photographs it did not separate teeth at all - it painted the whole front of the mouth as one region. So the
design step is honest but empty on real photographs today.

## On what kind of photograph

The measurement wants one frame: the mouth at mouth height, the six upper front teeth filling at least half the picture,
both canines inside the frame, teeth slightly parted, the phone's back camera, the original file and not a resized copy.
A retracted view (lips held clear) is the one the widths are actually defined on; on an ordinary smile photograph the
same numbers are an estimate, and the app says so.

## What it refuses, and why

It refuses a lot, deliberately, and every refusal names the reason in one line:

- **Too small.** A picture where the teeth are only a couple of hundred pixels across cannot give a width. The app
  says so instead of printing a number.
- **Not enough teeth in frame.** If a canine is cut off, that tooth has no width; it is printed as unknown rather than
  guessed.
- **The row does not fit the published proportions.** New tonight. If the six widths it found sit further from the
  published proportions than the picture itself can resolve, it prints no width table at all and says why. Before this
  rule it printed numbers on fourteen of twenty-three real photographs and thirteen of those were on pictures that were
  never a proper six-tooth view. Now it prints on one - the right one - and refuses the other twenty-two.
- **A photograph we drew on.** If the picture already has our own lines burned into it, the app reads the lines, not
  the teeth. It cannot tell the difference, so such a picture must not be used as evidence.

## What is missing

1. **A clean photograph from you.** Everything real we have is either a published clinical figure or one of your own
   frames with the app's lines already drawn on it. A clean original from your phone is the input the measurement
   needs, and it is the missing piece before anything is claimed about your camera and your light.
2. **A tooth-reading engine that works on real photographs.** The current one does not, measured. That is the main
   piece of work left, and it needs real photographs with the teeth outlined by a clinician to train against. There is
   no way around that: it cannot be built from drawings and hope.
3. **A report that has been printed from a real frame.** The report screen and the PDF exist and are wired, but tonight
   no real frame got far enough through the design step to produce one. Until one does, treat the printed report as
   unproven.
4. **The bundled sample pictures are not usable photographs.** They are 192 by 128 pixel thumbnails used to check the
   network, and the app refuses them for size, correctly. There is no in-app demo frame that works: a colleague trying
   it needs a real photograph.

## The one sentence

The measurement works on a good frame and refuses honestly when the frame is not good enough; the design and the
printed report do not work on real photographs yet, and the app says so rather than pretending.
