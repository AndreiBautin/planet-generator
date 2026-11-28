# Survival interaction polish

The survivor remains on the generated planet. This pass changes the existing
camp interaction rather than replacing flight or introducing a separate arena.

Walk waits for the rendered world's arrival callback. A restored postcard used
to expose Walk while asynchronous terrain/shader preparation was still running;
entering then let the later arrival reset the body while leaving its walking
camera and HUD active. The admission check now requires both the displayed seed
and the finished per-dial world identity before starting any survival request.

The saved-camp control in the flight/orbit rail lists this seed and dial set's
actual camps, including their structure counts. Choosing one positions the
flight at its saved anchor and uses the normal validated arrival/drop path.
It creates no replacement world and gives no supplies. A world at four camps
therefore remains playable; its existing camps are destinations rather than
coordinates the visitor has to rediscover. Saves remain local to their origin.
While the picker is open, flight shortcuts wait; Escape closes the picker
without landing the camera. A refused return leaves the Fly label reflecting
the rig's actual mode. Starting a world change closes and hides old camp choices.
World changes also abort pending work immediately. Adoption checks both seed
and dial-set identity, so a late reply cannot be stored under another world's
save key while its terrain is still preparing.

## Landing from the glide

Walk is a controlled descent, not a fall (`ui/landing.ts`, pure, stepped by
the frame's seconds).

- **The handoff.** A pending landing holds the glide's actual position, eye
  height, heading and bank. When the camp answers `arrive`, walking starts
  there, with the glide's view pitch. There is no drift during API latency
  and no jump back along the flight.
- **The descent.**
  - It goes straight down, with no walking, flying or drag, while the mouse
    can still look around.
  - It speeds up gently, then never goes faster than it could still stop
    from. Braking is set from the starting height, between 8 and 60 m/s².
    The last 6 m always brake at 5 m/s², and the feet meet the floor at
    about 1 m/s.
  - From 40 m it takes about 4 s, and from the glide's highest point
    (1200 m) about 9 s.
  - The game has no fall damage, and a landing never arrives fast.
- **The floor.** Each frame it is re-read under the feet: the drawn ground,
  water to float in (the eye just above it), a molten world's crust, or the
  top of a solid piece the feet are over. A roof or finer patch appearing
  below simply brakes sooner. Each step is also checked against the
  collision field, the same one walking uses, so a tree, ledge or cut that
  the floor did not count stops the body instead of letting it pass through.
- **Undrawn ground.** If nothing is drawn below, the descent slows to a
  hover. After 3 s it hands back to the glide from there, instead of hanging
  in the sky.
- **Cancelling.**
  - Take off (T) stops the descent and climbs from where it is.
  - A new world, a dial change or stand-down discards both the pending drop
    and the descent.
  - Only one drop at a time is asked for. Its answer is ignored unless the
    same seed and dial set are still on screen and nothing else has started.
  - While arrival validates, a landing hold preserves the actual eye and bank
    at the chosen anchor. It never drifts outside the accepted camp during
    network latency. A refusal releases that hold and resumes flight.
  - Navigation, postcard, map, atlas and Escape cancel pending arrival before
    changing the camera; world changes also release the hold.
  - If the glide has ended before the answer comes, nothing lands and the
    player is told.

The initial orbit-to-flight approach must finish before Land can start. At the
walking handoff, `rig.ts` blends from the held glide pose for 600 ms, including
bank and view direction, so the horizon does not snap level. Ordinary walking
camera updates remain direct. Horizontal glide motion stops for landing; this
is a controlled vertical descent rather than a full aerodynamic landing model.

`ui/survival.ts` asks `ui/aim.ts` for the object under the crosshair. The saved
work in the site's damage list feeds `ui/harvest-progress.ts`, so changing a tool
or reloading cannot invent progress. Holding the primary mouse button while the
cursor is captured repeats work on that one tree or boulder, no faster than
650 ms and with no queued swing while a previous command is outstanding.
Release, aim change, blur, hidden page, Craft, and capture loss cancel the hold.
Dragging in the pointer-lock fallback still produces only a deliberate click.

The Build palette selects a piece directly. The scroll wheel or repeated 2 cycles pieces;
R rotates by a quarter turn. `game/build.ts` supplies the same rejection rule to
the preview and `game/act.ts`: reach, camp capacity, duplicate piece, body
clearance, and resources. An unavailable patch or absent target gives no build
preview. Green outlines mean those rules accept the plan; coral means they do
not. It is still a bounded sandbox builder: the API cannot validate generated
terrain that it does not hold, and this is not structural engineering.

`render/survival-feedback.ts` reuses a fixed set of meshes under the camp frame.
The held hand/tool follows the eye; a small marker identifies the actual hit;
short tool motion acknowledges an attempt. Particles only follow a successful
server answer, not a click. Reduced motion removes bobbing, swinging, pulsing,
and particles. It adds no lights, downloads, independent clock or randomness.

CPU regression checks cover build-rule agreement with actual server commands,
immutable rejected actions, quarter-turn placement, saved harvest progress,
and held-work cancellation/backpressure. They do not establish visual quality,
tool clipping at every camera angle, native sustained mouse hold, or touch
ergonomics. Native renderer inspection is a separate acceptance step.
